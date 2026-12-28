const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

// Cover the shared editor through normal list and Settings actions, with deterministic AI replies.
module.exports = async function checkEntryWorkflows(page, file) {
  await page.locator('#gear').click();
  const csv = 'phrase,meaning,category\ntrial entry,CSV meaning,work\nTRIAL ENTRY,duplicate,spoken\n';
  await page.locator('#bulkcsv').setInputFiles({ name: 'entries.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.getByText('Added 1 from CSV.', { exact: true }).waitFor();
  await page.route('**/reconnect', route => route.fulfill({ json: { ready: true, error: '' } }));
  await page.route('**/status', route => route.fulfill({ json: {
    ready: true, bridge: true, model: 'default', dataFile: file, codexAvailable: true,
  } }));
  await page.locator('#reconnect').click();
  await page.getByRole('button', { name: 'Test again' }).waitFor();
  const status = page.locator('#ai-connection-status');
  assert.equal(await status.textContent(), 'Connected using your Codex account on this Mac.');
  assert.equal(await page.locator('#codex-hint').isVisible(), false);
  const gap = await status.evaluate(el => el.getBoundingClientRect().top - el.previousElementSibling.getBoundingClientRect().bottom);
  assert(gap >= 0 && gap <= 6, 'Connection status should sit directly below the controls');
  const editor = page.locator('.prompt-editor');
  if (!await editor.evaluate(e => e.open)) await editor.locator('summary').click();
  await page.locator('#prompt-kind').selectOption('entry');
  await page.locator('#prompt-text').fill('{{text}}');
  await page.locator('#prompt-save').click();
  await page.route('**/ask', route => {
    const phrase = route.request().postDataJSON().prompt;
    if (phrase === 'needs a retry') return route.fulfill({ status: 503, json: { error: 'Test retry' } });
    const duplicate = phrase === 'already here';
    return route.fulfill({ json: { text: JSON.stringify({
      phrase: duplicate ? 'take stock' : phrase, meaning: 'test meaning', category: 'work', use: 3,
      duplicate_of: duplicate ? 'take stock' : '', user_sentence: duplicate ? 'We should take stock before noon.' : '',
      example: 'First example', example2: 'Second example',
    }) } });
  });
  await page.locator('#bulk').fill('already here\nneeds a retry\nnew expression');
  await page.locator('#bulkgo').click();
  await page.getByText('1 saved, 2 need review', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Merge', exact: true }).click();
  await page.getByRole('button', { name: 'Fix', exact: true }).click();
  await page.locator('[data-f=phrase]').fill('fixed expression');
  await page.getByRole('button', { name: 'Ask again', exact: true }).click();
  await page.locator('[data-f=meaning]').waitFor();
  await page.waitForFunction(() => document.querySelector('[data-f=meaning]')?.value === 'test meaning');
  await page.locator('[data-a=save]').click();
  await page.getByText('3 saved', { exact: true }).waitFor();
  const entries = JSON.parse(await fs.readFile(file, 'utf8')).entries;
  assert.equal(entries.filter(e => e.phrase.toLowerCase() === 'trial entry').length, 1);
  assert.equal(entries.find(e => e.phrase === 'take stock').ex2, 'We should take stock before noon.');
  assert.equal(entries.find(e => e.phrase === 'fixed expression').ex1, 'First example');
  assert(entries.some(e => e.phrase === 'new expression'));
  assert.equal(new Set(entries.map(e => e.id)).size, entries.length);
  await page.locator('#gear').click();
  await page.getByRole('cell', { name: 'fixed expression', exact: true }).dblclick();
  await page.getByRole('button', { name: '5 out of 5' }).press('Space');
  assert.equal(await page.getByRole('button', { name: '5 out of 5' }).getAttribute('aria-pressed'), 'true');
  await page.locator('[data-a=save]').click();
  await page.getByRole('cell', { name: 'fixed expression', exact: true }).waitFor();
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).entries.find(e => e.phrase === 'fixed expression').use, 5);
  await page.getByRole('cell', { name: 'fixed expression', exact: true }).dblclick();
  await page.locator('[data-a=delete]').click();
  await page.getByRole('cell', { name: 'fixed expression', exact: true }).waitFor({ state: 'detached' });
  await page.locator('[data-k=cat][data-c=work]').click();
  await page.locator('#q').fill('CSV meaning');
  assert.equal(await page.locator('#count').textContent(), '1 shown');
  assert.equal(await page.locator('tr.row td.ph').textContent(), 'trial entry');
  await page.locator('#q').press('Escape');
  await page.locator('[data-k=all]').click();
  await page.locator('th[data-sort=phrase] button').press('Enter');
  assert.equal(await page.locator('th[data-sort=phrase]').getAttribute('aria-sort'), 'ascending');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('th[data-sort=phrase]').getAttribute('aria-sort'), 'descending');
  const sorted = await page.locator('tr.row td.ph').allTextContents();
  assert.deepEqual(sorted, [...sorted].sort((a, b) => b.localeCompare(a)));
  await page.locator('#showex').uncheck();
  assert.equal(await page.locator('#rows .exc:visible, #rows .note:visible').count(), 0);
  await page.locator('#showex').check();
  await page.locator('#review').hover();
  const initial = await page.locator('#review').getAttribute('data-id');
  const position = await page.locator('.story-count').textContent();
  const direction = position.startsWith('1 /') ? 1 : -1;
  await page.locator(`#review [data-nav="${direction}"]`).click();
  assert.notEqual(await page.locator('#review').getAttribute('data-id'), initial);
  await page.locator(`#review [data-nav="${-direction}"]`).click();
  assert.equal(await page.locator('#review').getAttribute('data-id'), initial);

  const timerState = () => page.locator('#review .timer-arc').evaluate(el => getComputedStyle(el).animationPlayState);
  assert.equal(await timerState(), 'paused');
  await page.mouse.move(0, 0);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#review .timer-arc')).animationPlayState === 'running');
  const next = page.locator('#review [data-nav="1"]');
  await page.locator('#review [data-nav="-1"]').press('Tab');
  assert(await next.evaluate(el => el === document.activeElement && el.matches(':focus-visible')));
  assert.equal(await timerState(), 'paused');
  await page.keyboard.press(direction === 1 ? 'ArrowRight' : 'ArrowLeft');
  assert.notEqual(await page.locator('#review').getAttribute('data-id'), initial);
  assert(await next.evaluate(el => el === document.activeElement));
  assert.equal(await timerState(), 'paused');
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#review .timer-arc')).animationPlayState === 'running');

};
