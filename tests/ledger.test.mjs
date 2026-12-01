import assert from 'node:assert/strict';
import test from 'node:test';
import { visibleEntries } from '../modules/ledger.mjs';

test('sidebar scopes, search and sorting agree on the saved notebook', () => {
  const entry = (id, phrase, category, extra) => ({
    id, phrase, category, meaning: 'common', use: 3, ex1: '', ex2: '', note: '', srs: { misses: 0 }, ...extra,
  });
  const entries = [entry(1, 'beta', 'work', { flag: true, ex2: 'IN the office' }),
    entry(2, 'alpha', 'formal', { star: true, srs: { misses: 2, due: '2026-01-01' } }),
    entry(3, 'beta', 'spoken', { use: 4, note: 'formal note' })];
  const read = (scope, query = '', sortKey = 'new', sortDir = 'desc') =>
    visibleEntries(entries, { scope, query, sortKey, sortDir }, '2026-01-01').map(e => e.id);
  assert.deepEqual(read({ kind: 'all' }), [3, 2, 1]);
  assert.deepEqual(read({ kind: 'all' }, 'BeTa', 'phrase', 'asc'), [3, 1]);
  assert.deepEqual(read({ kind: 'cat', cat: 'work' }, 'office'), [1]);
  assert.deepEqual(read({ kind: 'flag' }), [1]);
  assert.deepEqual(read({ kind: 'due' }), [2]);
  assert.deepEqual(read({ kind: 'star' }), [2]);
  assert.deepEqual(read({ kind: 'all' }, 'formal'), [3]);
  assert.deepEqual(read({ kind: 'all' }, '', 'weak'), [2, 3, 1]);
  assert.deepEqual(read({ kind: 'all' }, '', 'use'), [3, 2, 1]);
  assert.deepEqual(read({ kind: 'all' }, '', 'cat', 'asc'), [2, 3, 1]);
  assert.deepEqual(entries.map(e => e.id), [1, 2, 3]); // sorting does not reorder the file.
});
