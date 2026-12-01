from pathlib import Path


class BrowserAssets:
    """The files shared by the local HTTP server and the Mac app build."""

    def __init__(self, root: Path):
        self.root = root
        self._types = {
            'index.html': 'text/html',
            'runtime-defaults.json': 'application/json',
            'styles.css': 'text/css',
            'lib.js': 'text/javascript',
            'app.js': 'text/javascript',
            'assets/icon.svg': 'image/svg+xml',
            'docs/ai-setup.md': 'text/html',
            'docs/ai-setup.zh-CN.md': 'text/html',
        }
        for module in sorted((root / 'modules').glob('*.mjs')):
            if module.is_file():
                self._types[module.relative_to(root).as_posix()] = 'text/javascript'

    def __iter__(self):
        """Resource paths relative to the repository or the frozen bundle."""
        return iter(self._types)

    def read(self, path: str):
        if not path.startswith('/'):
            return None
        filename = 'index.html' if path == '/' else path[1:]
        mime = self._types.get(filename)
        if mime is None:
            return None
        data = (self.root / filename).read_bytes()
        if filename.endswith('.md'):
            lang = 'zh-CN' if 'zh-CN' in filename else 'en'
            title = 'Wordy · 连接 AI' if lang == 'zh-CN' else 'Wordy · AI setup'
            header = (f'<!doctype html><html lang="{lang}"><meta charset="utf-8"><title>{title}</title>'
                      '<meta name="viewport" content="width=device-width, initial-scale=1">'
                      '<link rel="stylesheet" href="/styles.css"><main class="setup-guide">')
            data = header.encode() + data + b'</main></html>'
        return data, mime
