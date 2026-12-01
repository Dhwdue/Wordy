"""A local notebook file and the revisions observed by open tabs."""
import hashlib
import json
from pathlib import Path
import threading


_EMPTY = b'{"version":1,"entries":[],"newNotebook":true}'


def _revision(data):
    return '"' + hashlib.sha256(data).hexdigest() + '"'


class NotebookFile:
    def __init__(self, path: Path):
        self.path = path
        self._lock = threading.Lock()

    def read(self):
        """Return the original bytes and their ETag, also for a first launch."""
        try:
            data = self.path.read_bytes()
        except FileNotFoundError:
            data = _EMPTY
        return data, _revision(data)

    def save(self, notebook, expected_revision=None):
        """Replace the file atomically and return its ETag, or None for a stale revision."""
        if notebook.get('version') != 1 or not isinstance(notebook.get('entries'), list):
            raise ValueError('Invalid notebook.')
        data = json.dumps(notebook, ensure_ascii=False, indent=1).encode()
        with self._lock:
            if expected_revision and expected_revision != self.read()[1]:
                return None
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix('.json.tmp')
            tmp.write_bytes(data)
            tmp.replace(self.path)
        return _revision(data)
