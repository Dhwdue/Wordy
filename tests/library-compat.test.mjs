import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import test from 'node:test';

test('the released browser script and CommonJS library have the same v1 surface', () => {
  const api = 'CATS starters MAX_REVIEW_COUNT reviewCount drawReview readNotebook notebookPreferences label today addDays toMarkdown toCSV grade isDue pickSession poolSize makeQuestion blankOut matchPhrase prompts makePrompt parseQuiz parseStory parseAI mergeSentence newEntry findDup shuffle parseCSV fromCSV'.split(' ').sort();
  const required = createRequire(import.meta.url)('../lib.js');
  const classicScript = vm.runInNewContext(readFileSync(new URL('../lib.js', import.meta.url), 'utf8') + '\nVocab;', { URL });
  for (const library of [required, classicScript]) {
    assert.deepEqual(Object.keys(library).sort(), api);
    assert.equal(library.makePrompt('translate', { translate: '{{text}}' }, 'a phrase'), 'a phrase');
  }
});
