from pathlib import Path
import tempfile
import unittest

from wordy.assets import BrowserAssets


class BrowserAssetsTest(unittest.TestCase):
    def test_packaged_paths_cover_the_public_urls(self):
        root = Path(__file__).resolve().parents[1]
        assets = BrowserAssets(root)
        core = {'runtime-defaults.json', 'index.html', 'app.js', 'lib.js', 'styles.css', 'assets/icon.svg',
                'docs/ai-setup.md', 'docs/ai-setup.zh-CN.md'}
        self.assertTrue(core.issubset(set(assets)))
        self.assertEqual(assets.read('/'), assets.read('/index.html'))
        for filename in assets:
            data, mime = assets.read('/' + filename)
            source = (root / filename).read_bytes()
            if filename.endswith('.md'):
                self.assertEqual(mime, 'text/html')
                self.assertIn(source, data)
                self.assertIn(b'lang="zh-CN"' if 'zh-CN' in filename else b'lang="en"', data)
            else:
                self.assertEqual(data, source)
        self.assertIsNone(assets.read('/bridge.py'))
        self.assertIsNone(assets.read('/vocab.json'))

    def test_only_flat_javascript_modules_join_the_catalogue(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            modules = root / 'modules'
            modules.mkdir()
            (modules / 'notebook.mjs').write_bytes(b'export const version = 1;')
            (modules / 'notes.txt').touch()
            assets = BrowserAssets(root)
            self.assertIn('modules/notebook.mjs', set(assets))
            self.assertEqual(assets.read('/modules/notebook.mjs'),
                             (b'export const version = 1;', 'text/javascript'))
            self.assertIsNone(assets.read('/modules/notes.txt'))
