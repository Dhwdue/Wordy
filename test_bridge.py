import http.client
import json
import io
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


class ReopenTest(unittest.TestCase):
    def test_busy_port_only_reopens_the_same_notebook(self):
        config = bridge.LaunchConfig(Path('/test/notebook.json'), 9182, False)
        for path in (str(config.notebook), '/different/notebook.json'):
            with self.subTest(path=path), patch.object(bridge.LaunchConfig, 'load', return_value=config), \
                    patch.object(bridge, 'WordyServer', side_effect=OSError('in use')), \
                    patch.object(bridge.urllib.request, 'urlopen', return_value=io.BytesIO(
                        json.dumps({'bridge': True, 'dataFile': path}).encode())), \
                    patch.object(bridge.webbrowser, 'open') as open_tab:
                if path == str(config.notebook):
                    bridge.main()
                    open_tab.assert_called_once_with('http://localhost:9182')
                else:
                    with self.assertRaisesRegex(SystemExit, 'Port 9182 is in use'):
                        bridge.main()
                    open_tab.assert_not_called()


class HttpContractTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / 'vocab.json'
        assets = bridge.BrowserAssets(Path(__file__).resolve().parent)
        self.server = bridge.WordyServer(('127.0.0.1', 0), bridge.NotebookFile(self.path), assets)
        self.addCleanup(self.server.server_close)
        thread = threading.Thread(target=self.server.serve_forever)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.shutdown)
        self.conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=5)
        self.addCleanup(self.conn.close)

    def test_first_save_and_a_stale_tab(self):
        self.conn.request('GET', '/vocab.json')
        response = self.conn.getresponse()
        initial = response.getheader('ETag')
        self.assertEqual(json.load(response), {'version': 1, 'entries': [], 'newNotebook': True})
        self.assertFalse(self.path.exists())
        notebook = {'version': 1, 'entries': [{'id': 1, 'phrase': 'take stock'}]}
        self.conn.request('POST', '/save', json.dumps(notebook), {'If-Match': initial})
        response = self.conn.getresponse()
        self.assertEqual(response.status, 200)
        self.assertNotEqual(response.getheader('ETag'), initial)
        response.read()
        self.conn.request('POST', '/save', json.dumps({'version': 1, 'entries': []}), {'If-Match': initial})
        self.assertEqual(self.conn.getresponse().status, 412)
        self.assertEqual(json.loads(self.path.read_bytes()), notebook)
        self.conn.request('GET', '/test_bridge.py')
        self.assertEqual(self.conn.getresponse().status, 404)

    def test_existing_file_and_legacy_unconditional_save(self):
        raw = b'{"version": 1, "entries": [], "extra": "kept"}'
        self.path.write_bytes(raw)
        self.conn.request('GET', '/vocab.json')
        response = self.conn.getresponse()
        first_revision = response.getheader('ETag')
        self.assertEqual(response.read(), raw)
        self.conn.request('POST', '/save', raw)
        response = self.conn.getresponse()
        self.assertEqual(response.status, 200)
        self.assertNotEqual(response.getheader('ETag'), first_revision)
        self.assertEqual(json.load(response), {'ok': True})
        self.assertEqual(json.loads(self.path.read_bytes()), json.loads(raw))

    def test_bad_notebook_keeps_existing_bytes(self):
        self.path.write_bytes(b'previous contents')
        self.conn.request('POST', '/save', '{"version": 1, "entries": null}')
        response = self.conn.getresponse()
        self.assertEqual(response.status, 400)
        self.assertEqual(json.load(response), {'error': 'Invalid notebook.'})
        self.assertEqual(self.path.read_bytes(), b'previous contents')


if __name__ == '__main__':
    unittest.main()
