import { today, addDays } from './notebook.mjs';
import { blankOut } from './phrases.mjs';

// ---- spaced repetition ----
// ponytail: interval doubling, not SM-2. Upgrade if you ever want ease factors.
function grade(entry, hit, day = today()) {
  const s = entry.srs;
  if (hit) { s.hits++; s.interval = Math.min(60, Math.max(1, s.interval * 2)); }
  else { s.misses++; s.interval = 1; }
  s.due = addDays(day, s.interval);
  if (s.misses >= 2 && entry.use >= 3) entry.flag = true;
  return entry;
}
const isDue = (e, day = today()) => !!e.srs.due && e.srs.due <= day;

const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const MAX_REVIEW_COUNT = 5;
const reviewCount = n => Number.isSafeInteger(n) ? Math.min(MAX_REVIEW_COUNT, Math.max(1, n)) : MAX_REVIEW_COUNT;

// Deal each saved phrase once per shuffle, even when two entries share a spelling.
function drawReview(entries, history = [], keep = [], count = MAX_REVIEW_COUNT) {
  const key = e => e.phrase.trim().toLowerCase();
  const words = new Map();
  for (const e of entries) {
    const phrase = key(e);
    if (!words.has(phrase)) words.set(phrase, []);
    words.get(phrase).push(e.id);
  }
  const byId = new Map(entries.map(e => [e.id, e]));
  const size = Math.min(reviewCount(count), words.size);
  const picked = new Map(keep.filter(id => byId.has(id)).slice(0, size).map(id => [key(byId.get(id)), id]));
  let seen = new Set(history.filter(k => words.has(k)));
  const take = keys => {
    for (const k of keys) {
      if (picked.size >= size) break;
      const variants = words.get(k);
      picked.set(k, variants[Math.floor(Math.random() * variants.length)]);
      seen.add(k);
    }
  };
  const available = [...words.keys()].filter(k => !picked.has(k));
  take(shuffle(available.filter(k => !seen.has(k))));
  if (picked.size < size) {
    const recent = new Set([...seen].slice(-size));
    seen = new Set();
    const next = available.filter(k => !picked.has(k));
    take([...shuffle(next.filter(k => !recent.has(k))), ...shuffle(next.filter(k => recent.has(k)))]);
  }
  return { ids: [...picked.values()], history: [...seen] };
}

// cfg: {n, cats:[], flag:bool, due:bool, star:bool} — no filter chosen means everything worth drilling
const inScope = (e, cfg, day) => cfg.cats.includes(e.category) || (cfg.flag && e.flag) || (cfg.due && isDue(e, day)) || (cfg.star && e.star);
function pickSession(entries, cfg, day = today()) {
  const c = Object.assign({ n: 10, cats: [], flag: false, due: false, star: false }, cfg);
  const n = c.n;
  let pool = entries;
  if (c.cats.length || c.flag || c.due || c.star) pool = pool.filter(e => inScope(e, c, day));
  else pool = pool.filter(e => e.use > 1);
  const dueNow = shuffle(pool.filter(e => isDue(e, day)));
  const flagged = shuffle(pool.filter(e => !isDue(e, day) && e.flag));
  const fresh = shuffle(pool.filter(e => !isDue(e, day) && !e.flag && !e.srs.due));
  const rest = shuffle(pool.filter(e => !isDue(e, day) && !e.flag && e.srs.due));
  return [...dueNow, ...flagged, ...fresh, ...rest].slice(0, n);
}
function poolSize(entries, cfg, day = today()) {
  const c = Object.assign({ cats: [], flag: false, due: false, star: false }, cfg);
  if (c.cats.length || c.flag || c.due || c.star) return entries.filter(e => inScope(e, c, day)).length;
  return entries.filter(e => e.use > 1).length;
}

// type: 'meaning' (phrase -> meaning), 'phrase' (meaning -> phrase), 'blank'
function makeQuestion(entry, all, type, blankText) {
  if (!type) type = blankText ? 'blank' : shuffle(['meaning', 'phrase', 'blank'])[0];
  let blank = null;
  if (type === 'blank') { blank = blankText || blankOut(entry); if (!blank) type = 'phrase'; }
  const field = type === 'meaning' ? 'meaning' : 'phrase';
  const seen = new Set([entry[field]]);
  const others = all.filter(e => e.meaning !== entry.meaning && e.phrase !== entry.phrase);
  const same = shuffle(others.filter(e => e.category === entry.category));
  const rest = shuffle(others.filter(e => e.category !== entry.category));
  const ds = [...same, ...rest].filter(e => {
    if (seen.has(e[field])) return false;
    seen.add(e[field]); return true;
  }).slice(0, 3);
  const choices = shuffle([entry, ...ds].map(e => ({ text: e[field], ok: e === entry })));
  const prompt = type === 'meaning' ? entry.phrase : type === 'phrase' ? entry.meaning : blank;
  const hint = type === 'blank' ? entry.meaning : type === 'meaning' ? (blankOut(entry) || '') : '';
  return { type, prompt, hint, choices, entry };
}

export { grade, isDue, shuffle, MAX_REVIEW_COUNT, reviewCount, drawReview, pickSession, poolSize, makeQuestion };
