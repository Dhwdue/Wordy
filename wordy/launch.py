"""Resolve environment, Finder launch configuration and previous notebook locations."""
from dataclasses import dataclass
import json
from pathlib import Path


@dataclass(frozen=True)
class LaunchConfig:
    notebook: Path
    port: int
    source_notebook: bool

    @property
    def url(self):
        return f'http://localhost:{self.port}'

    @classmethod
    def load(cls, root, home, env, platform, frozen):
        source_notebook = not frozen and (root / 'vocab.json').is_file()
        mac = platform == 'darwin'
        support = home / ('Library/Application Support' if mac else '.local/share')
        app_data = support / ('Wordy' if mac else 'wordy')
        config_file = app_data / 'launch.json'
        config = json.loads(config_file.read_text(encoding='utf-8')) if config_file.is_file() else {}

        old_data = support / ('Lexicon' if mac else 'lexicon')
        if (old_data / 'vocab.json').is_file() and not (app_data / 'vocab.json').exists():
            app_data = old_data
        directory = (env.get('WORDY_DATA_DIR') or env.get('LEXICON_DATA_DIR')
                     or config.get('notebookDirectory') or (root if source_notebook else app_data))
        port = (env.get('WORDY_PORT') or env.get('LEXICON_PORT') or config.get('port')
                or (8766 if source_notebook else 8767))
        return cls(Path(directory) / 'vocab.json', int(port), source_notebook)
