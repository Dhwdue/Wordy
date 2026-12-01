#!/usr/bin/env python3
"""Serve one local vocabulary notebook and optional Codex requests."""
from contextlib import closing
from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

from wordy.assets import BrowserAssets
from wordy.codex import Codex
from wordy.launch import LaunchConfig
from wordy.notebook import NotebookFile


class WordyServer(ThreadingHTTPServer):
    # A cold browser tab opens the whole native module graph in a burst.
    request_queue_size = 64
    daemon_threads = False

    def __init__(self, address, notebook, assets, codex):
        self.notebook = notebook
        self.assets = assets
        self.codex = codex
        super().__init__(address, Handler)

    def server_close(self):
        # Interrupt workers before ThreadingHTTPServer joins their request threads.
        self.codex.stop()
        super().server_close()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass  # A Finder launch has no terminal.

    def respond(self, code, data, mime='application/json', etag=None):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', mime + '; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        if etag:
            self.send_header('ETag', etag)
        self.end_headers()
        self.wfile.write(data)

    def parse_request(self):
        if not super().parse_request():
            return False
        hosts = {'localhost:%d' % self.server.server_port, '127.0.0.1:%d' % self.server.server_port}
        origin = self.headers.get('Origin')
        if self.headers.get('Host') not in hosts or (origin and origin not in {'http://' + h for h in hosts}):
            self.respond(403, {'error': 'Open Wordy from the app.'})
            return False
        return True

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/status':
            return self.respond(200, dict(self.server.codex.status(), bridge=True, dataFile=str(self.server.notebook.path)))
        if path == '/vocab.json':
            data, etag = self.server.notebook.read()
            return self.respond(200, data, etag=etag)
        asset = self.server.assets.read(path)
        if asset is not None:
            return self.respond(200, *asset)
        self.respond(404, {'error': 'Page not found.'})

    def do_POST(self):
        if self.path == '/quit':
            self.respond(200, {'ok': True})
            self.server.shutdown()
            return
        if self.path not in ('/save', '/ask', '/reconnect'):
            return self.respond(404, {'error': 'Page not found.'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if length < 0:
                raise ValueError
            body = json.loads(self.rfile.read(length) or b'{}')
            if not isinstance(body, dict):
                raise ValueError
        except (ValueError, UnicodeDecodeError):
            return self.respond(400, {'error': 'Expected a JSON object.'})
        if self.path == '/save':
            try:
                etag = self.server.notebook.save(body, self.headers.get('If-Match'))
            except ValueError as error:
                return self.respond(400, {'error': str(error)})
            except OSError as error:
                return self.respond(500, {'error': str(error)})
            if etag is None:
                return self.respond(412, {'error': 'Another tab changed this notebook.'})
            return self.respond(200, {'ok': True}, etag=etag)
        probe = self.path == '/reconnect'
        prompt = body.get('prompt', 'Reply with OK.' if probe else None)
        if not isinstance(prompt, str) or not prompt.strip():
            return self.respond(400, {'error': 'Enter a question.'})
        answer, status = self.server.codex.request(prompt, body.get('model'), probe=probe, sign_in=body.get('signIn') is True)
        if answer is None:
            return self.respond(503, status)
        self.respond(200, status if probe else {'text': answer})


def main():
    root = Path(__file__).resolve().parent
    defaults = json.loads((root / 'runtime-defaults.json').read_text(encoding='utf-8'))
    config = LaunchConfig.load(root, Path.home(), os.environ, sys.platform, getattr(sys, 'frozen', False))
    with tempfile.TemporaryDirectory(prefix='wordy-') as work:
        codex = Codex(defaults['codex'], work, Path.home(), os.environ)
        try:
            server = WordyServer(('127.0.0.1', config.port), NotebookFile(config.notebook, defaults['notebookVersion']), BrowserAssets(root), codex)
        except OSError:
            try:
                # The packaged runtime can reach loopback without initializing proxies or HTTPS.
                with closing(HTTPConnection('127.0.0.1', config.port, timeout=2)) as connection:
                    connection.request('GET', '/status')
                    response = connection.getresponse()
                    existing = json.load(response) if response.status == 200 else {}
            except (HTTPException, OSError, ValueError):
                existing = {}
            if isinstance(existing, dict) and existing.get('bridge') and existing.get('dataFile', str(config.notebook) if config.source_notebook else '') == str(config.notebook):
                if '--no-open' not in sys.argv:
                    webbrowser.open(config.url)
                return
            message = 'Port %d is in use. Close the other app and reopen Wordy.' % config.port
            if getattr(sys, 'frozen', False) and sys.platform == 'darwin':
                subprocess.run(['osascript', '-e', 'display alert "Wordy" message "' + message + '"'])
            raise SystemExit(message)
        with server:
            if '--no-open' not in sys.argv:
                webbrowser.open(config.url)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == '__main__':
    main()
