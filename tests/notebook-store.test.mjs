import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotebookStore } from '../modules/notebook-store.mjs';

const entry = phrase => ({ id: 1, phrase });
const document = phrase => ({ version: 1, entries: [entry(phrase)] });
function fixture() {
  const journal = new Map(), requests = [];
  const session = {
    getItem: key => journal.get(key) ?? null,
    setItem: (key, value) => journal.set(key, value),
    removeItem: key => journal.delete(key),
  };
  let disk = document('before'), etag = 1;
  const request = async (url, options) => {
    requests.push({ url, options });
    if (url === '/vocab.json') return Response.json(disk, { headers: { ETag: String(etag) } });
    assert.equal(url, '/save');
    if ('If-Match' in options.headers && options.headers['If-Match'] !== String(etag)) return new Response(null, { status: 412 });
    disk = JSON.parse(options.body);
    return Response.json({ ok: true }, { headers: { ETag: String(++etag) } });
  };
  return { journal, session, requests, request, disk: () => disk,
    open: (fetch = request) => createNotebookStore({ request: fetch, session }) };
}

test('loads the disk file and uses its revision for writes and imports', async () => {
  const f = fixture(), store = f.open();
  assert.deepEqual(await store.load(), document('before'));
  await store.save([entry('edited')], true);
  await store.replace([entry('restored')]);
  assert.deepEqual(f.disk(), document('restored'));
  assert.deepEqual(f.requests.slice(1).map(r => r.options.headers['If-Match']), ['1', '2']);
  assert.equal(store.status, 'saved');
  assert.equal(store.pendingBackup, null);
  assert.equal(f.journal.size, 0);
});

test('restores a v0.1 pending edit and retries only after the bridge returns', async () => {
  const f = fixture(), store = f.open();
  f.journal.set('vocab.pendingSave', JSON.stringify(document('offline')));
  f.journal.set('vocab.pendingRevision', '1');
  assert.deepEqual(await store.load(), document('offline'));
  await store.save([entry('newer')], false);
  assert.equal(store.status, 'pending');
  assert.equal(f.requests.length, 0);
  await store.flush();
  assert.deepEqual(f.disk(), document('newer'));
  assert.equal(store.status, 'saved');
  assert.equal(f.journal.size, 0);
});

test('coalesces edits while a request is in flight and advances the revision once per acknowledgement', async () => {
  const f = fixture();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const store = f.open(async (url, options) => {
    if (options.method === 'POST' && !f.requests.some(r => r.url === '/save')) await gate;
    return f.request(url, options);
  });
  await store.load();
  const first = store.save([entry('one')], true);
  await store.save([entry('two')], true);
  await store.save([entry('three')], true);
  assert.equal(store.status, 'saving');
  release(); await first;
  assert.deepEqual(f.requests.slice(1).map(r => JSON.parse(r.options.body).entries[0].phrase), ['one', 'three']);
  assert.deepEqual(f.requests.slice(1).map(r => r.options.headers['If-Match']), ['1', '2']);
});

test('retries transient failures but retains a conflict for explicit recovery', async () => {
  const f = fixture();
  let failed = false;
  const stale = f.open((url, options) => {
    if (url === '/save' && !failed) { failed = true; return Promise.reject(new Error('offline')); }
    return f.request(url, options);
  });
  const other = f.open();
  await stale.load(); await other.load();
  await stale.save([entry('unsaved')], true);
  assert.equal(stale.status, 'pending');
  await other.replace([entry('winner')]);
  await stale.flush();
  assert.equal(stale.status, 'conflict');
  assert.deepEqual(JSON.parse(stale.pendingBackup), document('unsaved'));
  const count = f.requests.length;
  await stale.flush();
  assert.equal(f.requests.length, count);
  await assert.rejects(stale.replace([entry('replaced')]), /finish saving/);
  stale.discardPending();
  assert.equal(f.journal.size, 0);
  assert.deepEqual(await f.open().load(), document('winner'));
});

