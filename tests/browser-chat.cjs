// Run after the starter notebook exists. Requests, speech and storage are in a disposable browser profile.
const assert = require('node:assert/strict');

module.exports = async function checkChat(page) {
  await page.evaluate(() => {
    window.spoken = [];
    const synth = window.speechSynthesis;
    synth.getVoices = () => [{ lang: 'en-GB', name: 'British' }, { lang: 'en-US', name: 'Ava (English US)' }];
    synth.cancel = () => {};
    synth.speak = u => window.spoken.push([u.text, u.lang, u.voice?.name]);
    synth.dispatchEvent(new Event('voiceschanged'));
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true,
      value: class { constructor(text) { this.text = text; } } });
  });
  await page.locator('#gear').click();
  await page.locator('[data-seg="vendor"] [data-v="openai"]').click();
  await page.locator('[data-seg="method"] [data-v="openai"]').click();
  await page.locator('#s-key').fill('synthetic-key');
  await page.locator('#gear').click();

  const prompts = [];
  const citation = '[Cambridge Dictionary](https://dictionary.cambridge.org/dictionary/english/cozy-up-to)';
  let releaseFirst;
  const waiting = new Promise(resolve => { releaseFirst = resolve; });
  const endpoint = 'https://api.openai.com/v1/chat/completions';
  await page.route(endpoint, async route => {
    const i = prompts.push(route.request().postDataJSON().messages[0].content);
    if (i === 1) await waiting;
    await route.fulfill({ json: { choices: [{ message: { content: i === 2 ? citation : 'answer ' + i } }] } });
  });
  try {
    const first = page.getByRole('cell', { name: 'conk out', exact: true });
    const second = page.getByRole('cell', { name: 'hash out', exact: true });
    await first.click();
    await page.keyboard.press('Control+i');
    await page.locator('#chat textarea').fill('first delayed question');
    const sent = page.waitForRequest(endpoint);
    await page.locator('#chat textarea').press('Enter');
    await sent;
    assert.equal(await page.locator('#chatsend').isDisabled(), true);
    await page.locator('#chatx').click();
    await second.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Ask about this expression' }).click();
    await page.locator('#chat textarea').fill('my unsent draft');
    const oldResponse = page.waitForResponse(endpoint);
    releaseFirst(); await oldResponse;
    await page.waitForFunction(() => !document.querySelector('#conn').textContent.includes('Working'));
    assert.equal(await page.locator('#chat textarea').inputValue(), 'my unsent draft');
    assert.equal(await page.locator('#chat .msgs .a').count(), 0);
    assert.equal(await page.locator('#chat .ch b').textContent(), 'hash out');
    await page.locator('#chatsend').click();
    const reply = page.getByText(citation, { exact: true });
    await reply.waitFor();
    assert(await reply.evaluate(el => el.scrollWidth <= el.clientWidth), 'Long citations must wrap inside the reply');
    await page.locator('#chat [data-q]').first().click();
    await page.getByText('answer 3', { exact: true }).waitFor();
    assert(prompts[2].includes('my unsent draft') && prompts[2].includes(citation));
    assert(!prompts[2].includes('first delayed question'));
    await page.locator('#chat textarea').press('Escape');
    await page.locator('#chat').waitFor({ state: 'hidden' });

    await second.hover();
    await second.locator('[data-say]').click();
    assert.deepEqual(await page.evaluate(() => window.spoken), [['hash out', 'en-US', 'Ava (English US)']]);
    assert.equal(await page.locator('tr.row.sel .ph').textContent(), 'conk out');

    const fab = page.locator('#fab');
    const before = await fab.boundingBox();
    await page.mouse.move(before.x + 20, before.y + 20);
    await page.mouse.down();
    await page.mouse.move(before.x - 12, before.y - 8, { steps: 4 });
    await page.mouse.up();
    assert.equal(await page.locator('#chat').isVisible(), false);
    const after = await fab.boundingBox();
    assert(after.x < before.x && after.y < before.y);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('vocab.fabPos')));
    assert.equal(Math.round(saved.x), Math.round(after.x));
    assert.equal(Math.round(saved.y), Math.round(after.y));
    await fab.focus();
    await fab.press('Enter');
    assert.equal(await page.locator('#chat .ch b').textContent(), 'conk out');
    await page.locator('#chatx').click();
    await page.reload(); await first.click();
    assert.deepEqual(await fab.boundingBox(), after);
  } finally {
    releaseFirst();
    await page.unroute(endpoint);
  }
};
