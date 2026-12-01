"""Runtime adapters point inward; optional build tools must stay outside the app."""
import ast
from pathlib import Path
import unittest


class RuntimeImportsTest(unittest.TestCase):
    def test_runtime_modules_are_acyclic_and_independent_of_packaging(self):
        root = Path(__file__).resolve().parent
        modules = {path.stem: path for path in (root / 'wordy').glob('*.py')}
        graph = {}
        for name, path in modules.items():
            edges = set()
            for node in ast.walk(ast.parse(path.read_text(encoding='utf-8'))):
                if isinstance(node, ast.Import):
                    imports = [alias.name for alias in node.names]
                elif isinstance(node, ast.ImportFrom):
                    package = node.module or ''
                    if node.level:
                        package = 'wordy.' + package
                    imports = [package + '.' + alias.name for alias in node.names]
                else:
                    continue
                for imported in imports:
                    parts = imported.strip('.').split('.')
                    self.assertNotIn(parts[0], {'bridge', 'scripts', 'PyInstaller'}, (name, imported))
                    if parts[0] == 'wordy' and len(parts) > 1:
                        edges.add(parts[1])
            graph[name] = edges

        def visit(name, path):
            self.assertNotIn(name, path, path + [name])
            for dependency in graph[name]:
                visit(dependency, path + [name])

        for name in graph:
            visit(name, [])
