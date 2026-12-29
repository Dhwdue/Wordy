// Exercise the shared interface with a disposable notebook and browser profile.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright');

async function run() {
  const root = path.resolve(__dirname, '..');
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'wordy-browser-'));
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const origin = 'http://localhost:' + port;
  const notebook = path.join(directory, 'vocab.json');
  const server = spawn('python3', [path.join(root, 'bridge.py'), '--no-open'], {
    cwd: directory,
    env: { ...process.env, HOME: directory, WORDY_PORT: String(port), WORDY_DATA_DIR: directory },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const stopped = once(server, 'exit');
  let browser;
  try {
    let status;
    for (let i = 0; i < 80 && server.exitCode === null; i++) {
      status = await fetch(origin + '/status').then(r => r.json()).catch(() => null);
      if (status) break;
      await delay(100);
    }
    assert.equal(status?.dataFile, notebook);
    browser = await chromium.launch({ executablePath: process.env.WORDY_CHROME || undefined });
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    context.setDefaultTimeout(10000);
    const errors = [];
    context.on('page', page => {
      page.on('pageerror', e => { errors.push(e.message); console.error(e); });
      page.on('dialog', d => d.accept());
    });
    // All real vocabulary stays on the user's machine. This test only uses invented words.
    await context.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.origin === origin && !['/ask', '/reconnect'].includes(target.pathname)) return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(origin);
    await page.getByRole('button', { name: 'Use starter words' }).click();
    await page.getByRole('button', { name: 'Set up later' }).click();
    await page.getByRole('cell', { name: 'conk out', exact: true }).waitFor();
    const add = async (tab, phrase, meaning) => {
      await tab.locator('#add').fill(phrase);
      await tab.locator('#addbtn').click();
      await tab.locator('[data-f=meaning]').fill(meaning);
      await tab.locator('[data-a=save]').click();
      await tab.getByRole('cell', { name: phrase, exact: true }).waitFor();
    };
    const stale = await context.newPage();
    await stale.goto(origin);
    await stale.locator('tr.row').first().waitFor();
    await add(page, 'take stock', 'review the situation');
    await add(stale, 'tab draft', 'keep this edit');
    await stale.locator('#resolve-save').waitFor();
    const recovery = stale.waitForEvent('download');
    await stale.locator('#resolve-save').click();
    const recovered = JSON.parse(await fs.readFile(await (await recovery).path(), 'utf8'));
    assert(recovered.entries.some(e => e.phrase === 'tab draft'));
    await stale.getByRole('cell', { name: 'take stock', exact: true }).waitFor();
    await stale.close();

    const cell = page.getByRole('cell', { name: 'take stock', exact: true });
    await cell.dblclick();
    await page.locator('[data-f=star]').check();
    await page.locator('[data-f=ex1]').fill('Let’s take stock before we go.');
    await page.locator('[data-a=save]').click();
    await page.locator('tr.row').last().waitFor();
    await page.locator('#learnbtn').click();
    await page.locator('#lstart').click();
    await page.locator('#lshow').click();
    await page.locator('.lback.on').waitFor();
    const exampleAudio = page.locator('.lback .spk');
    await exampleAudio.hover();
    await exampleAudio.click();
    assert.equal(await page.locator('#lshow').getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('.usage-list dt').last().innerText(), 'Example');
    await page.keyboard.press('Escape');
    await page.locator('#quizbtn').click();
    await page.locator('button[data-f=star]').click();
    await page.locator('#qstart').click();
    for (const hit of [false, true, true]) {
      const options = page.locator('.choice');
      await options.first().waitFor();
      const texts = await options.locator('span').allTextContents();
      const buttons = await options.allTextContents();
      const correct = buttons.findIndex(t => /take stock|review the situation/.test(t));
      assert(correct >= 0 && texts.length >= 2);
      await options.nth(hit ? correct : (correct + 1) % buttons.length).click();
      await page.locator('#qnext').click();
    }
    await page.locator('.card.done').waitFor();
    await page.locator('#qdone').first().click();
    await page.locator('#gear').click();
    await page.locator('#review-count').fill('3');
    await page.locator('#review-count').press('Tab');
    await page.locator('.prompt-editor summary').click();
    await page.locator('#prompt-text').fill('Explain {{text}}');
    await page.locator('#prompt-save').click();
    const download = page.waitForEvent('download');
    await page.locator('[data-x=json]').click();
    const file = await (await download).path();
    const backup = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(backup.preferences.settings.reviewCount, 3);
    assert.equal(backup.preferences.settings.prompts.entry, 'Explain {{text}}');
    assert.equal(backup.entries.find(e => e.phrase === 'take stock').srs.misses, 1);
    await page.locator('#loadjson').setInputFiles(file);
    await page.locator('#review .s').waitFor();
    await page.reload();
    await page.locator('#review .s').waitFor();
    assert.deepEqual(JSON.parse(await fs.readFile(notebook, 'utf8')).entries, backup.entries);
    await require('./entry-workflows.cjs')(page, notebook);
    await require('./browser-chat.cjs')(page);
    await require('./browser-study.cjs')(page);
    await require('./browser-entry-concurrency.cjs')(page, notebook);
    await require('./browser-usage.cjs')(page, notebook);
    await require('./browser-row-delete.cjs')(page, notebook);
    await require('./browser-appearance.cjs')(page);
    await require('./browser-inbox.cjs')(context, origin);
    assert.deepEqual(errors, []);
    console.log('Browser workflows passed');
  } finally {
    if (browser) await browser.close();
    if (server.exitCode === null) server.kill();
    await stopped;
    await fs.rm(directory, { recursive: true, force: true });
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
