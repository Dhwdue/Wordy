import http.client
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

import bridge


class BridgeTest(unittest.TestCase):
    def test_ask_uses_codex_without_putting_the_prompt_in_process_arguments(self):
        with patch.object(bridge.subprocess, 'Popen') as popen, patch.object(bridge, 'stop_session') as stop:
            process = popen.return_value
            process.returncode = 0
            process.communicate.return_value = ('ok\n', '')
            self.assertEqual(bridge.ask('private vocabulary', bridge.MODEL), 'ok')
        cmd = popen.call_args.args[0]
        self.assertEqual(cmd[cmd.index('-m') + 1], 'gpt-6.1-terra')
        self.assertEqual(cmd[cmd.index('-c') + 1], 'model_reasoning_effort="medium"')
        process.communicate.assert_called_once_with('private vocabulary', timeout=300)
        self.assertNotIn('private vocabulary', cmd)
        self.assertEqual(popen.call_args.kwargs['cwd'], bridge.WORK)
        self.assertTrue(popen.call_args.kwargs['start_new_session'])
        stop.assert_called_once_with(process.pid)

    def test_ask_error_does_not_echo_the_prompt(self):
        with patch.object(bridge.subprocess, 'Popen') as popen, patch.object(bridge, 'stop_session'):
            process = popen.return_value
            process.returncode = 1
            process.communicate.return_value = ('', 'private vocabulary\nERROR: login required\n')
            with self.assertRaisesRegex(RuntimeError, '^ERROR: login required$'):
                bridge.ask('private vocabulary')

    def test_omitted_model_uses_terra_even_after_an_automatic_request(self):
        with patch.dict(bridge.STATE, model='default'), patch.object(bridge, 'run_codex', return_value=(0, 'ok', '')) as cli:
            self.assertEqual(bridge.ask('hello'), 'ok')
            args = cli.call_args.args[0]
            self.assertEqual(args[args.index('-m') + 1], bridge.MODEL)
            self.assertIn('model_reasoning_effort="medium"', args)

    def test_explicit_automatic_uses_the_cli_default(self):
        with patch.object(bridge.subprocess, 'Popen') as popen, patch.object(bridge, 'stop_session'):
            popen.return_value.communicate.return_value = ('ok', '')
            popen.return_value.returncode = 0
            self.assertEqual(bridge.ask('hello', 'default'), 'ok')
            self.assertNotIn('-m', popen.call_args.args[0])
            self.assertNotIn('-c', popen.call_args.args[0])

    def test_explicit_connect_opens_login_only_when_needed(self):
        for signed_in in (True, False):
            results = [(0 if signed_in else 1, '', '')]
            if not signed_in:
                results.append((0, '', ''))
            results.append((0, 'OK', ''))
            with self.subTest(signed_in=signed_in), patch.object(bridge, 'run_codex', side_effect=results) as cli:
                self.assertEqual(bridge.ask('Reply with OK', 'default', connect=True), 'OK')
                calls = [call.args[0] for call in cli.call_args_list]
                self.assertEqual(calls[0], ['login', 'status'])
                self.assertEqual(['login'] in calls, not signed_in)
                self.assertEqual(calls[-1][0], 'exec')
                self.assertIn('--ephemeral', calls[-1])

    def test_failed_sign_in_does_not_send_a_prompt(self):
        with patch.object(bridge, 'run_codex', side_effect=[(1, '', ''), (1, '', '')]) as cli:
            with self.assertRaisesRegex(RuntimeError, 'Sign-in did not finish'):
                bridge.ask('Reply OK', connect=True)
            self.assertEqual(cli.call_count, 2)

    def test_first_save_and_a_stale_tab(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(bridge, 'DATA', Path(directory) / 'vocab.json'):
            server = bridge.ThreadingHTTPServer(('127.0.0.1', 0), bridge.H)
            self.addCleanup(server.server_close)
            thread = threading.Thread(target=server.serve_forever)
            thread.start()
            self.addCleanup(thread.join)
            self.addCleanup(server.shutdown)
            conn = http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=5)
            self.addCleanup(conn.close)
            conn.request('GET', '/vocab.json')
            response = conn.getresponse()
            initial = response.getheader('ETag')
            self.assertEqual(json.load(response)['entries'], [])
            notebook = {'version': 1, 'entries': [{'id': 1, 'phrase': 'take stock'}]}
            conn.request('POST', '/save', json.dumps(notebook), {'If-Match': initial})
            response = conn.getresponse()
            self.assertEqual(response.status, 200)
            self.assertNotEqual(response.getheader('ETag'), initial)
            response.read()
            conn.request('POST', '/save', json.dumps({'version': 1, 'entries': []}), {'If-Match': initial})
            self.assertEqual(conn.getresponse().status, 412)
            self.assertEqual(json.loads(bridge.DATA.read_bytes()), notebook)
            conn.request('GET', '/test_bridge.py')
            self.assertEqual(conn.getresponse().status, 404)


if __name__ == '__main__':
    unittest.main()
