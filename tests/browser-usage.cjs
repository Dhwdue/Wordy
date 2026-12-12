// Exercise saved notes, on-demand explanations and the separate Learn preview with synthetic data.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

module.exports = async function checkUsage(page, file) {
  const endpoint = 'https://api.openai.com/v1/chat/completions';
  const entry = { phrase: 'no cap', meaning: '真的', category: 'slang', use: 3,
    usage: { tone: '朋友之间', equivalent: '  说真的  ', contrast: ' ', culture: '<b>example</b>' } };
  const entries = async () => JSON.parse(await fs.readFile(file, 'utf8')).entries;
  const cell = phrase => page.getByRole('cell', { name: phrase, exact: true });
  let release;
  const firstExplanation = new Promise(resolve => { release = resolve; });
  let explanations = 0;
  await page.route(endpoint, async route => {
    const prompt = route.request().postDataJSON().messages[0].content;
    let reply = entry;
    if (prompt.startsWith('Explain how this expression')) {
      if (++explanations === 1) await firstExplanation;
      reply = { tone: 'A generated hint.' };
    } else if (prompt.startsWith('Write short scenes')) {
      reply = ['Sam: Do you mean it?\nJo: [[No cap]].'];
    }
    await route.fulfill({ json: { choices: [{ message: { content: JSON.stringify(reply) } }] } });
  });

  try {
    await page.locator('#gear').click();
    await page.locator('[data-seg="vendor"] [data-v="openai"]').click();
    await page.locator('[data-seg="method"] [data-v="openai"]').click();
    await page.locator('#s-key').fill('usage-test-key');
    await page.locator('#gear').click();

    await cell('finicky').dblclick();
    await page.locator('.usage summary').click();
    const first = page.waitForRequest(endpoint);
    await page.getByRole('button', { name: 'Explain usage' }).click();
    await first;
    await page.locator('[data-f=meaning]').fill('A newer draft');
    release();
    await page.locator('.usage-error').waitFor();
    assert.equal(await page.locator('[data-f=meaning]').inputValue(), 'A newer draft');
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await page.getByText('A generated hint.', { exact: true }).waitFor();
    await page.locator('[data-a=cancel]').click();
    assert.equal((await entries()).find(e => e.phrase === 'finicky').usage, undefined);

    await page.locator('#add').fill(entry.phrase);
    await page.locator('#addbtn').click();
    await page.locator('.usage summary').click();
    assert.deepEqual(await page.locator('.usage-list dd').allTextContents(), ['朋友之间', '说真的', '<b>example</b>']);
    await page.getByRole('button', { name: 'Edit usage' }).click();
    await page.getByRole('textbox', { name: 'Tone', exact: true }).fill('只适合熟人');
    await page.getByRole('textbox', { name: 'Cultural context', exact: true }).fill('');
    await page.locator('[data-a=save]').click();
    await cell(entry.phrase).waitFor();
    const stored = (await entries()).find(e => e.phrase === entry.phrase);
    assert.deepEqual(stored.usage, { tone: '只适合熟人', equivalent: '说真的' });
    await page.reload();
    await cell(entry.phrase).dblclick();
    await page.locator('.usage summary').click();
    await page.getByText('只适合熟人', { exact: true }).waitFor();
    await page.locator('[data-a=cancel]').click();

    const reveal = async () => {
      await page.locator('#learnbtn').click();
      await page.locator('[data-f=all]').click();
      await page.locator('[data-f=cat][data-c=slang]').click();
      await page.locator('#lstart').click();
      await page.locator('#lnext').click();
      await page.locator('#lshow').click();
      await page.locator('.usage summary').click();
    };
    await reveal();
    await page.getByText('只适合熟人', { exact: true }).waitFor();
    assert.equal(await page.locator('#lshow').getAttribute('aria-expanded'), 'true');
    await page.locator('#ldone').click();

    await cell(entry.phrase).dblclick();
    await page.locator('.usage summary').click();
    await page.getByRole('button', { name: 'Edit usage' }).click();
    for (const field of await page.locator('.usage-edit textarea').all()) await field.fill('');
    await page.locator('[data-a=save]').click();
    await cell(entry.phrase).waitFor();
    await reveal();
    await page.getByRole('button', { name: 'Explain usage' }).click();
    await page.getByText('A generated hint.', { exact: true }).waitFor();
    await page.locator('#lshow').click();
    await page.locator('#lshow').click();
    await page.locator('.usage summary').click();
    await page.getByText('A generated hint.', { exact: true }).waitFor();
    assert.equal(explanations, 3);
    await page.locator('#ldone').click();
    assert.equal((await entries()).find(e => e.phrase === entry.phrase).usage, undefined);
    await reveal();
    await page.getByRole('button', { name: 'Explain usage' }).waitFor();
    await page.locator('#ldone').click();
  } finally {
    release();
    await page.unroute(endpoint);
  }
};
