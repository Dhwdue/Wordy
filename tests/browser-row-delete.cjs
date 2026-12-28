const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

module.exports = async function checkRowDelete(page, notebookFile) {
  const entries = async () => JSON.parse(await fs.readFile(notebookFile, 'utf8')).entries;
  const original = await entries();
  const nextId = Math.max(...original.map(entry => entry.id)) + 1;
  const literal = { id: nextId, phrase: 'cook', category: 'spoken', meaning: '做饭' };
  const slang = { id: nextId + 1, phrase: 'cook', category: 'slang', meaning: '表现出色' };
  const all = page.locator('#side [data-k=all]');
  const category = page.locator('#side [data-k=cat][data-c=slang]');
  await all.click();
  await page.locator('#gear').click();
  await page.locator('#loadjson').setInputFiles({
    name: 'two-senses.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1, entries: [...original, literal, slang] })),
  });
  const row = entry => page.locator(`tr.row[data-id="${entry.id}"]`);
  const menu = page.getByRole('menu');
  const remove = menu.getByRole('menuitem', { name: /^Delete/ });
  await row(literal).click();
  await row(slang).click({ button: 'right' });
  await menu.getByRole('menuitem', { name: /^Edit/ }).waitFor();
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });

  // The harness accepts dialogs by default. Cancel just this one and check which sense it names.
  await page.evaluate(() => {
    const originalConfirm = window.confirm;
    window.confirm = message => {
      window.confirm = originalConfirm;
      window.cancelledDeletion = message;
      return false;
    };
  });
  await row(slang).click({ button: 'right' });
  await remove.click();
  const message = await page.evaluate(() => window.cancelledDeletion);
  assert(message.includes(slang.phrase) && message.includes(slang.meaning));
  assert.equal(await page.locator('tr.row').count(), original.length + 2);
  assert.equal((await entries()).length, original.length + 2);

  await category.click();
  await page.locator('#q').fill('cook');
  await row(slang).click({ button: 'right' });
  await remove.click();
  await row(slang).waitFor({ state: 'detached' });
  assert.equal(await category.getAttribute('aria-current'), 'page');
  assert.equal(await page.locator('#count').textContent(), '0 shown');
  assert.equal(await all.locator('span').last().textContent(), String(original.length + 1));
  assert.equal(await category.locator('span').last().textContent(), String(original.filter(e => e.category === 'slang').length));
  // The row disappears before the server acknowledges the write.
  await page.locator('#savebar').waitFor({ state: 'hidden' });
  await page.reload();
  await row(literal).waitFor();
  assert.equal(await row(slang).count(), 0);

  // Deleting a different row must preserve the draft even when the ledger rerenders.
  await row(original[0]).dblclick();
  const draft = page.locator('.form[data-mode="edit"]');
  await draft.locator('[data-f=meaning]').fill('Unfinished edit');
  await row(literal).hover();
  await row(literal).getByRole('button', { name: 'More actions for cook', exact: true }).click();
  await remove.press('Enter');
  await row(literal).waitFor({ state: 'detached' });
  assert.equal(await draft.locator('[data-f=meaning]').inputValue(), 'Unfinished edit');
  await draft.locator('[data-a=cancel]').click();
  await page.locator('#savebar').waitFor({ state: 'hidden' });
  assert.equal(await all.locator('span').last().textContent(), String(original.length));
  assert.deepEqual(await entries(), original);
};