test('rejected imports never become pending edits', async () => {
  const f = fixture(), store = f.open(), other = f.open();
  await store.load(); await other.load(); await other.replace([entry('winner')]);
  await assert.rejects(store.replace([entry('stale')]), /another tab/);
  assert.equal(store.pendingBackup, null);
  assert.equal(store.status, 'saved');
  assert.deepEqual(f.disk(), document('winner'));
});

test('a full browser journal cannot strand a successful disk save in the saving state', async () => {
  const f = fixture();
  f.session.setItem = () => { throw new Error('quota exceeded'); };
  const store = f.open();
  await store.load(); await store.save([entry('saved')], true);
  assert.equal(store.status, 'saved');
  await store.save([entry('again')], true);
  assert.deepEqual(f.disk(), document('again'));
});

test('an edit made while importing stays recoverable against its original revision', async () => {
  const f = fixture();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const store = f.open(async (url, options) => {
    if (url === '/save') await gate;
    return f.request(url, options);
  });
  await store.load();
  const imported = store.replace([entry('imported')]);
  await store.save([entry('edit to prior notebook')], true);
  release(); await assert.rejects(imported, /Recover your edits/);
  assert.equal(store.status, 'conflict');
  assert.deepEqual(f.disk(), document('imported'));
  assert.deepEqual(JSON.parse(store.pendingBackup), document('edit to prior notebook'));
  await store.save([entry('another pre-import edit')], true);
  const reloaded = f.open();
  assert.deepEqual(await reloaded.load(), document('another pre-import edit'));
  await reloaded.flush();
  assert.equal(reloaded.status, 'conflict');
  assert.deepEqual(f.disk(), document('imported'));
});

for (const format of ['legacy', 'current']) test(`quota cannot rebase an older ${format} draft onto acknowledged edits`, async () => {
  const f = fixture();
  if (format === 'legacy') {
    f.journal.set('vocab.pendingSave', JSON.stringify(document('P')));
    f.journal.set('vocab.pendingRevision', '1');
  } else {
    const original = f.open();
    await original.load();
    await original.save([entry('P')], false);
  }
  const write = f.session.setItem;
  f.session.setItem = (key, value) => {
    if (value.length > 200) throw new Error('quota exceeded');
    write(key, value);
  };
  const a = 'A'.repeat(300), b = 'B'.repeat(300);
  let releaseA;
  const gate = new Promise(resolve => { releaseA = resolve; });
  const store = f.open(async (url, options) => {
    const text = JSON.parse(options.body).entries[0].phrase;
    if (text === b) throw new Error('offline');
    if (text === a) await gate;
    return f.request(url, options);
  });
  assert.deepEqual(await store.load(), document('P'));
  const first = store.save([entry(a)], true);
  await store.save([entry(b)], true);
  releaseA(); await first;
  assert.deepEqual(f.disk(), document(a));
  assert.equal(store.status, 'pending');
  const reopened = f.open();
  assert.deepEqual(await reopened.load(), document('P'));
  await reopened.flush();
  assert.deepEqual(f.disk(), document(a), 'reload must not replace an acknowledged notebook with the older journal');
  assert.equal(reopened.status, 'conflict');
});

test('a durable checkpoint replaces the legacy pair and reloads both its own bytes and its own revision', async () => {
  const f = fixture();
  f.journal.set('vocab.pendingSave', JSON.stringify(document('old')));
  f.journal.set('vocab.pendingRevision', '1');
  const store = f.open();
  await store.load(); await store.save([entry('new')], false);
  assert.equal(f.journal.size, 1); // The browser can either commit this single record or reject it.
  assert(!f.journal.has('vocab.pendingSave'));
  assert(!f.journal.has('vocab.pendingRevision'));
  const reopened = f.open();
  assert.deepEqual(await reopened.load(), document('new'));
  await reopened.flush();
  assert.equal(f.requests.at(-1).options.headers['If-Match'], '1');
  assert.deepEqual(f.disk(), document('new'));
  assert.equal(f.journal.size, 0);
});
