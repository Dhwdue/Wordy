#!/usr/bin/env python3
"""Serve one local vocabulary notebook and optional Codex requests."""
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import urllib.request
import webbrowser
from contextlib import suppress
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

from wordy.assets import BrowserAssets
from wordy.launch import LaunchConfig
from wordy.notebook import NotebookFile

MODEL = 'gpt-6.1-terra'
MODELS = [MODEL, 'default']
STATE = {'ready': None, 'model': MODEL, 'error': ''}
WORK_DIR = tempfile.TemporaryDirectory(prefix='wordy-')
WORK = WORK_DIR.name
DROP = ('CODEX_', 'CLAUDE', 'ANTHROPIC_', 'OPENAI_', 'AI_AGENT')
ENV = {k: v for k, v in os.environ.items() if not k.startswith(DROP)}
ENV['PATH'] = os.pathsep.join([str(Path.home() / '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin', ENV.get('PATH', '')])
SESSION_LOCK = threading.Lock()
SESSIONS = set()
STOPPING = threading.Event()


def stop_session(pid):
    with suppress(ProcessLookupError):
        os.killpg(pid, signal.SIGKILL)


def codex_path():
    path = shutil.which('codex', path=ENV['PATH'])
    if not path and sys.platform == 'darwin':
        for apps in (Path('/Applications'), Path.home() / 'Applications'):
            for bundle, binary in (('ChatGPT.app', 'codex-cli/CodexCLI.app/Contents/MacOS/codex'),
                                   ('Codex.app', 'codex')):
                candidate = apps / bundle / 'Contents/Resources' / binary
                if candidate.is_file() and os.access(candidate, os.X_OK):
                    return str(candidate)
    return path


def run_codex(args, prompt=None, timeout=300):
    cmd = [codex_path() or 'codex', *args]
    with SESSION_LOCK:
        if STOPPING.is_set():
            raise RuntimeError('Wordy is quitting.')
        try:
            process = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                       text=True, cwd=WORK, env=ENV, start_new_session=True)
        except FileNotFoundError:
            raise RuntimeError('Wordy couldn’t find Codex on this Mac. Follow the setup guide to install it, then click Connect again.') from None
        SESSIONS.add(process.pid)
    with process:
        try:
            stdout, stderr = process.communicate(prompt, timeout=timeout)
        finally:
            with SESSION_LOCK:
                stop_session(process.pid)
                SESSIONS.remove(process.pid)
    return process.returncode, stdout, stderr


def ask(prompt, model=None, timeout=300, connect=False):
    if connect:
        code, _, _ = run_codex(['login', 'status'], timeout=10)
        if code:
            code, _, _ = run_codex(['login'], timeout=180)
            if code:
                raise RuntimeError('Sign-in did not finish. Click Connect and complete the sign-in in your browser.')
    model = model if model in MODELS else MODEL
    args = ['exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--ignore-rules',
            '-s', 'read-only', '-C', WORK]
    if model != 'default':
        args.extend(['-m', model, '-c', 'model_reasoning_effort="medium"'])
    code, stdout, stderr = run_codex([*args, '-'], prompt, timeout)
    if code:
        error = next((line for line in reversed(stderr.splitlines()) if line.startswith('ERROR:')), '')
        raise RuntimeError(error or 'Codex could not answer. Check your CLI login and model in Settings.')
    if not stdout.strip():
        raise RuntimeError('Codex returned an empty answer.')
    return stdout.strip()


class WordyServer(ThreadingHTTPServer):
    daemon_threads = False

    def __init__(self, address, notebook, assets):
        self.notebook = notebook
        self.assets = assets
        super().__init__(address, Handler)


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
            return self.respond(200, dict(STATE, bridge=True, models=MODELS, dataFile=str(self.server.notebook.path),
                                          codexAvailable=bool(codex_path())))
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
        model = body.get('model') if body.get('model') in MODELS else MODEL
        try:
            answer = ask(prompt, model, timeout=90 if probe else 300, connect=probe and body.get('signIn') is True)
        except (OSError, RuntimeError, subprocess.SubprocessError) as error:
            message = 'The request timed out. Try connecting again.' if isinstance(error, subprocess.TimeoutExpired) else str(error)
            STATE.update(ready=False, model=model, error=message[:300])
            return self.respond(503, dict(STATE))
        STATE.update(ready=True, model=model, error='')
        self.respond(200, dict(STATE) if probe else {'text': answer})


def main():
    root = Path(__file__).resolve().parent
    config = LaunchConfig.load(root, Path.home(), os.environ, sys.platform, getattr(sys, 'frozen', False))
    try:
        server = WordyServer(('127.0.0.1', config.port), NotebookFile(config.notebook), BrowserAssets(root))
    except OSError:
        try:
            with urllib.request.urlopen(config.url + '/status', timeout=2) as r:
                existing = json.load(r)
        except (OSError, ValueError):
            existing = {}
        if existing.get('bridge') and existing.get('dataFile', str(config.notebook) if config.source_notebook else '') == str(config.notebook):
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
        finally:
            with SESSION_LOCK:
                STOPPING.set()
                for pid in SESSIONS:
                    stop_session(pid)


if __name__ == '__main__':
    main()
