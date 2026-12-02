"""Runtime adapters point inward; optional build tools must stay outside the app."""
import ast
from importlib.util import resolve_name
from pathlib import Path
import subprocess
import sys
import unittest


ROOT = Path(__file__).resolve().parents[1]


def imports_from(source, package, module_names):
    imports = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            imports.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            base = resolve_name('.' * node.level + (node.module or ''), package)
            for alias in node.names:
                candidate = f'{base}.{alias.name}'
                imports.add(candidate if candidate in module_names else base)
    return imports


class RuntimeImportsTest(unittest.TestCase):
    def test_absolute_and_relative_imports_define_the_same_edges(self):
        modules = {'wordy', 'wordy.codex', 'wordy.notebook'}
        absolute = 'from wordy import codex; from wordy.notebook import NotebookFile'
        relative = 'from . import codex; from .notebook import NotebookFile'
        self.assertEqual(imports_from(absolute, 'wordy', modules), {'wordy.codex', 'wordy.notebook'})
        self.assertEqual(imports_from(relative, 'wordy', modules), imports_from(absolute, 'wordy', modules))

    def test_runtime_modules_are_acyclic_and_independent_of_packaging(self):
        paths = {name: ROOT / f'{name}.py' for name in ('bridge', 'desktop')}
        for path in (ROOT / 'wordy').rglob('*.py'):
            relative = path.relative_to(ROOT).with_suffix('')
            name = '.'.join(relative.parent.parts if relative.name == '__init__' else relative.parts)
            paths[name] = path
        graph = {}
        for name, path in paths.items():
            package = name if path.name == '__init__.py' else name.rpartition('.')[0]
            imports = imports_from(path.read_text(encoding='utf-8'), package, paths)
            for imported in imports:
                self.assertNotIn(imported.split('.')[0], {'scripts', 'PyInstaller', 'dmgbuild'}, (name, imported))
                self.assertNotIn(imported, {'bridge', 'desktop'}, (name, imported))
            graph[name] = imports.intersection(paths)

        def visit(name, path):
            self.assertNotIn(name, path, path + [name])
            for dependency in graph[name]:
                visit(dependency, path + [name])

        for name in graph:
            visit(name, [])

    def test_importing_the_bridge_does_not_open_user_config_or_allocate_workers(self):
        # A fresh interpreter matters: the test runner may already have imported every adapter.
        probe = '''
from contextlib import ExitStack
from unittest.mock import patch
with ExitStack() as guards:
    for name in ('pathlib.Path.home', 'pathlib.Path.read_text', 'pathlib.Path.read_bytes',
                 'tempfile.TemporaryDirectory', 'subprocess.Popen'):
        guards.enter_context(patch(name, side_effect=AssertionError(name + ' ran at import time')))
import bridge, desktop
'''
        subprocess.run([sys.executable, '-B', '-c', probe], cwd=ROOT, check=True)
