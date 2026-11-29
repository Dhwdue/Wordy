// Pure logic for Wordy. Loaded by index.html; also required by test.cjs.
const Vocab = (() => {
  const CATS = [
    { key: 'formal', label: 'Formal' },
    { key: 'spoken', label: 'Everyday' },
    { key: 'slang', label: 'Slang' },
    { key: 'work', label: 'Work' },
    { key: 'specialized', label: 'Specialized' },
  ];
  const label = k => (CATS.find(c => c.key === k) || {}).label || k;
  const today = (d = new Date()) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

  const starters = [
    { phrase: 'finicky', meaning: '挑剔的；难伺候的', category: 'spoken', use: 3,
      example: 'My cat is finicky about which bowl I use.',
      example2: 'The printer is finicky about thick paper.', note: 'Works for picky people and temperamental machines.' },
    { phrase: 'wiggle room', meaning: '回旋余地；可以灵活调整的空间', category: 'work', use: 4,
      example: 'Do we have any wiggle room on the deadline?',
      example2: 'I left some wiggle room in the budget for repairs.', note: '' },
  ];

  // ---- export ----
  const cell = s => String(s || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  function toMarkdown(entries) {
    let out = '# Wordy\n';
    for (const c of CATS) {
      const rows = entries.filter(e => e.category === c.key);
      if (!rows.length) continue;
      out += `\n### ${c.label}\n\n| 单词/表达 | 最常见意思 | 例句 1 | 例句 2 |\n| --- | --- | --- | --- |\n`;
      for (const e of rows) out += `| ${cell(e.phrase)} | ${cell(e.meaning)} | ${cell(e.ex1)} | ${cell(e.ex2)} |\n`;
    }
    return out;
  }
  const csvq = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  function toCSV(entries) {
    const head = ['phrase', 'meaning', 'category', 'topic', 'use', 'note', 'example1', 'example2', 'added', 'need_work', 'starred', 'misses', 'hits'];
    const lines = [head.join(',')];
    for (const e of entries) lines.push([e.phrase, e.meaning, e.category, e.topic, e.use, e.note, e.ex1, e.ex2, e.added, e.flag, !!e.star, e.srs.misses, e.srs.hits].map(csvq).join(','));
    return lines.join('\n') + '\n';
  }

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

  function readNotebook(data) {
    if (!Array.isArray(data?.entries) || (data.version != null && data.version !== 1))
      throw new Error('Choose a Wordy JSON backup.');
    const ids = new Set();
    return data.entries.map((e, index) => {
      const invalid = () => { throw new Error(`Check entry ${index + 1} in your backup. Its phrase, ID or study details are invalid.`); };
      if (!e || !Number.isSafeInteger(e.id) || e.id < 1 || ids.has(e.id) ||
          typeof e.phrase !== 'string' || !e.phrase.trim()) invalid();
      ids.add(e.id);
      const entry = { ...e };
      for (const field of ['meaning', 'ex1', 'ex2', 'note', 'topic', 'added']) {
        entry[field] ??= '';
        if (typeof entry[field] !== 'string') invalid();
      }
      entry.category ??= 'spoken';
      entry.use ??= 3;
      if (!CATS.some(c => c.key === entry.category) || !Number.isInteger(entry.use) || entry.use < 1 || entry.use > 5) invalid();
      if (e.srs != null && (typeof e.srs !== 'object' || Array.isArray(e.srs))) invalid();
      for (const field of ['star', 'flag']) if (entry[field] != null && typeof entry[field] !== 'boolean') invalid();
      entry.srs = { interval: 0, hits: 0, misses: 0, due: null, ...e.srs };
      if (['interval', 'hits', 'misses'].some(k => !Number.isSafeInteger(entry.srs[k]) || entry.srs[k] < 0) ||
          (entry.srs.due !== null && (typeof entry.srs.due !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.srs.due)))) invalid();
      return entry;
    });
  }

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

  // --- finding the phrase inside a sentence, whatever form it took ---
  const IRREG = { be: ['is', 'are', 'was', 'were', 'been', 'am'], bite: ['bit', 'bitten'], blow: ['blew', 'blown'], break: ['broke', 'broken'],
    bring: ['brought'], build: ['built'], buy: ['bought'], catch: ['caught'], come: ['came'], cut: ['cut'], do: ['did', 'done'], draw: ['drew', 'drawn'],
    drive: ['drove', 'driven'], eat: ['ate', 'eaten'], fall: ['fell', 'fallen'], feel: ['felt'], find: ['found'], get: ['got', 'gotten'], give: ['gave', 'given'],
    go: ['went', 'gone'], hit: ['hit'], hold: ['held'], keep: ['kept'], know: ['knew', 'known'], lay: ['laid'], leave: ['left'], let: ['let'], lose: ['lost'],
    make: ['made'], mean: ['meant'], pay: ['paid'], put: ['put'], read: ['read'], ride: ['rode'], rise: ['rose'], run: ['ran'], say: ['said'], see: ['saw', 'seen'],
    sell: ['sold'], send: ['sent'], shake: ['shook'], shoot: ['shot'], sit: ['sat'], sleep: ['slept'], speak: ['spoke'], spend: ['spent'], stand: ['stood'],
    stick: ['stuck'], strike: ['struck'], swear: ['swore'], sweep: ['swept'], take: ['took', 'taken'], teach: ['taught'], tell: ['told'], think: ['thought'],
    throw: ['threw', 'thrown'], wear: ['wore', 'worn'], win: ['won'], write: ['wrote', 'written'] };
  const PRON = new Set(['me', 'you', 'him', 'her', 'us', 'them', 'it', 'my', 'your', 'his', 'their', 'our', 'its', 'someone', 'somebody', 'something',
    'oneself', 'myself', 'yourself', 'himself', 'herself', 'themselves', 'ourselves', 'people', "one's", "someone's", "somebody's"]);
  const OPTIONAL = new Set(['the', 'a', 'an', 'your', 'his', 'her', 'their', 'my', 'our', 'someone', 'somebody', "one's", "someone's"]);
  const WORD = /[A-Za-z0-9'\u2019-]+/g;
  function sameWord(p, w) {
    if (p === w) return true;
    if (IRREG[p] && IRREG[p].includes(w)) return true;
    const cut = p.replace(/e$/, ''), dbl = p + p.slice(-1);
    return [p + 's', p + 'es', p + 'd', p + 'ed', p + 'ing', cut + 'ed', cut + 'es', cut + 'ing', dbl + 'ed', dbl + 'ing',
      p.replace(/y$/, 'ies'), p.replace(/y$/, 'ied')].includes(w);
  }
  // Returns [start, end] of the phrase in `text` (any inflection, swapped pronoun, or one or two words in between), or null.
  function matchPhrase(text, phrase) {
    const toks = [...String(text).matchAll(WORD)].map(m => ({ w: m[0].toLowerCase(), i: m.index, len: m[0].length }));
    const ps = (String(phrase).toLowerCase().match(WORD) || []).filter(x => x !== '/');
    if (!ps.length || !toks.length) return null;
    for (let s = 0; s < toks.length; s++) {
      let ti = s, gaps = 0, first = -1, last = -1, ok = true;
      for (const p of ps) {
        let found = -1;
        for (let k = ti; k < Math.min(toks.length, ti + 3); k++) {
          const w = toks[k].w;
          if (sameWord(p, w) || (PRON.has(p) && PRON.has(w))) { found = k; break; }
        }
        if (found < 0) { if (OPTIONAL.has(p)) continue; ok = false; break; }
        if (first < 0) first = found; else gaps += found - ti;
        if (gaps > 2) { ok = false; break; }
        last = found; ti = found + 1;
      }
      if (ok && first >= 0 && last >= 0) return [toks[first].i, toks[last].i + toks[last].len];
    }
    return null;
  }
  function blankOut(entry) {
    for (const ex of [entry.ex1, entry.ex2]) {
      const m = ex && matchPhrase(ex, entry.phrase);
      if (m) return ex.slice(0, m[0]) + '______' + ex.slice(m[1]);
    }
    return null;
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
  // -> {passages:[parts], missing:[entry]}; a part is either a plain string or {shown, entry}
  function parseStory(text, list) {
    const m = String(text).match(/\[[\s\S]*\]/); if (!m) throw new Error('No JSON in model reply');
    const used = new Set(), passages = [];
    for (const raw of JSON.parse(m[0])) {
      const s = String(raw || '').trim(); if (!s) continue;
      const parts = []; let i = 0;
      for (const hit of s.matchAll(/\[\[([^\]]+)\]\]/g)) {
        if (hit.index > i) parts.push(s.slice(i, hit.index));
        const shown = hit[1].trim();
        // the model inflects inside the brackets, so match back through the same matcher the quiz uses
        const entry = list.find(e => e.phrase.toLowerCase() === shown.toLowerCase()) || list.find(e => matchPhrase(shown, e.phrase));
        if (entry) { parts.push({ shown, entry }); used.add(entry.phrase); } else parts.push(shown);
        i = hit.index + hit[0].length;
      }
      if (i < s.length) parts.push(s.slice(i));
      if (parts.some(x => typeof x !== 'string')) passages.push(parts);
    }
    if (!passages.length) throw new Error('The story came back with no marked expressions');
    return { passages, missing: list.filter(e => !used.has(e.phrase)) };
  }
  function parseQuiz(text) {
    const m = String(text).match(/\[[\s\S]*\]/); if (!m) throw new Error('No JSON in model reply');
    const out = {};
    for (const q of JSON.parse(m[0])) if (q && q.phrase && String(q.sentence || '').includes('___')) out[String(q.phrase).toLowerCase()] = String(q.sentence).trim();
    return out;
  }

  // ---- import ----
  function parseCSV(text) {
    const rows = [], t = text.replace(/^\uFEFF/, ''); let row = [], cell = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim()));
  }
  // A CSV with a "meaning" column (our own export) becomes entries directly; anything else becomes "phrase, sentence" lines for the AI.
  function fromCSV(text, entries, day = today()) {
    const rows = parseCSV(text); if (!rows.length) return { entries: [], lines: [] };
    const head = rows[0].map(h => h.trim().toLowerCase());
    if (!head.includes('meaning')) return { entries: [], lines: rows.map(r => r.map(x => x.trim()).filter(Boolean).slice(0, 2).join(', ')) };
    const col = n => head.indexOf(n);
    let nextId = entries.reduce((m, e) => Math.max(m, e.id), 0);
    const out = [];
    for (const r of rows.slice(1)) {
      const g = n => (col(n) >= 0 ? r[col(n)] || '' : '').trim();
      if (!g('phrase')) continue;
      out.push({ id: ++nextId, phrase: g('phrase'), meaning: g('meaning'), category: CATS.some(c => c.key === g('category')) ? g('category') : 'spoken', topic: '',
        use: Math.min(5, Math.max(1, parseInt(g('use'), 10) || 3)), note: g('note'), ex1: g('example1') || g('example'), ex2: g('example2'), added: g('added') || day,
        flag: g('need_work') === 'true', star: g('starred') === 'true', srs: { interval: 0, due: null, misses: Math.max(0, parseInt(g('misses'), 10) || 0), hits: Math.max(0, parseInt(g('hits'), 10) || 0) } });
    }
    return { entries: out, lines: [] };
  }

  // ---- AI ----
  // The editor and the request paths use the same defaults. Values are inserted once as plain text.
  const prompts = {
    entry: {
      label: 'Add or look up a word',
      template: `You maintain an English vocabulary notebook for a Chinese speaker living in the US. The user typed:
"""
{{text}}
"""
Rules for reading it: the phrase is the expression the user typed FIRST, before the first comma, dash or newline. If instead the whole text is one ordinary sentence with no phrase named in front (for example "i am not so up on this"), pick the single expression inside it that is worth learning ("up on") as the phrase, and treat the whole sentence as their sentence. A short set phrase on its own ("bite the bullet") is the phrase itself, not a sentence. The rest, if any, is a sentence where they saw it and may be an unfinished fragment. NEVER swap the phrase for a different word from the sentence. If the phrase is already in the existing list, still return it and fill duplicate_of. Return ONLY a JSON object, no prose, no code fence:
{
 "phrase": "the phrase in its base/dictionary form",
 "meaning": "最常见意思, in Chinese, short, may give 2 senses with /",
 "category": "one of the category keys",
 "use": 1-5 integer, how often an average US adult would hear or use this in a normal week (5 = daily, 1 = rare),
 "note": "empty string, or one short English hint only when it matters: tone (rude / dated / 慎用 objectifying / UK only / sounds sarcastic), or a usage trap",
 "user_sentence": "the user's sentence, completed naturally if it was a fragment; empty string if they gave none",
 "example": "one new short natural sentence a native speaker would actually say, different from user_sentence",
 "example2": "a second new short natural sentence, a different situation from example",
 "duplicate_of": "exact existing phrase if this is already in the list (same phrase or trivially same form), else empty string",
 "skip": true ONLY if the text is not real English worth learning (gibberish, a typo you cannot resolve, a random string); otherwise omit this field
}
Categories: {{categories}}.
Category guide: formal = written / news / formal speech; spoken = everyday conversation, idioms everyone knows; slang = youth, internet, memes, very informal; work = meetings, office, business news; specialized = topic-bound vocabulary you only use when that topic comes up.
Existing phrases: {{phrases}}`,
      values: (text, entries) => ({ text, categories: CATS.map(c => c.key + ' = ' + c.label).join('; '),
        phrases: entries.map(e => e.phrase).join(' | ') }),
    },
    example: {
      label: 'New example sentence',
      template: `Write ONE new short natural English sentence a native speaker would actually say using "{{phrase}}" (meaning: {{meaning}}). It must differ in situation from these: "{{example1}}" / "{{example2}}". Return only the sentence, nothing else.`,
      values: entry => ({ phrase: entry.phrase, meaning: entry.meaning, example1: entry.ex1, example2: entry.ex2 }),
    },
    quiz: {
      label: 'Quiz questions',
      template: `Write one new fill-in-the-blank practice sentence for each English expression below.
Rules: natural English a real person would say or write, 8 to 16 words, a situation DIFFERENT from the existing example, and the expression itself replaced by ______ (six underscores). Inflect naturally around the blank.
Return ONLY a JSON array, no prose, no code fence: [{"phrase":"<the phrase, copied exactly>","sentence":"<sentence with ______>"}]
{{words}}`,
      values: list => ({ words: list.map(e => `- ${e.phrase} (${e.meaning}) existing: ${e.ex1}`).join('\n') }),
    },
    story: {
      label: 'Learning story',
      template: `Write a short story that uses all {{count}} English expressions below in natural context.
Rules: wrap each target expression where it appears with double square brackets, e.g. [[eked out]] — inflect it naturally and put the brackets around the inflected form. Bracket nothing else. Use each expression exactly once.
Natural, vivid prose an adult would read for pleasure; concrete people and situations, not a vocabulary exercise. 50 to 90 words per passage.
Prefer ONE passage. Only if the expressions genuinely cannot share a situation, split into at most 3 passages, each its own scene. Every expression must appear somewhere.
Return ONLY a JSON array of passage strings, no prose, no code fence: ["<passage 1>"]
{{words}}`,
      values: list => ({ count: list.length, words: list.map(e => `- ${e.phrase} (${e.meaning})`).join('\n') }),
    },
    translate: {
      label: 'Passage translation',
      template: `Translate this English passage into natural Simplified Chinese, for a Chinese speaker living in the US.
Match the register: if the English is casual or slangy, the Chinese should be too. Natural over literal. Keep the paragraph breaks.
Return ONLY the translation, no notes, no pinyin, no English.

{{text}}`,
      values: text => ({ text }),
    },
    chat: {
      label: 'Chat about a word',
      template: `You are helping a Chinese speaker living in the US understand an English expression from their vocabulary notebook.
phrase: {{phrase}}
meaning: {{meaning}}
examples: {{example1}} / {{example2}}{{note}}
Answer in English, concrete and short (2–6 sentences unless asked for more). Add a Chinese gloss where it helps. Plain text, no markdown headings or bullet symbols.
Conversation so far:
{{conversation}}
Assistant:`,
      values: (e, messages) => ({ phrase: e.phrase, meaning: e.meaning, example1: e.ex1, example2: e.ex2,
        note: e.note ? '\nnote: ' + e.note : '',
        conversation: messages.map(m => (m.role === 'user' ? 'User: ' : 'Assistant: ') + m.text).join('\n') }),
    },
    suggestions: {
      label: 'Suggested chat questions (one per line)',
      template: `When would this sound natural?
Is this casual or formal?
Give me three more examples.
What’s a similar expression, and how does its meaning differ?
Does it sound natural in writing?
用中文解释一下这个表达的语气和用法。`,
    },
    connection: { label: 'Connection test', template: 'Reply with OK.' },
  };

  function makePrompt(name, overrides, ...args) {
    const prompt = prompts[name];
    const template = overrides[name] || prompt.template;
    const values = prompt.values?.(...args) || {};
    return template.replace(/\{\{(\w+)\}\}/g, (token, key) => Object.hasOwn(values, key) ? values[key] : token);
  }

  function parseAI(text) {
    const m = String(text).match(/\{[\s\S]*\}/);
    if (!m) throw new Error('No JSON in model reply');
    const j = JSON.parse(m[0]);
    if (!CATS.some(c => c.key === j.category)) j.category = 'spoken';
    j.use = Math.min(5, Math.max(1, parseInt(j.use, 10) || 3));
    if (j.skip === true || j.skip === 'true') throw new Error('not a phrase worth adding');
    for (const k of ['phrase', 'meaning', 'note', 'user_sentence', 'example', 'example2', 'duplicate_of']) j[k] = String(j[k] || '').trim();
    if (!j.phrase || !j.meaning) throw new Error('The reply needs both a phrase and a meaning.');
    return j;
  }
  function newEntry(j, entries, day = today()) {
    return {
      id: entries.reduce((m, e) => Math.max(m, e.id), 0) + 1, phrase: j.phrase, meaning: j.meaning, category: j.category,
      topic: '', use: j.use, note: j.note,
      ex1: j.user_sentence || j.example, ex2: j.user_sentence ? j.example : j.example2, added: day, flag: false,
      srs: { interval: 0, due: null, misses: 0, hits: 0 },
    };
  }
  // merging a duplicate keeps the existing entry and takes the new sentence as its second example
  function mergeSentence(existing, incoming) {
    const s = String(incoming.user_sentence || '').trim();
    if (!s) return false;
    const seen = [existing.ex1, existing.ex2].map(x => String(x || '').trim().toLowerCase());
    if (seen.includes(s.toLowerCase())) return false;
    existing.ex2 = s;
    return true;
  }
  const findDup = (phrase, entries) => entries.find(e => e.phrase.toLowerCase() === phrase.toLowerCase());

  return { CATS, starters, MAX_REVIEW_COUNT, reviewCount, drawReview, readNotebook, notebookPreferences, label, today, addDays, toMarkdown, toCSV, grade, isDue, pickSession, poolSize, makeQuestion, blankOut, matchPhrase, prompts, makePrompt, parseQuiz, parseStory, parseAI, mergeSentence, newEntry, findDup, shuffle, parseCSV, fromCSV };
})();
if (typeof module !== 'undefined') module.exports = Vocab;
