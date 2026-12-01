import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, posix } from 'node:path';
import { parse } from 'acorn';

const root = new URL('../', import.meta.url);
const domain = new Set(['notebook', 'exchange', 'phrases', 'study', 'study-session', 'prompts',
  'portable-preferences', 'theme', 'provider-config', 'runtime-defaults']);
const adapters = new Set(['notebook-store', 'browser-preferences', 'ai-connection']);
const features = new Set(['entry-editor', 'ledger', 'expression-chat', 'settings-panel', 'study-screen']);
const views = new Set(['connection-view', 'study-view']);
const sharedUI = new Set(['ui', 'speech']);
const files = ['app.js', ...readdirSync(new URL('modules/', root)).filter(n => n.endsWith('.mjs')).map(n => 'modules/' + n)];
const fileName = file => posix.basename(file, '.mjs');

function* nodes(value) {
  if (!value || typeof value !== 'object') return;
  if (value.type) yield value;
  for (const child of Object.values(value)) {
    if (Array.isArray(child)) { for (const part of child) yield* nodes(part); }
    else yield* nodes(child);
  }
}

const parsed = new Map(files.map(file => [file, [...nodes(parse(readFileSync(new URL(file, root), 'utf8'), {
  ecmaVersion: 'latest', sourceType: 'module',
}))]]));

test('all native modules are reachable, acyclic, local and point inwards', () => {
  const roles = [...domain, ...adapters, ...features, ...views, ...sharedUI];
  assert.deepEqual(roles.sort(), files.filter(f => f !== 'app.js').map(fileName).sort(),
    'Classify every new runtime module before it can introduce an unreviewed dependency');
  const done = new Set(), active = [];
  function visit(file) {
    assert(!active.includes(file), [...active, file].join(' -> '));
    if (done.has(file)) return;
    assert(parsed.has(file), 'Missing packaged module ' + file);
    active.push(file);
    for (const node of parsed.get(file)) {
      if (!['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportExpression'].includes(node.type) || !node.source) continue;
      const ref = node.source.value;
      assert(typeof ref === 'string' && ref.startsWith('.'), file + ' must import a local asset');
      const target = posix.normalize(posix.join(dirname(file), ref));
      const from = fileName(file), to = fileName(target);
      if (domain.has(from)) assert(domain.has(to), file + ' imports an adapter or UI');
      if (adapters.has(from)) assert(domain.has(to) || adapters.has(to), file + ' depends on UI');
      if (sharedUI.has(from)) assert(sharedUI.has(to) || domain.has(to), file + ' imports a view, feature or adapter');
      if (views.has(from)) assert(domain.has(to) || sharedUI.has(to), file + ' imports a feature or adapter');
      if (features.has(from)) assert(!features.has(to), file + ' imports a peer feature; compose at the entry point');
      visit(target);
    }
    active.pop();
    done.add(file);
  }
  visit('app.js');
  assert.deepEqual([...done].sort(), [...files].sort(), 'Dead or unserved runtime file');
});

test('the domain stays independent of DOM, browser storage and network; I/O has explicit owners', () => {
  const storage = new Set(['browser-preferences', 'notebook-store']);
  const http = new Map([
    ['/save', 'notebook-store'], ['/vocab.json', 'notebook-store'],
    ['/ask', 'ai-connection'], ['/reconnect', 'ai-connection'], ['/status', 'ai-connection'], ['/quit', 'app.js'],
  ]);
  for (const [file, tree] of parsed) {
    const owner = fileName(file);
    for (const node of tree) {
      if (node.type === 'Identifier' && domain.has(owner)) {
        assert(!['document', 'window', 'fetch', 'localStorage', 'sessionStorage', 'XMLHttpRequest', 'navigator'].includes(node.name),
          file + ' references browser I/O: ' + node.name);
      }
      if (node.type === 'Identifier' && owner !== 'app.js') {
        if (['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon'].includes(node.name)) {
          assert(['ai-connection', 'notebook-store'].includes(owner), file + ' bypasses a network adapter');
        }
        if (['sessionStorage', 'localStorage'].includes(node.name)) assert.fail(file + ' must receive storage from composition');
      }
      if (node.type === 'MemberExpression' && ['getItem', 'setItem', 'removeItem'].includes(node.property.name)) {
        assert(storage.has(owner), file + ' bypasses the persistence owner');
      }
      if (node.type !== 'Literal' || typeof node.value !== 'string') continue;
      if (/^https?:\/\/(api\.openai\.com|api\.anthropic\.com)\//.test(node.value)) {
        assert.equal(owner, 'ai-connection', file + ' hardcodes an inference endpoint');
      }
      if (http.has(node.value)) assert.equal(owner, http.get(node.value), 'HTTP owner for ' + node.value);
      if (node.value.startsWith('vocab.pending')) assert.equal(owner, 'notebook-store', file);
      else if (/^vocab\.(started|aiSetupPending|settings|review)$/.test(node.value)) assert.equal(owner, 'browser-preferences', file);
      if (node.value === 'gpt-6.1-terra') assert.equal(owner, 'runtime-defaults', file);
    }
  }
});
