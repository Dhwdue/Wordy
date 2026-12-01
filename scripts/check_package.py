"""Smoke-test a built Mac ZIP using its real launcher and a temporary notebook."""
import argparse
from contextlib import suppress
import http.client
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from wordy.assets import BrowserAssets


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='wordy-package-test-') as work:
        tmp = Path(work)
        subprocess.run(['ditto', '-x', '-k', str(args.archive), str(tmp)], check=True)
        app = tmp / 'Wordy.app'
        subprocess.run(['codesign', '--verify', '--deep', '--strict', str(app)], check=True)
        resources = app / 'Contents/Resources'
        assets = BrowserAssets(ROOT)
        for name in assets:
            assert (resources / name).read_bytes() == (ROOT / name).read_bytes(), name
        assert (resources / 'licenses/wordy/LICENSE').read_bytes() == (ROOT / 'LICENSE').read_bytes()
        assert not any(p.name in {'vocab.json', 'launch.json', '.env', '.DS_Store'} for p in app.rglob('*'))

        with socket.socket() as reservation:
            reservation.bind(('127.0.0.1', 0))
            port = reservation.getsockname()[1]
        notebook = tmp / 'library/vocab.json'
        # The child gets a temporary home so it cannot read a real Finder launch configuration.
        env = dict(os.environ, HOME=work, WORDY_DATA_DIR=str(notebook.parent), WORDY_PORT=str(port))
        launcher = subprocess.Popen([str(app / 'Contents/MacOS/Wordy'), '--no-open'], env=env,
                                    start_new_session=True, stdout=subprocess.DEVNULL)
        conn = http.client.HTTPConnection('127.0.0.1', port, timeout=3)
        try:
            assert launcher.wait(timeout=10) == 0
            deadline = time.monotonic() + 10
            while True:
                try:
                    conn.request('GET', '/status')
                    status = json.load(conn.getresponse())
                    break
                except (ConnectionRefusedError, http.client.RemoteDisconnected):
                    if time.monotonic() >= deadline:
                        raise
                    conn.close()
                    time.sleep(.05)
            assert status['bridge'] and Path(status['dataFile']) == notebook
            # A second launch must find the running notebook even in the frozen runtime.
            stub_bin = tmp / 'bin'
            stub_bin.mkdir()
            (stub_bin / 'osascript').symlink_to('/usr/bin/true')
            reopen = subprocess.run([str(app / 'Contents/MacOS/wordy-server'), '--no-open'],
                                    env=dict(env, PATH=str(stub_bin) + os.pathsep + env['PATH']),
                                    capture_output=True, text=True, timeout=10)
            assert reopen.returncode == 0, reopen.stderr
            for url in ['/', *('/' + name for name in assets)]:
                conn.request('GET', url)
                response = conn.getresponse()
                data, mime = assets.read(url)
                assert response.status == 200 and response.read() == data, url
                assert response.headers.get_content_type() == mime, url
            conn.request('GET', '/vocab.json')
            response = conn.getresponse()
            original = response.getheader('ETag')
            assert original and json.load(response)['newNotebook'] is True
            value = {'version': 1, 'entries': [{'id': 1, 'phrase': 'test'}]}
            conn.request('POST', '/save', json.dumps(value), {'If-Match': original})
            response = conn.getresponse()
            assert response.status == 200 and response.getheader('ETag') != original
            assert json.load(response)['ok'] and json.loads(notebook.read_bytes()) == value
            conn.request('POST', '/quit')
            assert json.load(conn.getresponse())['ok']
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                try:
                    os.killpg(launcher.pid, 0)
                except ProcessLookupError:
                    break
                time.sleep(.05)
            else:
                raise AssertionError('Packaged server did not quit')
        finally:
            conn.close()
            with suppress(ProcessLookupError):
                os.killpg(launcher.pid, signal.SIGKILL)
            launcher.wait()
    print('Mac package verified: signature, runtime assets, launcher, notebook, quit')


if __name__ == '__main__':
    main()
