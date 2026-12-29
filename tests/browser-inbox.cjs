const assert = require('node:assert/strict');

// Exercise the Mac message boundary with a disposable notebook and a delayed lookup.
module.exports = async function checkInbox(context, origin) {
  const page = await context.newPage();
  let document = { version: 1, entries: [] }, revision = 1;
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  await page.exposeFunction('service', async message => {
    const reply = data => ({ status: 200, body: JSON.stringify(data), etag: String(revision) });
    if (message.path === '/vocab.json') return reply(document);
    if (message.path === '/status') return reply({ bridge: true, ready: true, codexAvailable: true });
    if (message.path === '/reconnect') return reply({ ready: true });
    if (message.path === '/save') {
      assert.equal(message.revision, String(revision));
      document = JSON.parse(message.body);
      revision++;
      return reply({});
    }
    if (message.path === '/ask') {
      await pending;
      return reply({ text: JSON.stringify({ phrase: 'hold off', meaning: '暂缓', category: 'work',
        user_sentence: 'Can we hold off?', example: 'Hold off on ordering.' }) });
    }
    return true;
  });
  await page.addInitScript(() => {
    window.webkit = { messageHandlers: { wordy: { postMessage: request => window.service(request) } } };
    localStorage.setItem('vocab.settings', JSON.stringify({ provider: 'bridge', autoConnect: true }));
  });
  await page.goto(origin);
  await page.waitForFunction(() => window.wordyCapture);
  assert.equal(await page.evaluate(() => window.wordyCapture('hold off, Can we hold off?')), true);
  assert.equal(document.inbox[0].waiting, true);
  assert.equal(document.entries.length, 0);
  await page.reload();
  await page.waitForFunction(() => window.wordyInbox);
  await page.evaluate(() => window.wordySettings());
  await page.locator('#loadjson').waitFor({ state: 'attached' });
  await page.evaluate(() => window.wordySettings());
  assert.equal(await page.locator('#loadjson').count(), 1);
  await page.evaluate(() => window.wordyInbox());
  finish();
  await page.locator('.accept:enabled').waitFor();
  assert.match(await page.locator('.exc').last().innerText(), /Hold off on ordering/);
  await page.locator('.reject').click();
  await page.waitForFunction(() => document.querySelector('#inbox-count').textContent === '0');
  await page.evaluate(() => window.wordyCanQuit());
  assert.equal(document.inbox, undefined);
  assert.equal(document.entries.length, 0);
  await page.locator('[data-inbox=undo]').click();
  await page.locator('.draft-phrase').click();
  await page.fill('[data-f=ex2]', 'Edited example.');
  await page.click('.accept');
  await page.locator('.empty-list').waitFor();
  await page.evaluate(() => window.wordyCanQuit());
  assert.equal(document.inbox, undefined);
  assert.equal(document.entries.length, 1);
  assert.equal(document.entries[0].ex2, 'Edited example.');
  await page.close();
};
