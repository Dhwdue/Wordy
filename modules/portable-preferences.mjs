import { CATS } from './notebook.mjs';
import { reviewCount } from './study.mjs';
import { prompts } from './prompts.mjs';

// The same allowlist sanitizes both sides of a portable backup. Credentials stay on their Mac.
function notebookPreferences(source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('Invalid notebook preferences.');
  const result = {};
  if (source.settings) {
    const s = source.settings, settings = { prompts: {}, profiles: {} };
    const choices = {
      provider: ['bridge', 'openai', 'anthropic', 'custom'], openAIMethod: ['bridge', 'openai'],
      bridgeModel: ['default', 'gpt-6.1-terra'], accent: ['blue', 'orange', 'green', 'purple', 'teal'],
      hl: ['yellow', 'orange', 'green', 'pink', 'blue'],
    };
    for (const [key, values] of Object.entries(choices)) if (values.includes(s[key])) settings[key] = s[key];
    if (Number.isSafeInteger(s.reviewCount) && s.reviewCount > 0) settings.reviewCount = reviewCount(s.reviewCount);
    if (typeof s.base === 'string') {
      let url;
      try { url = new URL(s.base); } catch { /* An unfinished endpoint is not a portable setting. */ }
      if (url && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash) settings.base = s.base;
    }
    for (const name of Object.keys(prompts)) {
      if (typeof s.prompts?.[name] === 'string') settings.prompts[name] = s.prompts[name];
    }
    for (const provider of ['openai', 'anthropic', 'custom']) {
      if (typeof s.profiles?.[provider]?.model === 'string') settings.profiles[provider] = { model: s.profiles[provider].model };
    }
    result.settings = settings;
  }
  for (const key of ['quizCfg', 'learnCfg']) {
    const c = source[key]; if (!c) continue;
    const cfg = {};
    if (Number.isSafeInteger(c.n) && c.n >= 0) cfg.n = c.n;
    if (Array.isArray(c.cats)) cfg.cats = c.cats.filter(cat => CATS.some(c => c.key === cat));
    for (const flag of ['flag', 'due', 'star']) if (typeof c[flag] === 'boolean') cfg[flag] = c[flag];
    if (key === 'quizCfg' && ['ai', 'examples'].includes(c.src)) cfg.src = c.src;
    result[key] = cfg;
  }
  for (const key of ['side', 'showEx']) if (typeof source[key] === 'boolean') result[key] = source[key];
  for (const key of ['chatPos', 'fabPos']) {
    const pos = source[key];
    if (pos === null || (Number.isFinite(pos?.x) && Number.isFinite(pos?.y))) result[key] = pos && { x: pos.x, y: pos.y };
  }
  if (Array.isArray(source.reviewHistory)) result.reviewHistory = source.reviewHistory.filter(k => typeof k === 'string');
  return result;
}

export { notebookPreferences };
