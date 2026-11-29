#!/usr/bin/env python3
"""Serve one local vocabulary notebook and optional Codex requests."""
import hashlib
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

HERE = Path(__file__).resolve().parent
LEGACY = not getattr(sys, 'frozen', False) and (HERE / 'vocab.json').is_file()
support = Path.home() / ('Library/Application Support' if sys.platform == 'darwin' else '.local/share')
APP_DATA = support / ('Wordy' if sys.platform == 'darwin' else 'wordy')
config_file = APP_DATA / 'launch.json'
config = json.loads(config_file.read_text(encoding='utf-8')) if config_file.is_file() else {}
old_data = support / ('Lexicon' if sys.platform == 'darwin' else 'lexicon')
if (old_data / 'vocab.json').is_file() and not (APP_DATA / 'vocab.json').exists():
    APP_DATA = old_data
DATA = Path(os.environ.get('WORDY_DATA_DIR') or os.environ.get('LEXICON_DATA_DIR') or config.get('notebookDirectory') or (HERE if LEGACY else APP_DATA)) / 'vocab.json'
PORT = int(os.environ.get('WORDY_PORT') or os.environ.get('LEXICON_PORT') or config.get('port') or (8766 if LEGACY else 8767))
URL = 'http://localhost:%d' % PORT
MODEL = 'gpt-6.1-terra'
MODELS = [MODEL, 'default']
STATE = {'ready': None, 'model': MODEL, 'error': ''}
EMPTY = b'{"version":1,"entries":[],"newNotebook":true}'
WORK_DIR = tempfile.TemporaryDirectory(prefix='wordy-')
WORK = WORK_DIR.name
DROP = ('CODEX_', 'CLAUDE', 'ANTHROPIC_', 'OPENAI_', 'AI_AGENT')
ENV = {k: v for k, v in os.environ.items() if not k.startswith(DROP)}
ENV['PATH'] = os.pathsep.join([str(Path.home() / '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin', ENV.get('PATH', '')])
SESSION_LOCK = threading.Lock()
SAVE_LOCK = threading.Lock()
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


def vocabulary():
    try:
        return DATA.read_bytes()
    except FileNotFoundError:
        return EMPTY


def revision(data):
    return '"' + hashlib.sha256(data).hexdigest() + '"'


class H(BaseHTTPRequestHandler):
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
            return self.respond(200, dict(STATE, bridge=True, models=MODELS, dataFile=str(DATA),
                                          codexAvailable=bool(codex_path())))
        if path in ('/docs/ai-setup.md', '/docs/ai-setup.zh-CN.md'):
            lang = 'zh-CN' if 'zh-CN' in path else 'en'
            fragment = (HERE / path[1:]).read_text(encoding='utf-8')
            title = 'Wordy · 连接 AI' if lang == 'zh-CN' else 'Wordy · AI setup'
            html = (f'<!doctype html><html lang="{lang}"><meta charset="utf-8"><title>{title}</title>'
                    '<meta name="viewport" content="width=device-width, initial-scale=1">'
                    '<link rel="stylesheet" href="/styles.css"><main class="setup-guide">' + fragment + '</main></html>')
            return self.respond(200, html.encode(), 'text/html')
        if path == '/vocab.json':
            data = vocabulary()
            return self.respond(200, data, etag=revision(data))
        assets = {'/': ('index.html', 'text/html'), '/index.html': ('index.html', 'text/html'),
                  '/styles.css': ('styles.css', 'text/css'), '/lib.js': ('lib.js', 'text/javascript'),
                  '/app.js': ('app.js', 'text/javascript'), '/assets/icon.svg': ('assets/icon.svg', 'image/svg+xml')}
        if path in assets:
            file, mime = assets[path]
            return self.respond(200, (HERE / file).read_bytes(), mime)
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
            if body.get('version') != 1 or not isinstance(body.get('entries'), list):
                return self.respond(400, {'error': 'Invalid notebook.'})
            data = json.dumps(body, ensure_ascii=False, indent=1).encode()
            with SAVE_LOCK:
                base = self.headers.get('If-Match')
                if base and base != revision(vocabulary()):
                    return self.respond(412, {'error': 'Another tab changed this notebook.'})
                tmp = DATA.with_suffix('.json.tmp')
                try:
                    DATA.parent.mkdir(parents=True, exist_ok=True)
                    tmp.write_bytes(data)
                    tmp.replace(DATA)
                except OSError as error:
                    return self.respond(500, {'error': str(error)})
            return self.respond(200, {'ok': True}, etag=revision(data))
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
    try:
        server = ThreadingHTTPServer(('127.0.0.1', PORT), H)
    except OSError:
        try:
            with urllib.request.urlopen(URL + '/status', timeout=2) as r:
                existing = json.load(r)
        except (OSError, ValueError):
            existing = {}
        if existing.get('bridge') and existing.get('dataFile', str(DATA) if LEGACY else '') == str(DATA):
            if '--no-open' not in sys.argv:
                webbrowser.open(URL)
            return
        message = 'Port %d is in use. Close the other app and reopen Wordy.' % PORT
        if getattr(sys, 'frozen', False) and sys.platform == 'darwin':
            subprocess.run(['osascript', '-e', 'display alert "Wordy" message "' + message + '"'])
        raise SystemExit(message)
    with server:
        server.daemon_threads = False
        if '--no-open' not in sys.argv:
            webbrowser.open(URL)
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
