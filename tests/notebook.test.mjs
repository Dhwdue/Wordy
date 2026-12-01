import test from 'node:test';
import assert from 'node:assert/strict';
import { appendEntry, duplicateForDraft, entryDraft, readNotebook } from '../modules/notebook.mjs';
import { fromCSV, uniqueCsvEntries } from '../modules/exchange.mjs';
import { matchPhrase } from '../modules/phrases.mjs';

test('drafts allocate IDs at admission; a model alias wins over its proposed spelling', () => {
  const existing = [{ id: 9, phrase: 'first' }];
  const second = entryDraft({ phrase: 'second', meaning: '2' });
  const third = entryDraft({ phrase: 'third', meaning: '3' });
  assert.equal(appendEntry(existing, third).id, 10);
  assert.equal(appendEntry(existing, second).id, 11);
  assert.equal(duplicateForDraft({ phrase: 'second', duplicate_of: 'FIRST' }, existing).id, 9);
});
test('CSV reserves IDs before filtering and retains its distinct import semantics', () => {
  const existing = [{ id: 17, phrase: 'Used' }];
  const imported = fromCSV('phrase,meaning,hits\nused,a,4\nNew,b,3\nNEW,c,2', existing).entries;
  const [entry] = uniqueCsvEntries(imported, existing);
  assert.deepEqual(imported.map(e => e.id), [18, 19, 20]);
  assert.equal(entry.id, 19);
  assert.deepEqual(entry.srs, { interval: 0, due: null, misses: 0, hits: 3 });
  assert.deepEqual(matchPhrase('The constructor builds it.', 'constructor'), [4, 15]);
});

test('legacy backups keep their normalized SRS field order for file round trips', () => {
  const [entry] = readNotebook({ entries: [{ id: 1, phrase: 'one', srs: { due: null, interval: 4 } }] });
  assert.equal(JSON.stringify(entry.srs), '{"interval":4,"hits":0,"misses":0,"due":null}');
});

test('CSV entries serialize in the same field order as released backups', () => {
  const result = fromCSV('phrase,meaning,category,starred,need_work,misses,hits\ncheck in,notify,work,true,true,2,3', [], '2026-12-01');
  assert.equal(JSON.stringify(result.entries[0]),
    '{"id":1,"phrase":"check in","meaning":"notify","category":"work","topic":"","use":3,"note":"",' +
    '"ex1":"","ex2":"","added":"2026-12-01","flag":true,"star":true,"srs":{"interval":0,"due":null,"misses":2,"hits":3}}');
});
