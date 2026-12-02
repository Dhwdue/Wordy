const assert = require('node:assert/strict');

module.exports = async function checkAppearance(page) {
  await page.locator('#gear').click();
  const accent = page.getByRole('group', { name: 'Theme color' }).getByRole('button', { name: 'teal' });
  const highlight = page.getByRole('group', { name: 'Need-work color' }).getByRole('button', { name: 'pink' });
  await accent.click(); await highlight.click();
  assert.equal(await accent.getAttribute('aria-pressed'), 'true');
  assert.equal(await highlight.getAttribute('aria-pressed'), 'true');

  const vendor = page.locator('[data-seg="vendor"]');
  const selected = await vendor.locator('[aria-pressed="true"]').getAttribute('data-v');
  const alternative = vendor.locator(`button:not([data-v="${selected}"])`).first();
  const from = await vendor.locator('[aria-pressed="true"]').boundingBox();
  const to = await alternative.boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2);
  assert.equal(await alternative.getAttribute('aria-pressed'), 'true');
  await vendor.dispatchEvent('pointercancel', { bubbles: true });
  await page.mouse.move(0, 0); await page.mouse.up();
  assert.equal(await vendor.locator('[aria-pressed="true"]').getAttribute('data-v'), selected);

  const colors = [];
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    const current = await page.evaluate(() => {
      const background = selector => getComputedStyle(document.querySelector(selector)).backgroundColor;
      return [background('.sw [data-accent="teal"]'), background('#learnbtn'),
        background('.sw [data-hl="pink"]'), background('#side mark')];
    });
    assert.equal(current[0], current[1]);
    assert.equal(current[2], current[3]);
    colors.push(current);
  }
  assert.notDeepEqual(colors[0], colors[1]);
  await accent.focus(); await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'solid');
  const textSize = page.getByLabel('Text size', { exact: true });
  await textSize.selectOption('130');
  assert.equal(await page.locator('html').evaluate(el => Number(getComputedStyle(el).zoom)), 1.3);
  await page.reload();
  await page.locator('#gear').click();
  assert.equal(await textSize.inputValue(), '130');
  await textSize.selectOption('100');
  await page.locator('#gear').click();

  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 740 });
    const layout = await page.locator('#review').evaluate(card => {
      const r = card.getBoundingClientRect(), text = card.querySelector('.story-text').getBoundingClientRect();
      return { width: document.documentElement.scrollWidth, viewport: innerWidth,
        offset: Math.abs((r.top + r.bottom) - (text.top + text.bottom)) / 2,
        timing: getComputedStyle(card.querySelector('.timer-arc')).animationTimingFunction };
    });
    assert.equal(layout.width, layout.viewport);
    assert(layout.offset < 1);
    assert.match(layout.timing, /steps\(1/);
  }
};
