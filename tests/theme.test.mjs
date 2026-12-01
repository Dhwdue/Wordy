import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { themeChoices, themeDefaults } from '../modules/theme.mjs';

test('every persisted swatch name has one light and one dark palette declaration', async () => {
  const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  for (const [kind, names] of Object.entries(themeChoices)) {
    assert(names.includes(themeDefaults[kind]));
    for (const name of names) {
      const selector = `[data-${kind}="${name}"]`;
      assert.equal(css.split(selector).length - 1, 2, selector);
    }
  }
});
