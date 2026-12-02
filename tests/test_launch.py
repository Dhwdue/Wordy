import json
from pathlib import Path
import tempfile
import unittest

from wordy.launch import LaunchConfig


class LaunchConfigTest(unittest.TestCase):
    def test_mac_location_precedence_is_independent_of_port_precedence(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            root = home / 'src'
            root.mkdir()
            support = home / 'Library/Application Support'
            wordy = support / 'Wordy'
            legacy = support / 'Lexicon'

            def resolve(env=None, frozen=False):
                return LaunchConfig.load(root, home, env or {}, 'darwin', frozen)

            self.assertEqual(resolve().notebook, wordy / 'vocab.json')
            self.assertEqual(resolve().url, 'http://localhost:8767')
            legacy.mkdir(parents=True)
            (legacy / 'vocab.json').touch()
            self.assertEqual(resolve().notebook, legacy / 'vocab.json')
            wordy.mkdir()
            (wordy / 'vocab.json').touch()
            self.assertEqual(resolve().notebook, wordy / 'vocab.json')

            (root / 'vocab.json').touch()
            self.assertEqual(resolve(), LaunchConfig(root / 'vocab.json', 8766, True))
            self.assertEqual(resolve(frozen=True), LaunchConfig(wordy / 'vocab.json', 8767, False))
            saved = home / 'my notebook'
            (wordy / 'launch.json').write_text(json.dumps({'notebookDirectory': str(saved), 'port': 9081}))
            self.assertEqual(resolve(), LaunchConfig(saved / 'vocab.json', 9081, True))
            env = {'LEXICON_DATA_DIR': str(legacy), 'WORDY_PORT': '18082', 'LEXICON_PORT': '18081'}
            self.assertEqual(resolve(env), LaunchConfig(legacy / 'vocab.json', 18082, True))
            env.update(WORDY_DATA_DIR=str(wordy), WORDY_PORT='')
            self.assertEqual(resolve(env), LaunchConfig(wordy / 'vocab.json', 18081, True))

    def test_linux_data_folders(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            config = LaunchConfig.load(home / 'src', home, {}, 'linux', False)
            self.assertEqual(config.notebook, home / '.local/share/wordy/vocab.json')
