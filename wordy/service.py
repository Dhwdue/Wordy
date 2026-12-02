"""Notebook and Codex operations shared by the browser and Mac adapters."""
import json


class WordyService:
    def __init__(self, notebook, codex):
        self.notebook = notebook
        self.codex = codex

    def request(self, method, path, body='', revision=None):
        if method == 'GET':
            if path == '/status':
                status = dict(self.codex.status(), bridge=True, dataFile=str(self.notebook.path))
                return 200, json.dumps(status, ensure_ascii=False).encode(), None
            if path == '/vocab.json':
                data, etag = self.notebook.read()
                return 200, data, etag
        if method != 'POST' or path not in ('/save', '/ask', '/reconnect'):
            return 404, b'{"error":"Page not found."}', None
        try:
            request = json.loads(body or '{}')
            if not isinstance(request, dict):
                raise ValueError
        except (ValueError, UnicodeDecodeError):
            return 400, b'{"error":"Expected a JSON object."}', None
        if path == '/save':
            try:
                etag = self.notebook.save(request, revision)
            except ValueError as error:
                return 400, json.dumps({'error': str(error)}).encode(), None
            except OSError as error:
                return 500, json.dumps({'error': str(error)}).encode(), None
            if etag is None:
                return 412, b'{"error":"Another tab changed this notebook."}', None
            return 200, b'{"ok":true}', etag
        probe = path == '/reconnect'
        prompt = request.get('prompt', 'Reply with OK.' if probe else None)
        if not isinstance(prompt, str) or not prompt.strip():
            return 400, b'{"error":"Enter a question."}', None
        answer, status = self.codex.request(prompt, request.get('model'), probe=probe, sign_in=request.get('signIn') is True)
        if answer is None:
            return 503, json.dumps(status, ensure_ascii=False).encode(), None
        result = status if probe else {'text': answer}
        if not probe and 'effectiveModel' in status:
            result['effectiveModel'] = status['effectiveModel']
        return 200, json.dumps(result, ensure_ascii=False).encode(), None
