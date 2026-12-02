import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from wordy.codex import Codex


class CodexTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.work = Path(tmp.name)
        config = json.loads((Path(__file__).resolve().parents[1] / 'runtime-defaults.json').read_text())['codex']
        self.cli = Codex(config, str(self.work), self.work, {'OPENAI_API_KEY': 'private',
                                                               'CODEX_HOME': 'private'})
        self.addCleanup(self.cli.stop)

    def test_ask_uses_codex_without_putting_the_prompt_in_process_arguments(self):
        with patch('wordy.codex.subprocess.Popen') as popen, patch('wordy.codex.os.killpg') as kill:
            process = popen.return_value
            process.returncode = 0
            process.communicate.return_value = ('ok\n', '')
            answer, status = self.cli.request('private vocabulary', 'gpt-6.1-terra')
        self.assertEqual(answer, 'ok')
        self.assertEqual(status, {'ready': True, 'model': 'gpt-6.1-terra', 'error': ''})
        cmd = popen.call_args.args[0]
        self.assertEqual(cmd[cmd.index('-m') + 1], 'gpt-6.1-terra')
        self.assertEqual(cmd[cmd.index('-c') + 1], 'model_reasoning_effort="medium"')
        self.assertEqual(cmd[cmd.index('-s') + 1], 'read-only')
        for flag in ('--ephemeral', '--ignore-user-config', '--ignore-rules'):
            self.assertIn(flag, cmd)
        process.communicate.assert_called_once_with('private vocabulary', timeout=300)
        self.assertNotIn('private vocabulary', cmd)
        self.assertEqual(popen.call_args.kwargs['cwd'], str(self.work))
        self.assertTrue(popen.call_args.kwargs['start_new_session'])
        self.assertNotIn('OPENAI_API_KEY', popen.call_args.kwargs['env'])
        self.assertNotIn('CODEX_HOME', popen.call_args.kwargs['env'])
        kill.assert_called_once()

    def test_errors_return_connection_status_without_echoing_the_prompt(self):
        cases = [(('', 'private vocabulary\nERROR: login required\n'), 1, 'ERROR: login required'),
                 (('  ', ''), 0, 'Codex returned an empty answer.'),
                 (subprocess.TimeoutExpired('codex', 300), 1, 'The request timed out. Try connecting again.')]
        for output, code, expected in cases:
            with self.subTest(expected=expected), patch('wordy.codex.subprocess.Popen') as popen, \
                    patch('wordy.codex.os.killpg'):
                process = popen.return_value
                process.returncode = code
                if isinstance(output, Exception):
                    process.communicate.side_effect = output
                else:
                    process.communicate.return_value = output
                answer, status = self.cli.request('private vocabulary')
                self.assertIsNone(answer)
                self.assertFalse(status['ready'])
                self.assertEqual(status['error'], expected)
                self.assertEqual(self.cli.status()['error'], expected)

    def test_explicit_automatic_and_default_model_do_not_affect_each_other(self):
        with patch.object(self.cli, '_run', return_value=(0, 'ok', '')) as cli:
            self.cli.request('hello', 'default')
            args = cli.call_args.args[0]
            self.assertNotIn('-m', args)
            self.assertNotIn('-c', args)
            for model in (None, 'unknown'):
                _, status = self.cli.request('hello', model)
                args = cli.call_args.args[0]
                self.assertEqual(args[args.index('-m') + 1], 'gpt-6.1-terra')
                self.assertEqual(status['model'], 'gpt-6.1-terra')

    def test_login_requires_an_explicit_connection_probe(self):
        for signed_in in (True, False):
            results = [(0 if signed_in else 1, '', '')]
            if not signed_in:
                results.append((0, '', ''))
            results.append((0, 'OK', ''))
            with self.subTest(signed_in=signed_in), patch.object(self.cli, '_run', side_effect=results) as cli:
                self.assertEqual(self.cli.request('Reply with OK', 'default', probe=True, sign_in=True)[0], 'OK')
                calls = [call.args[0] for call in cli.call_args_list]
                self.assertEqual(calls[0], ['login', 'status'])
                self.assertEqual(['login'] in calls, not signed_in)
                self.assertEqual(calls[-1][0], 'exec')
                self.assertEqual(cli.call_args.kwargs['timeout'], 90)
        with patch.object(self.cli, '_run', return_value=(0, 'ok', '')) as cli:
            self.cli.request('word', sign_in=True)
            self.assertEqual(cli.call_count, 1)
            self.assertEqual(cli.call_args.args[0][0], 'exec')

    def test_unavailable_terra_uses_automatic_until_the_next_probe(self):
        rejected = (1, '', "ERROR: The 'gpt-6.1-terra' model is not supported when using Codex.")
        ok = (0, 'ok', '')
        with patch.object(self.cli, '_run', side_effect=[rejected, ok, ok, ok]) as cli:
            answer, status = self.cli.request('phrase', probe=True)
            self.assertEqual(answer, 'ok')
            self.assertEqual(status['model'], 'gpt-6.1-terra')
            self.assertEqual(status['effectiveModel'], 'default')
            self.assertEqual(self.cli.status()['effectiveModel'], 'default')
            self.cli.request('another phrase')
            _, recovered = self.cli.request('test again', probe=True)
        self.assertEqual([('-m' in call.args[0]) for call in cli.call_args_list], [True, False, False, True])
        self.assertNotIn('-c', cli.call_args_list[1].args[0])
        self.assertNotIn('effectiveModel', recovered)

    def test_failed_sign_in_does_not_send_a_prompt(self):
        with patch.object(self.cli, '_run', side_effect=[(1, '', ''), (1, '', '')]) as cli:
            answer, status = self.cli.request('Reply OK', probe=True, sign_in=True)
            self.assertIsNone(answer)
            self.assertIn('Sign-in did not finish', status['error'])
            self.assertEqual(cli.call_count, 2)

    def test_late_answer_does_not_replace_a_newer_connection_failure(self):
        started = threading.Event()
        finish = threading.Event()
        def run(args, prompt, timeout):
            if prompt == 'older':
                started.set()
                finish.wait(3)
                return 0, 'older answer', ''
            return 1, '', 'ERROR: reconnect failed'
        with patch.object(self.cli, '_run', side_effect=run):
            older = []
            thread = threading.Thread(target=lambda: older.append(self.cli.request('older')))
            thread.start()
            try:
                self.assertTrue(started.wait(3))
                _, failure = self.cli.request('newer', probe=True)
            finally:
                finish.set()
                thread.join(5)
            self.assertEqual(older[0][0], 'older answer')
            self.assertTrue(older[0][1]['ready'])
            self.assertFalse(failure['ready'])
            self.assertEqual(self.cli.status()['error'], failure['error'])

    def test_stop_ends_a_running_child_and_rejects_another(self):
        executable = self.work / '.local/bin/codex'
        executable.parent.mkdir(parents=True)
        executable.write_text(f'#!{sys.executable}\nimport os, pathlib, time\n'
                              'pathlib.Path("worker").write_text(str(os.getpid()))\ntime.sleep(10)\n')
        executable.chmod(0o700)
        results = []
        thread = threading.Thread(target=lambda: results.append(self.cli.request('test')))
        thread.start()
        try:
            marker = self.work / 'worker'
            deadline = time.monotonic() + 5
            while not marker.exists() and thread.is_alive() and time.monotonic() < deadline:
                time.sleep(.01)
            self.assertTrue(marker.exists(), 'synthetic worker did not start')
        finally:
            self.cli.stop()
            thread.join(5)
        self.assertFalse(thread.is_alive())
        self.assertIsNone(results[0][0])
        self.assertEqual(self.cli.request('another')[1]['error'], 'Wordy is quitting.')
