const assert = require('node:assert/strict');

module.exports = async function checkAppearance(page) {
  await page.locator('#gear').click();
  const accent = page.getByRole('group', { name: 'Theme color' }).getByRole('button', { name: 'teal' });
  const highlight = page.getByRole('group', { name: 'Need-work color' }).getByRole('button', { name: 'pink' });
  await accent.click(); await highlight.click();
  assert.equal(await accent.getAttribute('aria-pressed'), 'true');
  assert.equal(await highlight.getAttribute('aria-pressed'), 'true');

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
