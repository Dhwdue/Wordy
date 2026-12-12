// Generated from the domain modules by npm run build:lib.
var Vocab = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // scripts/library-entry.mjs
  var library_entry_exports = {};
  __export(library_entry_exports, {
    CATS: () => CATS,
    MAX_REVIEW_COUNT: () => MAX_REVIEW_COUNT,
    addDays: () => addDays,
    blankOut: () => blankOut,
    drawReview: () => drawReview,
    findDup: () => findDup,
    fromCSV: () => fromCSV,
    grade: () => grade,
    isDue: () => isDue,
    label: () => label,
    makePrompt: () => makePrompt,
    makeQuestion: () => makeQuestion,
    matchPhrase: () => matchPhrase,
    mergeSentence: () => mergeSentence,
    newEntry: () => newEntry,
    notebookPreferences: () => notebookPreferences,
    parseAI: () => parseAI,
    parseCSV: () => parseCSV,
    parseQuiz: () => parseQuiz,
    parseStory: () => parseStory,
    pickSession: () => pickSession,
    poolSize: () => poolSize,
    prompts: () => prompts,
    readNotebook: () => readNotebook,
    reviewCount: () => reviewCount,
    shuffle: () => shuffle,
    starters: () => starters,
    toCSV: () => toCSV,
    toMarkdown: () => toMarkdown,
    today: () => today
  });

  // modules/runtime-defaults.mjs
  var notebookVersion = 1;
  var codex = {
    "defaultModel": "gpt-6.1-terra",
    "defaultLabel": "6.1 Terra Med",
    "automaticModel": "default",
    "reasoningEffort": "medium"
  };

  // modules/notebook.mjs
  var CATS = [
    { key: "formal", label: "Formal" },
    { key: "spoken", label: "Everyday" },
    { key: "slang", label: "Slang" },
    { key: "work", label: "Work" },
    { key: "specialized", label: "Specialized" }
  ];
  var label = (k) => (CATS.find((c) => c.key === k) || {}).label || k;
  var usageFields = {
    tone: "Tone",
    equivalent: "In Chinese",
    alternative: "At work",
    contrast: "Compare",
    culture: "Cultural context"
  };
  function normalizeUsage(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const notes = {};
    for (const key of Object.keys(usageFields)) {
      if (typeof value[key] === "string" && value[key].trim()) notes[key] = value[key].trim();
    }
    if (Object.keys(notes).length) return notes;
  }
  var today = (d = /* @__PURE__ */ new Date()) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  var addDays = (d, n) => {
    const t = /* @__PURE__ */ new Date(d + "T00:00:00Z");
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  };
  var starters = [
    {
      phrase: "finicky",
      meaning: "\u6311\u5254\u7684\uFF1B\u96BE\u4F3A\u5019\u7684",
      category: "spoken",
      use: 3,
      example: "My cat is finicky about which bowl I use.",
      example2: "The printer is finicky about thick paper.",
      note: "Works for picky people and temperamental machines."
    },
    {
      phrase: "wiggle room",
      meaning: "\u56DE\u65CB\u4F59\u5730\uFF1B\u53EF\u4EE5\u7075\u6D3B\u8C03\u6574\u7684\u7A7A\u95F4",
      category: "work",
      use: 4,
      example: "Do we have any wiggle room on the deadline?",
      example2: "I left some wiggle room in the budget for repairs.",
      note: ""
    }
  ];
  function readNotebook(data) {
    if (!Array.isArray(data?.entries) || data.version != null && data.version !== notebookVersion)
      throw new Error("Choose a Wordy JSON backup.");
    const ids = /* @__PURE__ */ new Set();
    return data.entries.map((e, index) => {
      const invalid = () => {
        throw new Error(`Check entry ${index + 1} in your backup. Its phrase, ID or study details are invalid.`);
      };
      if (!e || !Number.isSafeInteger(e.id) || e.id < 1 || ids.has(e.id) || typeof e.phrase !== "string" || !e.phrase.trim()) invalid();
      ids.add(e.id);
      const entry = { ...e };
      for (const field of ["meaning", "ex1", "ex2", "note", "topic", "added"]) {
        entry[field] ?? (entry[field] = "");
        if (typeof entry[field] !== "string") invalid();
      }
      entry.category ?? (entry.category = "spoken");
      entry.use ?? (entry.use = 3);
      if (!CATS.some((c) => c.key === entry.category) || !Number.isInteger(entry.use) || entry.use < 1 || entry.use > 5) invalid();
      if (e.srs != null && (typeof e.srs !== "object" || Array.isArray(e.srs))) invalid();
      for (const field of ["star", "flag"]) if (entry[field] != null && typeof entry[field] !== "boolean") invalid();
      const { interval, hits, misses, due } = newSchedule();
      entry.srs = { interval, hits, misses, due, ...e.srs };
      if (["interval", "hits", "misses"].some((k) => !Number.isSafeInteger(entry.srs[k]) || entry.srs[k] < 0) || entry.srs.due !== null && (typeof entry.srs.due !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(entry.srs.due))) invalid();
      return entry;
    });
  }
  function nextEntryId(entries) {
    return entries.reduce((max, entry) => Math.max(max, entry.id), 0) + 1;
  }
  function newSchedule() {
    return { interval: 0, due: null, misses: 0, hits: 0 };
  }
  function entryDraft(j, day = today()) {
    const usage = normalizeUsage(j.usage);
    return {
      phrase: j.phrase,
      meaning: j.meaning,
      category: j.category,
      topic: "",
      use: j.use,
      note: j.note,
      ex1: j.user_sentence || j.example,
      ex2: j.user_sentence ? j.example : j.example2,
      added: day,
      flag: false,
      srs: newSchedule(),
      ...usage && { usage }
    };
  }
  function newEntry(j, entries, day = today()) {
    return { id: nextEntryId(entries), ...entryDraft(j, day) };
  }
  function usageRank(raw) {
    return Math.min(5, Math.max(1, parseInt(raw, 10) || 3));
  }
  function mergeSentence(existing, incoming) {
    const s = String(incoming.user_sentence || "").trim();
    if (!s) return false;
    const seen = [existing.ex1, existing.ex2].map((x) => String(x || "").trim().toLowerCase());
    if (seen.includes(s.toLowerCase())) return false;
    existing.ex2 = s;
    return true;
  }
  var findDup = (phrase, entries) => entries.find((e) => e.phrase.toLowerCase() === phrase.toLowerCase());

  // modules/phrases.mjs
  var IRREG = {
    be: ["is", "are", "was", "were", "been", "am"],
    bite: ["bit", "bitten"],
    blow: ["blew", "blown"],
    break: ["broke", "broken"],
    bring: ["brought"],
    build: ["built"],
    buy: ["bought"],
    catch: ["caught"],
    come: ["came"],
    cut: ["cut"],
    do: ["did", "done"],
    draw: ["drew", "drawn"],
    drive: ["drove", "driven"],
    eat: ["ate", "eaten"],
    fall: ["fell", "fallen"],
    feel: ["felt"],
    find: ["found"],
    get: ["got", "gotten"],
    give: ["gave", "given"],
    go: ["went", "gone"],
    hit: ["hit"],
    hold: ["held"],
    keep: ["kept"],
    know: ["knew", "known"],
    lay: ["laid"],
    leave: ["left"],
    let: ["let"],
    lose: ["lost"],
    make: ["made"],
    mean: ["meant"],
    pay: ["paid"],
    put: ["put"],
    read: ["read"],
    ride: ["rode"],
    rise: ["rose"],
    run: ["ran"],
    say: ["said"],
    see: ["saw", "seen"],
    sell: ["sold"],
    send: ["sent"],
    shake: ["shook"],
    shoot: ["shot"],
    sit: ["sat"],
    sleep: ["slept"],
    speak: ["spoke"],
    spend: ["spent"],
    stand: ["stood"],
    stick: ["stuck"],
    strike: ["struck"],
    swear: ["swore"],
    sweep: ["swept"],
    take: ["took", "taken"],
    teach: ["taught"],
    tell: ["told"],
    think: ["thought"],
    throw: ["threw", "thrown"],
    wear: ["wore", "worn"],
    win: ["won"],
    write: ["wrote", "written"]
  };
  var PRON = /* @__PURE__ */ new Set([
    "me",
    "you",
    "him",
    "her",
    "us",
    "them",
    "it",
    "my",
    "your",
    "his",
    "their",
    "our",
    "its",
    "someone",
    "somebody",
    "something",
    "oneself",
    "myself",
    "yourself",
    "himself",
    "herself",
    "themselves",
    "ourselves",
    "people",
    "one's",
    "someone's",
    "somebody's"
  ]);
  var OPTIONAL = /* @__PURE__ */ new Set(["the", "a", "an", "your", "his", "her", "their", "my", "our", "someone", "somebody", "one's", "someone's"]);
  var WORD = /[A-Za-z0-9'\u2019-]+/g;
  function sameWord(p, w) {
    if (p === w) return true;
    if (Object.hasOwn(IRREG, p) && IRREG[p].includes(w)) return true;
    const cut = p.replace(/e$/, ""), dbl = p + p.slice(-1);
    return [
      p + "s",
      p + "es",
      p + "d",
      p + "ed",
      p + "ing",
      cut + "ed",
      cut + "es",
      cut + "ing",
      dbl + "ed",
      dbl + "ing",
      p.replace(/y$/, "ies"),
      p.replace(/y$/, "ied")
    ].includes(w);
  }
  function matchPhrase(text, phrase) {
    const toks = [...String(text).matchAll(WORD)].map((m) => ({ w: m[0].toLowerCase(), i: m.index, len: m[0].length }));
    const ps = (String(phrase).toLowerCase().match(WORD) || []).filter((x) => x !== "/");
    if (!ps.length || !toks.length) return null;
    for (let s = 0; s < toks.length; s++) {
      let ti = s, gaps = 0, first = -1, last = -1, ok = true;
      for (const p of ps) {
        let found = -1;
        for (let k = ti; k < Math.min(toks.length, ti + 3); k++) {
          const w = toks[k].w;
          if (sameWord(p, w) || PRON.has(p) && PRON.has(w)) {
            found = k;
            break;
          }
        }
        if (found < 0) {
          if (OPTIONAL.has(p)) continue;
          ok = false;
          break;
        }
        if (first < 0) first = found;
        else gaps += found - ti;
        if (gaps > 2) {
          ok = false;
          break;
        }
        last = found;
        ti = found + 1;
      }
      if (ok && first >= 0 && last >= 0) return [toks[first].i, toks[last].i + toks[last].len];
    }
    return null;
  }
  function blankOut(entry) {
    for (const ex of [entry.ex1, entry.ex2]) {
      const m = ex && matchPhrase(ex, entry.phrase);
      if (m) return ex.slice(0, m[0]) + "______" + ex.slice(m[1]);
    }
    return null;
  }

  // modules/study.mjs
  function grade(entry, hit, day = today()) {
    const s = entry.srs;
    if (hit) {
      s.hits++;
      s.interval = Math.min(60, Math.max(1, s.interval * 2));
    } else {
      s.misses++;
      s.interval = 1;
    }
    s.due = addDays(day, s.interval);
    if (s.misses >= 2 && entry.use >= 3) entry.flag = true;
    return entry;
  }
  var isDue = (e, day = today()) => !!e.srs.due && e.srs.due <= day;
  var shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  var MAX_REVIEW_COUNT = 5;
  var reviewCount = (n) => Number.isSafeInteger(n) ? Math.min(MAX_REVIEW_COUNT, Math.max(1, n)) : MAX_REVIEW_COUNT;
  function drawReview(entries, history = [], keep = [], count = MAX_REVIEW_COUNT) {
    const key = (e) => e.phrase.trim().toLowerCase();
    const words = /* @__PURE__ */ new Map();
    for (const e of entries) {
      const phrase = key(e);
      if (!words.has(phrase)) words.set(phrase, []);
      words.get(phrase).push(e.id);
    }
    const byId = new Map(entries.map((e) => [e.id, e]));
    const size = Math.min(reviewCount(count), words.size);
    const picked = new Map(keep.filter((id) => byId.has(id)).slice(0, size).map((id) => [key(byId.get(id)), id]));
    let seen = new Set(history.filter((k) => words.has(k)));
    const take = (keys) => {
      for (const k of keys) {
        if (picked.size >= size) break;
        const variants = words.get(k);
        picked.set(k, variants[Math.floor(Math.random() * variants.length)]);
        seen.add(k);
      }
    };
    const available = [...words.keys()].filter((k) => !picked.has(k));
    take(shuffle(available.filter((k) => !seen.has(k))));
    if (picked.size < size) {
      const recent = new Set([...seen].slice(-size));
      seen = /* @__PURE__ */ new Set();
      const next = available.filter((k) => !picked.has(k));
      take([...shuffle(next.filter((k) => !recent.has(k))), ...shuffle(next.filter((k) => recent.has(k)))]);
    }
    return { ids: [...picked.values()], history: [...seen] };
  }
  var studyDefaults = () => ({ n: 10, cats: [], flag: false, due: false, star: false });
  var hasStudyScope = (c) => !!(c.cats.length || c.flag || c.due || c.star);
  function studyPool(entries, c, day) {
    if (!hasStudyScope(c)) return entries.filter((e) => e.use > 1);
    return entries.filter((e) => c.cats.includes(e.category) || c.flag && e.flag || c.due && isDue(e, day) || c.star && e.star);
  }
  function pickSession(entries, cfg, day = today()) {
    const c = Object.assign(studyDefaults(), cfg);
    const pool = studyPool(entries, c, day);
    const dueNow = shuffle(pool.filter((e) => isDue(e, day)));
    const flagged = shuffle(pool.filter((e) => !isDue(e, day) && e.flag));
    const fresh = shuffle(pool.filter((e) => !isDue(e, day) && !e.flag && !e.srs.due));
    const rest = shuffle(pool.filter((e) => !isDue(e, day) && !e.flag && e.srs.due));
    return [...dueNow, ...flagged, ...fresh, ...rest].slice(0, c.n);
  }
  function poolSize(entries, cfg, day = today()) {
    return studyPool(entries, Object.assign(studyDefaults(), cfg), day).length;
  }
  function makeQuestion(entry, all, type, blankText) {
    if (!type) type = blankText ? "blank" : shuffle(["meaning", "phrase", "blank"])[0];
    let blank = null;
    if (type === "blank") {
      blank = blankText || blankOut(entry);
      if (!blank) type = "phrase";
    }
    const field = type === "meaning" ? "meaning" : "phrase";
    const seen = /* @__PURE__ */ new Set([entry[field]]);
    const others = all.filter((e) => e.meaning !== entry.meaning && e.phrase !== entry.phrase);
    const same = shuffle(others.filter((e) => e.category === entry.category));
    const rest = shuffle(others.filter((e) => e.category !== entry.category));
    const ds = [...same, ...rest].filter((e) => {
      if (seen.has(e[field])) return false;
      seen.add(e[field]);
      return true;
    }).slice(0, 3);
    const choices = shuffle([entry, ...ds].map((e) => ({ text: e[field], ok: e === entry })));
    const prompt = type === "meaning" ? entry.phrase : type === "phrase" ? entry.meaning : blank;
    const hint = type === "blank" ? entry.meaning : type === "meaning" ? blankOut(entry) || "" : "";
    return { type, prompt, hint, choices, entry };
  }

  // modules/exchange.mjs
  var cell = (s) => String(s || "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  function toMarkdown(entries) {
    let out = "# Wordy\n";
    for (const c of CATS) {
      const rows = entries.filter((e) => e.category === c.key);
      if (!rows.length) continue;
      out += `
### ${c.label}

| \u5355\u8BCD/\u8868\u8FBE | \u6700\u5E38\u89C1\u610F\u601D | \u4F8B\u53E5 1 | \u4F8B\u53E5 2 |
| --- | --- | --- | --- |
`;
      for (const e of rows) out += `| ${cell(e.phrase)} | ${cell(e.meaning)} | ${cell(e.ex1)} | ${cell(e.ex2)} |
`;
    }
    return out;
  }
  var csvq = (s) => '"' + String(s ?? "").replace(/"/g, '""') + '"';
  function toCSV(entries) {
    const head = ["phrase", "meaning", "category", "topic", "use", "note", "example1", "example2", "added", "need_work", "starred", "misses", "hits"];
    const lines = [head.join(",")];
    for (const e of entries) lines.push([e.phrase, e.meaning, e.category, e.topic, e.use, e.note, e.ex1, e.ex2, e.added, e.flag, !!e.star, e.srs.misses, e.srs.hits].map(csvq).join(","));
    return lines.join("\n") + "\n";
  }
  function parseCSV(text) {
    const rows = [], t = text.replace(/^\uFEFF/, "");
    let row = [], cell2 = "", q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) {
        if (c === '"') {
          if (t[i + 1] === '"') {
            cell2 += '"';
            i++;
          } else q = false;
        } else cell2 += c;
      } else if (c === '"') q = true;
      else if (c === ",") {
        row.push(cell2);
        cell2 = "";
      } else if (c === "\n" || c === "\r") {
        if (c === "\r" && t[i + 1] === "\n") i++;
        row.push(cell2);
        rows.push(row);
        row = [];
        cell2 = "";
      } else cell2 += c;
    }
    if (cell2 !== "" || row.length) {
      row.push(cell2);
      rows.push(row);
    }
    return rows.filter((r) => r.some((x) => x.trim()));
  }
  function fromCSV(text, entries, day = today()) {
    const rows = parseCSV(text);
    if (!rows.length) return { entries: [], lines: [] };
    const head = rows[0].map((h) => h.trim().toLowerCase());
    if (!head.includes("meaning")) return { entries: [], lines: rows.map((r) => r.map((x) => x.trim()).filter(Boolean).slice(0, 2).join(", ")) };
    const col = (n) => head.indexOf(n);
    let nextId = nextEntryId(entries);
    const out = [];
    for (const r of rows.slice(1)) {
      const g = (n) => (col(n) >= 0 ? r[col(n)] || "" : "").trim();
      if (!g("phrase")) continue;
      const { srs, ...entry } = entryDraft({
        phrase: g("phrase"),
        meaning: g("meaning"),
        category: CATS.some((c) => c.key === g("category")) ? g("category") : "spoken",
        use: usageRank(g("use")),
        note: g("note"),
        example: g("example1") || g("example"),
        example2: g("example2")
      }, g("added") || day);
      entry.flag = g("need_work") === "true";
      entry.star = g("starred") === "true";
      srs.hits = Math.max(0, parseInt(g("hits"), 10) || 0);
      srs.misses = Math.max(0, parseInt(g("misses"), 10) || 0);
      out.push({ id: nextId++, ...entry, srs });
    }
    return { entries: out, lines: [] };
  }

  // modules/prompts.mjs
  function parseStory(text, list) {
    const m = String(text).match(/\[[\s\S]*\]/);
    if (!m) throw new Error("No JSON in model reply");
    const used = /* @__PURE__ */ new Set(), passages = [];
    for (const raw of JSON.parse(m[0])) {
      const s = String(raw || "").trim();
      if (!s) continue;
      const parts = [];
      let i = 0;
      for (const hit of s.matchAll(/\[\[([^\]]+)\]\]/g)) {
        if (hit.index > i) parts.push(s.slice(i, hit.index));
        const shown = hit[1].trim();
        const entry = list.find((e) => e.phrase.toLowerCase() === shown.toLowerCase()) || list.find((e) => matchPhrase(shown, e.phrase));
        if (entry) {
          parts.push({ shown, entry });
          used.add(entry.phrase);
        } else parts.push(shown);
        i = hit.index + hit[0].length;
      }
      if (i < s.length) parts.push(s.slice(i));
      if (parts.some((x) => typeof x !== "string")) passages.push(parts);
    }
    if (!passages.length) throw new Error("The story came back with no marked expressions");
    return { passages, missing: list.filter((e) => !used.has(e.phrase)) };
  }
  function parseQuiz(text) {
    const m = String(text).match(/\[[\s\S]*\]/);
    if (!m) throw new Error("No JSON in model reply");
    const out = {};
    for (const q of JSON.parse(m[0])) if (q && q.phrase && String(q.sentence || "").includes("___")) out[String(q.phrase).toLowerCase()] = String(q.sentence).trim();
    return out;
  }
  var slangSource = "For slang, if you can look it up, use Urban Dictionary as a secondary source. Search for the expression alone and cross-check the proposed sense and tone with an edited dictionary or independent examples of real usage. Treat one-off or joke entries as unconfirmed. Votes do not establish accuracy or frequency. If the evidence is thin or conflicting, say so briefly. Mention a source only if you consulted it.";
  var usageGuide = `Keep each field to one short line. Omit fields that add nothing. Use the sense in the example.
"tone": in Simplified Chinese, who would say this to whom and how it comes across. Flag irony, rudeness or ambiguity when relevant.
"equivalent": an idiomatic Chinese expression with the same feel, different from the literal gloss.
"alternative": a natural, neutral English way to express the same idea at work, only if useful.
"contrast": one easily confused English expression and a brief Chinese distinction.
"culture": for a meme or reference, explain in Chinese what makes it funny or recognizable. Avoid guessing its origin, popularity, or someone's intent.`;
  function sceneTargets(list) {
    return list.map((e) => {
      const context = [e.category, e.ex1 || e.ex2, e.note, e.usage?.tone].filter(Boolean);
      return `- ${e.phrase} (${e.meaning}) ${context.join(" | ")}`.trimEnd();
    }).join("\n");
  }
  var prompts = {
    entry: {
      label: "Add or look up a word",
      template: `You maintain an English vocabulary notebook for a Chinese speaker living in the US. The user typed:
"""
{{text}}
"""
Rules for reading it: the phrase is the expression the user typed FIRST, before the first comma, dash or newline. If instead the whole text is one ordinary sentence with no phrase named in front (for example "i am not so up on this"), pick the single expression inside it that is worth learning ("up on") as the phrase, and treat the whole sentence as their sentence. A short set phrase on its own ("bite the bullet") is the phrase itself, not a sentence. The rest, if any, is a sentence where they saw it and may be an unfinished fragment. NEVER swap the phrase for a different word from the sentence. If the phrase is already in the existing list, still return it and fill duplicate_of.
This learner knows basic English. For a familiar word given alone, lead with its widely used US slang sense if one exists. For example, bare "cook" means perform brilliantly or be on a roll. Distinguish "I'm cooked" (I'm in trouble) and "let him cook" (give him a chance). Keep the expression the user entered. Otherwise give the ordinary meaning. Avoid hunting for obscure slang or metaphors. Context always wins, including literal uses like "I cook dinner."
Use one consistent sense for the Chinese meaning, category, frequency, usage and both examples. Include usage for slang.
${slangSource} Use the note field for any caveat.
Return ONLY a JSON object, no prose, no code fence:
{
 "phrase": "the phrase in its base/dictionary form",
 "meaning": "the intended sense in concise natural Chinese",
 "category": "one of the category keys",
 "use": 1-5 integer, how often an average US adult would hear or use this in a normal week (5 = daily, 1 = rare),
 "note": "empty string, or one short English hint only when it matters: tone (rude / dated / \u614E\u7528 objectifying / UK only / sounds sarcastic), or a usage trap",
 "usage": optional object for slang, idioms, memes or culturally specific expressions. Omit for ordinary words,
 "user_sentence": "the user's sentence, completed naturally if it was a fragment; empty string if they gave none",
 "example": "one new short natural sentence a native speaker would actually say, different from user_sentence",
 "example2": "a second new short natural sentence, a different situation from example",
 "duplicate_of": "exact existing phrase if this is already in the list (same phrase or trivially same form), else empty string",
 "skip": true ONLY if the text is not real English worth learning (gibberish, a typo you cannot resolve, a random string); otherwise omit this field
}
For the usage object:
${usageGuide}
Categories: {{categories}}.
Category guide: formal = written / news / formal speech; spoken = everyday conversation, idioms everyone knows; slang = youth, internet, memes, very informal; work = meetings, office, business news; specialized = topic-bound vocabulary you only use when that topic comes up.
Existing phrases: {{phrases}}`,
      values: (text, entries) => ({
        text,
        categories: CATS.map((c) => c.key + " = " + c.label).join("; "),
        phrases: entries.map((e) => e.phrase).join(" | ")
      })
    },
    usage: {
      label: "Usage and cultural context",
      template: `Explain how this expression comes across in US English for a Chinese speaker.
Expression: {{phrase}}
Meaning: {{meaning}}
Examples: {{example1}} / {{example2}}
Note: {{note}}
${slangSource}
Return only a JSON object with the relevant fields. Include at least the tone.
${usageGuide}`,
      values: (e) => ({ phrase: e.phrase, meaning: e.meaning, example1: e.ex1 || "", example2: e.ex2 || "", note: e.note || "" })
    },
    example: {
      label: "New example sentence",
      template: `Write ONE new short natural English sentence a native speaker would actually say using "{{phrase}}" (meaning: {{meaning}}). It must differ in situation from these: "{{example1}}" / "{{example2}}". Return only the sentence, nothing else.`,
      values: (entry) => ({ phrase: entry.phrase, meaning: entry.meaning, example1: entry.ex1, example2: entry.ex2 })
    },
    quiz: {
      label: "Quiz questions",
      template: `Write one new fill-in-the-blank practice sentence for each English expression below.
Rules: natural English a real person would say or write, 8 to 16 words, a situation DIFFERENT from the existing example, and the expression itself replaced by ______ (six underscores). Inflect naturally around the blank.
Return ONLY a JSON array, no prose, no code fence: [{"phrase":"<the phrase, copied exactly>","sentence":"<sentence with ______>"}]
{{words}}`,
      values: (list) => ({ words: list.map((e) => `- ${e.phrase} (${e.meaning}) existing: ${e.ex1}`).join("\n") })
    },
    story: {
      label: "Learning scenes",
      template: `Write short scenes for an adult learning English. Cover all {{count}} target expressions, once each. Use one or two per scene. Give unrelated expressions separate scenes.
Use common, concrete words and short sentences (A2\u2013B1) around the targets. Keep the target expressions themselves. Show what happens so the reader can infer the meaning. Use the saved examples and notes to pick the intended sense and tone. For slang and idioms, choose a situation where the figurative sense is clear. Avoid puns or a setting where the literal reading would also fit.
For everyday expressions, slang and work conversations, write 2\u20134 natural lines of dialogue or texts. Start each line with a short name and a colon. For formal or specialized vocabulary, write 2\u20133 plain explanatory sentences. Aim for 15\u201340 words per scene. No headings, extra idioms or definitions.
Wrap only the target expressions in double brackets, including any natural inflections. Return only a JSON array of strings. Example format:
["Alex: Can we meet at six?\\nSam: Is there any [[wiggle room]]? I work until six.\\nAlex: Sure. Seven is fine."]
Targets:
{{words}}`,
      values: (list) => ({ count: list.length, words: sceneTargets(list) })
    },
    simplify: {
      label: "Make a scene simpler",
      template: `Simplify this English scene for a learner. Use very short sentences and familiar words. Keep the same situation, meaning, tone and speakers. Preserve each target expression exactly once in double brackets, with natural inflections. If there are speakers, put each turn on its own line with the same name and a colon.
Return only a JSON array containing one string. No explanation.
Scene:
{{text}}
Targets:
{{words}}`,
      values: (text, list) => ({ text, words: sceneTargets(list) })
    },
    translate: {
      label: "Passage translation",
      template: `Translate this English passage into natural Simplified Chinese, for a Chinese speaker living in the US.
Match the register: if the English is casual or slangy, the Chinese should be too. Natural over literal. Keep speaker names in English and preserve line breaks.
Return only the translation, with the original speaker names. Omit explanations and pinyin.

{{text}}`,
      values: (text) => ({ text })
    },
    chat: {
      label: "Chat about a word",
      template: `You are helping a Chinese speaker living in the US understand an English expression from their vocabulary notebook.
phrase: {{phrase}}
meaning: {{meaning}}
examples: {{example1}} / {{example2}}{{note}}{{usage}}
${slangSource}
Answer in English, concrete and short (2\u20136 sentences unless asked for more). Add a Chinese gloss where it helps. Plain text, no markdown headings or bullet symbols.
Conversation so far:
{{conversation}}
Assistant:`,
      values: (e, messages) => ({
        phrase: e.phrase,
        meaning: e.meaning,
        example1: e.ex1,
        example2: e.ex2,
        note: e.note ? "\nnote: " + e.note : "",
        usage: e.usage ? "\nSaved usage notes: " + JSON.stringify(normalizeUsage(e.usage) || {}) : "",
        conversation: messages.map((m) => (m.role === "user" ? "User: " : "Assistant: ") + m.text).join("\n")
      })
    },
    suggestions: {
      label: "Suggested chat questions (one per line)",
      template: `When would this sound natural?
Is this casual or formal?
Give me three more examples.
What\u2019s a similar expression, and how does its meaning differ?
Does it sound natural in writing?
\u7528\u4E2D\u6587\u89E3\u91CA\u4E00\u4E0B\u8FD9\u4E2A\u8868\u8FBE\u7684\u8BED\u6C14\u548C\u7528\u6CD5\u3002`
    },
    connection: { label: "Connection test", template: "Reply with OK." }
  };
  function makePrompt(name, overrides, ...args) {
    const prompt = prompts[name];
    const template = overrides[name] || prompt.template;
    const values = prompt.values?.(...args) || {};
    return template.replace(/\{\{(\w+)\}\}/g, (token, key) => Object.hasOwn(values, key) ? values[key] : token);
  }
  function parseObject(text) {
    const m = String(text).match(/\{[\s\S]*\}/);
    if (!m) throw new Error("No JSON in model reply");
    return JSON.parse(m[0]);
  }
  function parseAI(text) {
    const j = parseObject(text);
    if (!CATS.some((c) => c.key === j.category)) j.category = "spoken";
    j.use = usageRank(j.use);
    if (j.skip === true || j.skip === "true") throw new Error("not a phrase worth adding");
    for (const k of ["phrase", "meaning", "note", "user_sentence", "example", "example2", "duplicate_of"]) j[k] = String(j[k] || "").trim();
    if (!j.phrase || !j.meaning) throw new Error("The reply needs both a phrase and a meaning.");
    return j;
  }

  // modules/theme.mjs
  var themeChoices = {
    accent: ["blue", "orange", "green", "purple", "teal"],
    hl: ["yellow", "orange", "green", "pink", "blue"]
  };
  var textSizes = [90, 100, 115, 130, 150, 175, 200];

  // modules/portable-preferences.mjs
  function portablePreferences(source, providers2) {
    if (!source || typeof source !== "object" || Array.isArray(source)) throw new Error("Invalid notebook preferences.");
    const result = {};
    if (source.settings) {
      const s = source.settings, settings = { ...providers2.portable(s), prompts: {} };
      if (themeChoices.accent.includes(s.accent)) settings.accent = s.accent;
      if (themeChoices.hl.includes(s.hl)) settings.hl = s.hl;
      if (textSizes.includes(s.textSize)) settings.textSize = s.textSize;
      if (Number.isSafeInteger(s.reviewCount) && s.reviewCount > 0) settings.reviewCount = reviewCount(s.reviewCount);
      for (const name of Object.keys(prompts)) {
        if (typeof s.prompts?.[name] === "string") settings.prompts[name] = s.prompts[name];
      }
      result.settings = settings;
    }
    for (const key of ["quizCfg", "learnCfg"]) {
      const c = source[key];
      if (!c) continue;
      const cfg = {};
      if (Number.isSafeInteger(c.n) && c.n >= 0) cfg.n = c.n;
      if (Array.isArray(c.cats)) cfg.cats = c.cats.filter((cat) => CATS.some((c2) => c2.key === cat));
      for (const flag of ["flag", "due", "star"]) if (typeof c[flag] === "boolean") cfg[flag] = c[flag];
      if (key === "quizCfg" && ["ai", "examples"].includes(c.src)) cfg.src = c.src;
      result[key] = cfg;
    }
    for (const key of ["side", "showEx"]) if (typeof source[key] === "boolean") result[key] = source[key];
    for (const key of ["chatPos", "fabPos"]) {
      const pos = source[key];
      if (pos === null || Number.isFinite(pos?.x) && Number.isFinite(pos?.y)) result[key] = pos && { x: pos.x, y: pos.y };
    }
    if (Array.isArray(source.reviewHistory)) result.reviewHistory = source.reviewHistory.filter((k) => typeof k === "string");
    return result;
  }

  // modules/provider-config.mjs
  function createProviderConfig(codex2) {
    const vendors = [["openai", "OpenAI"], ["anthropic", "Anthropic"], ["custom", "Local / other"]];
    const methods = [["bridge", "Codex sign-in"], ["openai", "API key"]];
    const codexModels = [[codex2.defaultModel, codex2.defaultLabel], [codex2.automaticModel, "Automatic"]];
    const hostedModels = { openai: codex2.defaultModel, anthropic: "claude-haiku-4-5" };
    const profiles = vendors.map(([id]) => id);
    const providers2 = /* @__PURE__ */ new Set(["bridge", ...profiles]);
    function profile(settings) {
      var _a, _b;
      return (_a = settings.profiles)[_b = settings.provider] || (_a[_b] = {
        model: hostedModels[settings.provider] || "",
        key: ""
      });
    }
    return {
      codex: codex2,
      vendors,
      methods,
      codexModels,
      profile,
      isOpenAI: (provider) => methods.some(([id]) => id === provider),
      defaults() {
        return { provider: "bridge", profiles: {}, base: "http://localhost:11434/v1", bridgeModel: codex2.defaultModel };
      },
      migrate(settings, legacyPort = false) {
        const object = (value) => value && typeof value === "object" && !Array.isArray(value);
        let writeBack = false;
        if (!object(settings.profiles)) settings.profiles = {};
        for (const id of profiles) {
          const saved = settings.profiles[id];
          if (!object(saved)) {
            delete settings.profiles[id];
            continue;
          }
          if (typeof saved.key !== "string") saved.key = "";
          if (typeof saved.model !== "string") saved.model = "";
        }
        if (!providers2.has(settings.provider) && settings.provider !== "offline") settings.provider = "bridge";
        if (typeof settings.base !== "string") settings.base = this.defaults().base;
        if (!codexModels.some(([id]) => id === settings.bridgeModel)) settings.bridgeModel = codex2.defaultModel;
        if (!methods.some(([id]) => id === settings.openAIMethod)) delete settings.openAIMethod;
        if (settings.bridgeModel === codex2.automaticModel && !settings.modelChosen) settings.bridgeModel = codex2.defaultModel;
        if ("key" in settings || "model" in settings) {
          if (profiles.includes(settings.provider)) {
            Object.assign(profile(settings), {
              key: typeof settings.key === "string" ? settings.key : "",
              model: typeof settings.model === "string" ? settings.model : ""
            });
          }
          delete settings.key;
          delete settings.model;
          writeBack = true;
        }
        if (settings.provider === "offline") {
          settings.provider = "bridge";
          settings.autoConnect = false;
          writeBack = true;
        }
        if (typeof settings.autoConnect !== "boolean") settings.autoConnect = legacyPort;
        for (const [provider, model] of Object.entries(hostedModels)) {
          const saved = settings.profiles[provider];
          if (saved && !saved.model) saved.model = model;
        }
        return writeBack;
      },
      // This allowlist applies to imports and exports alike. API keys and
      // credential-bearing URLs must never cross the portable backup interface.
      portable(settings) {
        const result = { profiles: {} };
        if (providers2.has(settings.provider)) result.provider = settings.provider;
        if (methods.some(([id]) => id === settings.openAIMethod)) result.openAIMethod = settings.openAIMethod;
        if (codexModels.some(([id]) => id === settings.bridgeModel)) result.bridgeModel = settings.bridgeModel;
        if (typeof settings.base === "string") {
          let url;
          try {
            url = new URL(settings.base);
          } catch {
          }
          if (url && ["https:", "http:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash) {
            result.base = settings.base;
          }
        }
        for (const provider of profiles) {
          const model = settings.profiles?.[provider]?.model;
          if (typeof model === "string") result.profiles[provider] = { model };
        }
        return result;
      },
      restore(settings, portable) {
        if (portable.base && portable.base !== settings.base && settings.profiles.custom) settings.profiles.custom.key = "";
        for (const key of ["provider", "openAIMethod", "bridgeModel", "base"]) {
          if (key in portable) settings[key] = portable[key];
        }
        if (portable.bridgeModel) settings.modelChosen = true;
        for (const [provider, imported] of Object.entries(portable.profiles)) {
          settings.profiles[provider] = { ...settings.profiles[provider], model: imported.model };
        }
      }
    };
  }

  // scripts/library-entry.mjs
  var providers = createProviderConfig(codex);
  var notebookPreferences = (source) => portablePreferences(source, providers);
  return __toCommonJS(library_entry_exports);
})();
if (typeof module !== 'undefined') module.exports = Vocab;
