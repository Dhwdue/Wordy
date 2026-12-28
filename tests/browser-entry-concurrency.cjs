const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

// Hold real UI operations at the two I/O seams. Replies and notebook contents are synthetic.
module.exports = async function checkEditorOwnership(page, notebookFile) {
  const original = await fs.readFile(notebookFile);
  const endpoint = 'https://api.openai.com/v1/chat/completions';
  const sample = phrase => JSON.stringify({ phrase, meaning: 'synthetic meaning', use: 3, category: 'spoken' });
  const deferred = () => {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
  };
  let nextReply, defaultResult = { text: sample('test result') };
  const response = (route, { text, error }) => route.fulfill(error
    ? { status: 503, json: { error: { message: error } } }
    : { json: { choices: [{ message: { content: text } }] } });
  await page.route(endpoint, async route => {
    const held = nextReply; nextReply = null;
    if (!held) return response(route, defaultResult);
    held.started.resolve();
    return response(route, await held.result.promise);
  });
  const hold = () => {
    const result = deferred(), started = deferred();
    nextReply = { result, started };
    return {
      started: started.promise,
      async finish(reply) {
        const received = page.waitForResponse(endpoint);
        result.resolve(reply);
        await received;
        // Wait for the app's promise continuations and repaint, including any stale one.
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      },
    };
  };

  try {
    await page.locator('#gear').click();
    await page.locator('[data-seg="vendor"] [data-v="openai"]').click();
    await page.locator('[data-seg="method"] [data-v="openai"]').click();
    await page.locator('#s-key').fill('editor-test-key');
    await page.locator('#gear').click();
    const existing = page.getByRole('cell', { name: 'conk out', exact: true });
    const edit = page.locator('.form[data-mode="edit"]');
    for (const reply of [{ text: sample('abandoned lookup') }, { error: 'abandoned error' }]) {
      const lookup = hold();
      await page.locator('#add').fill('abandoned lookup');
      await page.locator('#addbtn').click(); await lookup.started;
      await existing.dblclick();
      await edit.locator('[data-f=meaning]').fill('keep this draft');
      await lookup.finish(reply);
      assert.equal(await edit.count(), 1, 'A late lookup replaced an independent edit');
      assert.equal(await edit.locator('[data-f=meaning]').inputValue(), 'keep this draft');
      assert.equal(await page.getByText('abandoned error', { exact: true }).count(), 0);
      await edit.locator('[data-a=cancel]').click();
    }

    await existing.dblclick();
    const example = hold();
    await edit.locator('[data-re=ex1]').click(); await example.started;
    await edit.locator('[data-f=ex1]').fill('Keep the sentence I just typed.');
    await example.finish({ text: 'Late example.' });
    assert.equal(await edit.locator('[data-f=ex1]').inputValue(), 'Keep the sentence I just typed.');
    await edit.locator('[data-a=cancel]').click();

    await page.locator('#gear').click();
    defaultResult = { error: 'synthetic retry' };
    await page.locator('#bulk').fill('skip during retry');
    await page.locator('#bulkgo').click();
    await page.locator('[data-q=retry]').first().waitFor();
    const retry = hold();
    await page.locator('[data-q=retry]').click(); await retry.started;
    await page.locator('[data-q=skip]').click();
    await retry.finish({ text: sample('retired item') });
    assert.equal(await page.locator('.queue-row').count(), 0, 'A skipped retry reopened itself');

    const writing = deferred(), allowImport = deferred();
    await page.route('**/save', async route => {
      writing.resolve(); await allowImport.promise; await route.continue();
    }, { times: 1 });
    const restored = { version: 1, entries: [{ id: 7100, phrase: 'fresh notebook', meaning: 'restored' }] };
    await page.locator('#loadjson').setInputFiles({ name: 'replacement.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(restored)) });
    await writing.promise;
    const bulk = hold();
    if (await page.locator('#bulkgo').isEnabled()) {
      await page.locator('#bulk').fill('from the old notebook');
      await page.locator('#bulkgo').click();
    }
    // Input handlers run synchronously up to their fetch; a disabled/guarded operation issues none.
    const bulkStarted = await page.locator('#bulkgo').isDisabled() && await page.locator('#bulkgo').innerText() !== 'Add all';
    allowImport.resolve();
    await page.getByRole('cell', { name: 'fresh notebook', exact: true }).waitFor();
    if (bulkStarted) { await bulk.started; await bulk.finish({ text: sample('from the old notebook') }); }
    await page.reload();
    await page.getByRole('cell', { name: 'fresh notebook', exact: true }).waitFor();
    assert.deepEqual(JSON.parse(await fs.readFile(notebookFile, 'utf8')).entries.map(e => e.phrase), ['fresh notebook']);
    await page.locator('#gear').click();
    await page.locator('#loadjson').setInputFiles({ name: 'original.json', mimeType: 'application/json', buffer: original });
    await existing.waitFor();
  } finally {
    await page.unroute(endpoint);
  }
};
