"""Short-lived Codex CLI requests owned by one running notebook server."""
from contextlib import suppress
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import threading


def _kill_group(pid):
    with suppress(ProcessLookupError):
        os.killpg(pid, signal.SIGKILL)


class Codex:
    def __init__(self, settings, work_dir: str, home: Path, environ):
        self._default = settings['defaultModel']
        self._automatic = settings['automaticModel']
        self._effort = settings['reasoningEffort']
        self._status = {'ready': None, 'model': self._default, 'error': ''}
        self._home = home
        self._work = work_dir
        ignored = ('CODEX_', 'CLAUDE', 'ANTHROPIC_', 'OPENAI_', 'AI_AGENT')
        self._env = {k: v for k, v in environ.items() if not k.startswith(ignored)}
        self._env['PATH'] = os.pathsep.join([str(home / '.local/bin'), '/opt/homebrew/bin',
                                             '/usr/local/bin', self._env.get('PATH', '')])
        self._lock = threading.Lock()
        self._latest_request = None
        self._terra_unavailable = False
        self._sessions = set()
        self._stopping = False

    def _path(self):
        path = shutil.which('codex', path=self._env['PATH'])
        if not path and sys.platform == 'darwin':
            for apps in (Path('/Applications'), self._home / 'Applications'):
                for bundle, binary in (('ChatGPT.app', 'codex-cli/CodexCLI.app/Contents/MacOS/codex'),
                                       ('Codex.app', 'codex')):
                    candidate = apps / bundle / 'Contents/Resources' / binary
                    if candidate.is_file() and os.access(candidate, os.X_OK):
                        return str(candidate)
        return path

    def status(self):
        return dict(self._status, models=[self._default, self._automatic], codexAvailable=bool(self._path()))

    def _run(self, args, prompt=None, timeout=300):
        cmd = [self._path() or 'codex', *args]
        with self._lock:
            if self._stopping:
                raise RuntimeError('Wordy is quitting.')
            try:
                process = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                           text=True, cwd=self._work, env=self._env, start_new_session=True)
            except FileNotFoundError:
                raise RuntimeError('Wordy couldn’t find Codex on this Mac. Follow the setup guide to install it, then click Connect again.') from None
            self._sessions.add(process.pid)
        with process:
            try:
                stdout, stderr = process.communicate(prompt, timeout=timeout)
            finally:
                with self._lock:
                    _kill_group(process.pid)
                    self._sessions.remove(process.pid)
        return process.returncode, stdout, stderr

    def request(self, prompt, model=None, *, probe=False, sign_in=False):
        """Return an answer (None on failure) and the status of this exact request."""
        ticket = object()
        with self._lock:
            self._latest_request = ticket
            terra_unavailable = self._terra_unavailable
        model = self._automatic if model == self._automatic else self._default
        effective = self._automatic if model == self._default and terra_unavailable and not probe else model
        try:
            if probe and sign_in:
                code, _, _ = self._run(['login', 'status'], timeout=10)
                if code:
                    code, _, _ = self._run(['login'], timeout=180)
                    if code:
                        raise RuntimeError('Sign-in did not finish. Click Connect and complete the sign-in in your browser.')
            args = ['exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--ignore-rules',
                    '-s', 'read-only', '-C', self._work]
            model_args = [] if effective == self._automatic else ['-m', effective, '-c', f'model_reasoning_effort="{self._effort}"']
            timeout = 90 if probe else 300
            code, stdout, stderr = self._run([*args, *model_args, '-'], prompt, timeout=timeout)
            if code and effective == self._default:
                for line in stderr.lower().splitlines():
                    if re.search(r'model_not_found|\b(unknown|unsupported|unrecognized) model\b|\bmodel (is )?not found\b', line) or (
                            self._default.lower() in line and re.search(r'not supported|not available|does not exist|not found|not have access', line)):
                        effective = self._automatic
                        code, stdout, stderr = self._run([*args, '-'], prompt, timeout=timeout)
                        break
            if code:
                error = next((line for line in reversed(stderr.splitlines()) if line.startswith('ERROR:')), '')
                raise RuntimeError(error or 'Codex could not answer. Check your CLI login and model in Settings.')
            answer = stdout.strip()
            if not answer:
                raise RuntimeError('Codex returned an empty answer.')
            status = {'ready': True, 'model': model, 'error': ''}
        except (OSError, RuntimeError, subprocess.SubprocessError) as error:
            message = 'The request timed out. Try connecting again.' if isinstance(error, subprocess.TimeoutExpired) else str(error)
            answer = None
            status = {'ready': False, 'model': model, 'error': message[:300]}
        with self._lock:
            if effective != model:
                status['effectiveModel'] = effective
            if self._latest_request is ticket:
                if model == self._default and (status['ready'] or effective != model):
                    self._terra_unavailable = effective != model
                self._status = status.copy()
        return answer, status

    def stop(self):
        """Stop active process groups and reject workers started during shutdown."""
        with self._lock:
            self._stopping = True
            for pid in self._sessions:
                _kill_group(pid)
