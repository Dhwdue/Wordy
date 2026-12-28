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
    let reply = prompt.includes('play it by ear') ? {
      phrase: 'play it by ear', category: 'spoken', meaning: '到时候再看吧。',
      usage: { tone: '适合商量还没定下的计划。' }, example: 'Let’s play it by ear.',
    } : entry;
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

    await cell('conk out').dblclick();
    const editor = page.locator('.form[data-mode="edit"]');
    await editor.getByRole('button', { name: 'Ask', exact: true }).waitFor();
    assert.doesNotMatch(await editor.innerText(), /\d+ (hit|miss)/);
    await editor.locator('[data-f=meaning]').dblclick();
    const blank = editor.locator('.segrow');
    const bounds = await blank.boundingBox();
    const position = { x: bounds.width - 4, y: bounds.height / 2 };
    await blank.click({ position });
    assert(await editor.isVisible());
    await blank.dblclick({ position });
    await cell('conk out').dblclick();
    const first = page.waitForRequest(endpoint);
    await page.getByRole('button', { name: 'Explain', exact: true }).click();
    await first;
    await page.locator('[data-f=meaning]').fill('A newer draft');
    release();
    await page.locator('.usage-error').waitFor();
    assert.equal(await page.locator('[data-f=meaning]').inputValue(), 'A newer draft');
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await page.locator('[data-usage=tone]').waitFor();
    assert.equal(await page.locator('[data-usage=tone]').inputValue(), 'A generated hint.');
    assert.equal(await page.locator('[data-f=meaning]').inputValue(), 'A newer draft');
    assert.match(await page.locator('[data-f=note]').inputValue(), /罢工/);
    await page.locator('[data-a=cancel]').click();
    assert.equal((await entries()).find(e => e.phrase === 'conk out').usage, undefined);

    await page.locator('#add').fill(entry.phrase);
    await page.locator('#addbtn').click();
    await page.locator('[data-usage=equivalent]').waitFor();
    assert.equal(await page.locator('.form summary').count(), 0);
    assert.equal(await page.locator('[data-usage=equivalent]').inputValue(), '说真的');
    assert.equal(await page.locator('[data-usage=tone]').inputValue(), '朋友之间');
    assert.equal(await page.locator('[data-usage=culture]').inputValue(), '<b>example</b>');
    await page.getByRole('textbox', { name: 'Usage hint' }).fill('只适合熟人');
    await page.getByRole('textbox', { name: 'Cultural context', exact: true }).fill('');
    await page.locator('[data-a=save]').click();
    await cell(entry.phrase).waitFor();
    const stored = (await entries()).find(e => e.phrase === entry.phrase);
    assert.deepEqual(stored.usage, { tone: '只适合熟人', equivalent: '说真的' });
    assert.equal(stored.meaning, '真的');
    await page.locator('#showex').check();
    const row = page.locator('tr.row').filter({ has: cell(entry.phrase) });
    const meaning = row.locator('td').nth(1);
    assert.equal(await meaning.innerText(), '说真的\n只适合熟人');
    const width = (await meaning.boundingBox()).width;
    await page.locator('#showex').uncheck();
    assert.equal(await meaning.innerText(), '说真的');
    assert((await meaning.boundingBox()).width > width);
    await page.reload();
    await cell(entry.phrase).waitFor();
    assert.equal(await meaning.innerText(), '说真的');
    for (const query of ['说真的', '熟人', '真的']) {
      await page.locator('#q').fill(query);
      assert.equal(await row.count(), 1);
    }
    await page.locator('#q').fill('');
    await cell(entry.phrase).dblclick();
    const hint = editor.locator('[data-usage=tone]');
    assert.equal(await hint.inputValue(), '只适合熟人');
    await hint.fill('未保存');
    await page.locator('#showex').check();
    assert.equal(await hint.inputValue(), '未保存');
    await page.locator('[data-a=cancel]').click();

    const reveal = async () => {
      await page.locator('#learnbtn').click();
      await page.locator('[data-f=all]').click();
      await page.locator('[data-f=cat][data-c=slang]').click();
      await page.locator('#lstart').click();
      await page.locator('#lnext').click();
      await page.locator('#lshow').click();
    };
    await reveal();
    await page.getByText('只适合熟人', { exact: true }).waitFor();
    assert.equal(await page.locator('#lshow').getAttribute('aria-expanded'), 'true');
    await page.locator('#ldone').click();

    await cell(entry.phrase).dblclick();
    for (const field of await editor.locator('[data-usage]').all()) await field.fill('');
    await page.locator('[data-a=save]').click();
    await cell(entry.phrase).waitFor();
    await reveal();
    await page.getByRole('button', { name: 'Explain', exact: true }).click();
    await page.getByText('A generated hint.', { exact: true }).waitFor();
    await page.locator('#lshow').click();
    await page.locator('#lshow').click();
    await page.getByText('A generated hint.', { exact: true }).waitFor();
    assert.equal(explanations, 3);
    await page.locator('#ldone').click();
    assert.equal((await entries()).find(e => e.phrase === entry.phrase).usage, undefined);
    await reveal();
    await page.getByRole('button', { name: 'Explain', exact: true }).waitFor();
    await page.locator('#ldone').click();
    await page.locator('#add').fill('play it by ear');
    await page.locator('#addbtn').click();
    assert.equal(await page.locator('.meaning-fields [data-f=meaning]').inputValue(), '到时候再看吧。');
    assert.equal(await page.locator('.meaning-fields [data-usage=tone]').inputValue(), '适合商量还没定下的计划。');
    assert.equal(await page.locator('.usage-extra label').count(), 0);
    await page.locator('[data-a=save]').click();
    await cell('play it by ear').waitFor();
    const idiom = page.locator('tr.row').filter({ has: cell('play it by ear') });
    assert.equal(await idiom.locator('.note').innerText(), '适合商量还没定下的计划。');
    assert.equal(await idiom.locator('.exc').innerText(), 'Let’s play it by ear.');
  } finally {
    release();
    await page.unroute(endpoint);
  }
};
