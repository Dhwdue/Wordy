"""Check a Mac ZIP and exercise its actual notebook worker over private pipes."""
import argparse
import json
import os
from pathlib import Path
import plistlib
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='wordy-package-test-') as work:
        tmp = Path(work)
        subprocess.run(['ditto', '-x', '-k', str(args.archive), work], check=True)
        app, = tmp.glob('*.app')
        subprocess.run(['codesign', '--verify', '--deep', '--strict', str(app)], check=True)
        contents = app / 'Contents'
        interface = contents / 'Resources/interface'
        info = plistlib.loads((contents / 'Info.plist').read_bytes())
        assert info['CFBundleExecutable'] == 'Wordy' and not info.get('LSUIElement')
        assert 'WebKit.framework' in subprocess.check_output(['otool', '-L', contents / 'MacOS/Wordy'], text=True)
        assert (interface / 'styles.css').read_bytes() == (ROOT / 'styles.css').read_bytes()
        assert b'src="desktop.js"' in (interface / 'index.html').read_bytes()
        assert (interface / 'desktop.js').stat().st_size > 0
        assert (contents / 'Resources/licenses/wordy/LICENSE').read_bytes() == (ROOT / 'LICENSE').read_bytes()
        assert not any(p.name in {'vocab.json', 'browser-preferences.json', 'launch.json', '.env'} for p in app.rglob('*'))

        notebook = tmp / 'notebook/vocab.json'
        env = dict(os.environ, HOME=work, WORDY_DATA_DIR=str(notebook.parent))
        with subprocess.Popen([contents / 'MacOS/wordy-worker'], env=env,
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as worker:
            def request(method, path, body=None, revision=None):
                fields = {'id': 1, 'method': method, 'path': path, 'revision': revision}
                if body is not None:
                    fields['body'] = json.dumps(body)
                worker.stdin.write(json.dumps(fields) + '\n')
                worker.stdin.flush()
                reply = json.loads(worker.stdout.readline())
                assert reply['id'] == 1
                return reply, json.loads(reply['body'])

            try:
                status, result = request('GET', '/status')
                assert status['status'] == 200 and result['bridge'] and Path(result['dataFile']) == notebook
                assert subprocess.run(['lsof', '-anP', '-p', str(worker.pid), '-iTCP', '-sTCP:LISTEN'],
                                      stdout=subprocess.DEVNULL).returncode == 1
                created, result = request('GET', '/vocab.json')
                assert result['newNotebook'] and created['etag']
                value = {'version': 1, 'entries': [{'id': 1, 'phrase': 'test word', 'meaning': '测试'}]}
                saved, result = request('POST', '/save', value, created['etag'])
                assert saved['status'] == 200 and result['ok'] and saved['etag'] != created['etag']
                stale, _ = request('POST', '/save', {'version': 1, 'entries': []}, created['etag'])
                assert stale['status'] == 412
                assert json.loads(notebook.read_bytes()) == value
                invalid, _ = request('POST', '/ask', {'prompt': ''})
                assert invalid['status'] == 400
            finally:
                worker.stdin.close()
                assert worker.wait(timeout=10) == 0
    print('Mac package verified: native window, files, pipe requests, notebook, clean exit, no listening port')


if __name__ == '__main__':
    main()
