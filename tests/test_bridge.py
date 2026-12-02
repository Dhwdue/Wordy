import http.client
from concurrent.futures import ThreadPoolExecutor
import json
import io
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

import bridge


class ReopenTest(unittest.TestCase):
    def test_busy_port_only_reopens_the_same_notebook(self):
        config = bridge.LaunchConfig(Path('/test/notebook.json'), 9182, False)
        for path in (str(config.notebook), '/different/notebook.json'):
            with self.subTest(path=path), patch.object(bridge.LaunchConfig, 'load', return_value=config), \
                    patch.object(bridge, 'WordyServer', side_effect=OSError('in use')), \
                    patch.object(bridge, 'HTTPConnection') as connect, \
                    patch.object(bridge.webbrowser, 'open') as open_tab:
                response = io.BytesIO(json.dumps({'bridge': True, 'dataFile': path}).encode())
                response.status = 200
                connect.return_value.getresponse.return_value = response
                if path == str(config.notebook):
                    bridge.main()
                    open_tab.assert_called_once_with('http://localhost:9182')
                else:
                    with self.assertRaisesRegex(SystemExit, 'Port 9182 is in use'):
                        bridge.main()
                    open_tab.assert_not_called()
                connect.assert_called_once_with('127.0.0.1', 9182, timeout=2)
                connect.return_value.request.assert_called_once_with('GET', '/status')


class HttpContractTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / 'vocab.json'
        root = Path(__file__).resolve().parents[1]
        defaults = json.loads((root / 'runtime-defaults.json').read_text())
        self.codex = bridge.Codex(defaults['codex'], tmp.name, Path(tmp.name), {})
        self.server = bridge.WordyServer(('127.0.0.1', 0), bridge.NotebookFile(self.path, defaults['notebookVersion']),
                                         bridge.BrowserAssets(root), self.codex)
        self.addCleanup(self.server.server_close)
        thread = threading.Thread(target=self.server.serve_forever)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.shutdown)
        self.conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=5)
        self.addCleanup(self.conn.close)

    def test_parallel_browser_resources_can_load_on_first_visit(self):
        urls = ['/index.html', '/app.js', '/lib.js', '/runtime-defaults.json',
                '/styles.css', '/assets/icon.svg', '/docs/ai-setup.md', '/docs/ai-setup.zh-CN.md'] * 2
        start = threading.Barrier(len(urls))
        def visit(url):
            conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=5)
            try:
                start.wait(timeout=5)
                conn.request('GET', url)
                response = conn.getresponse()
                return response.status, bool(response.read())
            finally:
                conn.close()
        with ThreadPoolExecutor(max_workers=len(urls)) as pool:
            self.assertEqual(list(pool.map(visit, urls)), [(200, True)] * len(urls))

    def test_status_and_codex_route_contracts(self):
        self.conn.request('GET', '/status')
        status = json.load(self.conn.getresponse())
        self.assertEqual(status, dict(self.codex.status(), bridge=True, dataFile=str(self.path)))
        ok = {'ready': True, 'model': 'default', 'error': ''}
        failure = {'ready': False, 'model': 'default', 'error': 'Could not connect'}
        with patch.object(self.codex, 'request', side_effect=[('real answer', ok), ('ok', ok),
                                                              (None, failure)]) as request:
            self.conn.request('POST', '/ask', json.dumps({'prompt': 'question', 'model': 'default'}))
            response = self.conn.getresponse()
            self.assertEqual(response.status, 200)
            self.assertEqual(json.load(response), {'text': 'real answer'})
            request.assert_called_with('question', 'default', probe=False, sign_in=False)
            self.conn.request('POST', '/reconnect', '{"signIn": true}')
            response = self.conn.getresponse()
            self.assertEqual(response.status, 200)
            self.assertEqual(json.load(response), ok)
            request.assert_called_with('Reply with OK.', None, probe=True, sign_in=True)
            self.conn.request('POST', '/ask', '{"prompt":"retry"}')
            response = self.conn.getresponse()
            self.assertEqual(response.status, 503)
            self.assertEqual(json.load(response), failure)

    def test_local_host_origin_and_request_body_checks(self):
        for method, route, body, headers, expected in [
            ('GET', '/status', None, {'Host': 'other.invalid'}, 403),
            ('POST', '/ask', '{}', {'Origin': 'https://other.invalid'}, 403),
            ('POST', '/ask', '[]', {}, 400),
            ('POST', '/ask', '{', {}, 400),
            ('POST', '/ask', '{"prompt": " "}', {}, 400),
            ('POST', '/unknown', '{}', {}, 404),
        ]:
            with self.subTest(method=method, route=route, headers=headers):
                self.conn.request(method, route, body, headers)
                response = self.conn.getresponse()
                self.assertEqual(response.status, expected)
                self.assertIn('error', json.load(response))

    def test_first_save_and_a_stale_tab(self):
        self.conn.request('GET', '/vocab.json')
        response = self.conn.getresponse()
        initial = response.getheader('ETag')
        self.assertEqual(response.getheader('Cache-Control'), 'no-store')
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
        self.conn.request('GET', '/tests/test_bridge.py')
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
