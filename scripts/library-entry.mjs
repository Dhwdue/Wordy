// Public browser script and CommonJS library used by the existing node test.cjs entry point.
export * from '../modules/notebook.mjs';
export * from '../modules/study.mjs';
export * from '../modules/exchange.mjs';
export * from '../modules/phrases.mjs';
export * from '../modules/prompts.mjs';
import { portablePreferences } from '../modules/portable-preferences.mjs';
import { createProviderConfig } from '../modules/provider-config.mjs';
import { codex } from '../modules/runtime-defaults.mjs';
const providers = createProviderConfig(codex);
export const notebookPreferences = source => portablePreferences(source, providers);
