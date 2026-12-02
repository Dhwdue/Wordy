"""Serve one Wordy window over pipes owned by its Mac process."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import sys
import tempfile
from threading import Lock

from wordy.codex import Codex
from wordy.launch import LaunchConfig
from wordy.notebook import NotebookFile
from wordy.service import WordyService


def main():
    root = Path(__file__).resolve().parent
    defaults = json.loads((root / 'runtime-defaults.json').read_text(encoding='utf-8'))
    home = Path.home()
    config = LaunchConfig.load(root, home, os.environ, sys.platform, True)
    with tempfile.TemporaryDirectory(prefix='wordy-') as work, ThreadPoolExecutor(max_workers=4) as ai:
        codex = Codex(defaults['codex'], work, home, os.environ)
        service = WordyService(NotebookFile(config.notebook, defaults['notebookVersion']), codex)
        output_lock = Lock()

        def reply(request):
            try:
                status, body, etag = service.request(request['method'], request['path'],
                                                      request.get('body', ''), request.get('revision'))
                response = {'status': status, 'body': body.decode('utf-8'), 'etag': etag}
            except (OSError, ValueError):
                response = {'status': 500, 'body': '{"error":"Could not access the notebook."}'}
            with output_lock:
                print(json.dumps({'id': request['id'], **response}), flush=True)

        try:
            for line in sys.stdin:
                request = json.loads(line)
                if request['path'] in ('/ask', '/reconnect'):
                    ai.submit(reply, request)
                else:
                    reply(request)
        finally:
            codex.stop()


if __name__ == '__main__':
    main()
