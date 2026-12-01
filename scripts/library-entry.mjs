// Keep the released standalone browser and CommonJS interface. Internal APIs use native modules.
export { CATS, starters, label, today, addDays, readNotebook, newEntry, mergeSentence, findDup } from '../modules/notebook.mjs';
export { MAX_REVIEW_COUNT, reviewCount, drawReview, grade, isDue, pickSession, poolSize, makeQuestion, shuffle } from '../modules/study.mjs';
export { toMarkdown, toCSV, parseCSV, fromCSV } from '../modules/exchange.mjs';
export { matchPhrase, blankOut } from '../modules/phrases.mjs';
export { prompts, makePrompt, parseQuiz, parseStory, parseAI } from '../modules/prompts.mjs';
import { portablePreferences } from '../modules/portable-preferences.mjs';
import { createProviderConfig } from '../modules/provider-config.mjs';
import { codex } from '../modules/runtime-defaults.mjs';
const providers = createProviderConfig(codex);
export const notebookPreferences = source => portablePreferences(source, providers);
