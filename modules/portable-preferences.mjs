import { themeChoices, textSizes } from './theme.mjs';
import { CATS } from './notebook.mjs';
import { reviewCount } from './study.mjs';
import { prompts } from './prompts.mjs';

// The same allowlist sanitizes both sides of a portable backup. Credentials stay on their Mac.
function portablePreferences(source, providers) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('Invalid notebook preferences.');
  const result = {};
  if (source.settings) {
    const s = source.settings, settings = { ...providers.portable(s), prompts: {} };
    if (themeChoices.accent.includes(s.accent)) settings.accent = s.accent;
    if (themeChoices.hl.includes(s.hl)) settings.hl = s.hl;
    if (textSizes.includes(s.textSize)) settings.textSize = s.textSize;
    if (Number.isSafeInteger(s.reviewCount) && s.reviewCount > 0) settings.reviewCount = reviewCount(s.reviewCount);
    for (const name of Object.keys(prompts)) {
      if (typeof s.prompts?.[name] === 'string') settings.prompts[name] = s.prompts[name];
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

export { portablePreferences };
