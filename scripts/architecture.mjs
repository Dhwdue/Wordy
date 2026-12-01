import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'acorn';

const root = new URL('../', import.meta.url);
export const files = ['app.js', ...readdirSync(new URL('modules/', root)).filter(n => n.endsWith('.mjs')).map(n => 'modules/' + n)];

function* nodes(value) {
  if (!value || typeof value !== 'object') return;
  if (value.type) yield value;
  for (const child of Object.values(value)) {
    if (Array.isArray(child)) { for (const part of child) yield* nodes(part); }
    else yield* nodes(child);
  }
}

export const parsed = new Map(files.map(file => [file, [...nodes(parse(readFileSync(new URL(file, root), 'utf8'), {
  ecmaVersion: 'latest', sourceType: 'module',
}))]]));

export function dependencies(file) {
  const edges = [];
  for (const node of parsed.get(file)) {
    if (!['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportExpression'].includes(node.type) || !node.source) continue;
    const ref = node.source.value;
    if (typeof ref !== 'string' || !ref.startsWith('.')) throw new Error(file + ' must import a local asset');
    edges.push(posix.normalize(posix.join(posix.dirname(file), ref)));
  }
  return [...new Set(edges)].sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const output = new URL('docs/architecture/dependencies.md', root);
  const link = file => `[${posix.basename(file)}](../../${file})`;
  const rows = files.map(file => `| ${link(file)} | ${dependencies(file).map(link).join(', ') || '—'} |`);
  const text = ['# Browser import graph', '',
    'Generated from the runtime imports by `npm run architecture:map`. Feature relationships supplied by the application are described in the [ownership map](map.md).', '',
    '| Module | Direct imports |', '| --- | --- |', ...rows, ''].join('\n');
  if (process.argv.includes('--check')) {
    if (readFileSync(output, 'utf8') !== text) throw new Error('Refresh the browser map with npm run architecture:map');
  } else writeFileSync(output, text);
}
