// node test.cjs  — the one check that fails if the logic breaks.
const assert = require('assert');
const V = require('./lib.js');
const E = Array.from({ length: 18 }, (_, i) => ({
  ...V.newEntry({ phrase: i ? 'phrase ' + i : 'hash out', meaning: 'meaning ' + i,
    category: i % 2 ? 'slang' : 'work', use: 1 + i % 5, note: '', example: "Let's hash out the details.", example2: '' }, []),
  id: i + 1,
}));

// markdown export has every phrase, csv has header + one line per entry
const md = V.toMarkdown(E);
for (const e of E) assert(md.includes('| ' + e.phrase.replace(/\|/g, '\\|') + ' |'), 'md missing ' + e.phrase);
assert.strictEqual(V.toCSV(E).trim().split('\n').length, E.length + 1);

// scheduling: miss -> 1 day, hit doubles, 2 misses on common word sets the flag
const e = { use: 4, flag: false, srs: { interval: 0, due: null, misses: 0, hits: 0 } };
V.grade(e, true, '2026-09-14'); assert.strictEqual(e.srs.interval, 1); assert.strictEqual(e.srs.due, '2026-09-15');
V.grade(e, true, '2026-09-15'); assert.strictEqual(e.srs.interval, 2);
V.grade(e, false, '2026-09-17'); assert.strictEqual(e.srs.interval, 1); assert.strictEqual(e.flag, false);
V.grade(e, false, '2026-09-18'); assert.strictEqual(e.flag, true);
assert(V.isDue(e, '2026-09-19') && !V.isDue(e, '2026-09-18'));

// session picks due first, skips use=1 in 'all' scope, respects n
const s = V.pickSession(E, { n: 10 });
assert.strictEqual(s.length, 10); assert(s.every(x => x.use > 1));
const two = V.pickSession(E, { n: 8, cats: ['slang', 'work'] });
assert.strictEqual(two.length, 8); assert(two.every(x => ['slang', 'work'].includes(x.category)));
assert.strictEqual(V.poolSize(E, { cats: ['slang'] }), E.filter(x => x.category === 'slang').length);
// the starred list is its own scope
const plain = E.map(e => ({ ...e, star: false, flag: false }));
const star = { ...E[0], id: 9991, star: true, phrase: 'zz test', srs: { interval: 0, due: null, misses: 0, hits: 0 } };
assert.deepStrictEqual(V.pickSession([...plain, star], { n: 5, star: true }).map(x => x.id), [9991]);
assert.strictEqual(V.poolSize([...plain, star], { star: true }), 1);
assert.strictEqual(V.pickSession(E, { n: 5, flag: true }).length, Math.min(5, E.filter(x => x.flag).length));

// questions: 4 distinct choices, exactly one correct, blank replaces the phrase
for (const t of ['meaning', 'phrase', 'blank']) {
  const q = V.makeQuestion(E[0], E, t);
  assert.strictEqual(q.choices.length, 4);
  assert.strictEqual(q.choices.filter(c => c.ok).length, 1);
  assert.strictEqual(new Set(q.choices.map(c => c.text)).size, 4);
}
// the phrase is found however it was inflected
const span = (s, p) => { const m = V.matchPhrase(s, p); return m ? s.slice(m[0], m[1]) : null; };
assert.strictEqual(span('The process weeds out unqualified candidates.', 'weed out'), 'weeds out');
assert.strictEqual(span('He threw up after the ride.', 'throw up'), 'threw up');
assert.strictEqual(span('We finally bit the bullet and bought a new car.', 'bite the bullet'), 'bit the bullet');
assert.strictEqual(span('He swept her off her feet with a sweet message.', 'swept off your feet'), 'swept her off her feet');
assert.strictEqual(span('She pulled it off somehow.', 'pull off'), 'pulled it off');
assert.strictEqual(span('They pulled the plug on the project.', 'pull the plug'), 'pulled the plug');
assert.strictEqual(span('She is mulling over the offer.', 'mull over'), 'mulling over');
assert.strictEqual(span('He is out of the office today.', 'out of pocket'), null);
const hash = E.find(x => x.phrase === 'hash out');
assert(V.blankOut(hash).includes('______'));
// AI-written blanks override the stored example
const qa = V.makeQuestion(hash, E, null, 'We should ______ before Friday.');
assert.strictEqual(qa.type, 'blank'); assert.strictEqual(qa.prompt, 'We should ______ before Friday.');
assert.deepStrictEqual(V.parseQuiz('junk [{"phrase":"Hash Out","sentence":"Let us ______ now."},{"phrase":"x","sentence":"no blank"}] junk'), { 'hash out': 'Let us ______ now.' });

// AI reply parsing tolerates fences and clamps use
assert.throws(() => V.parseAI('{}'), /phrase and a meaning/);
assert.throws(() => V.parseAI('{"skip":true,"phrase":"zzq"}'), /not a phrase/);
const j = V.parseAI('```json\n{"phrase":"simmer down","meaning":"冷静","category":"nope","use":"9"}\n```');
assert.strictEqual(j.category, 'spoken'); assert.strictEqual(j.use, 5);
const n = V.newEntry({ ...j, user_sentence: 'Simmer down.', example: 'Just simmer down.', example2: 'x' }, E, '2026-09-14');
assert.strictEqual(n.ex1, 'Simmer down.'); assert.strictEqual(n.ex2, 'Just simmer down.');
const n2 = V.newEntry({ ...j, user_sentence: '', example: 'a', example2: 'b' }, E); assert.strictEqual(n2.ex1 + n2.ex2, 'ab'); assert.strictEqual(n.id, Math.max(...E.map(x => x.id)) + 1);
assert(V.findDup('HASH OUT', E));
// merging a duplicate: a new sentence replaces the second example, nothing else changes
const dup = { phrase: 'hash out', ex1: "Let's hash out the details.", ex2: 'We hashed it out and agreed.' };
assert.strictEqual(V.mergeSentence(dup, { user_sentence: '' }), false);
assert.strictEqual(V.mergeSentence(dup, { user_sentence: "Let's hash out the details." }), false);
assert.strictEqual(V.mergeSentence(dup, { user_sentence: 'We hashed out a plan on Friday.' }), true);
assert.strictEqual(dup.ex1, "Let's hash out the details.");
assert.strictEqual(dup.ex2, 'We hashed out a plan on Friday.');
// csv round trip and plain-list csv
const back = V.fromCSV(V.toCSV(E), []).entries;
assert.strictEqual(back.length, E.length); assert.strictEqual(back[0].phrase, E[0].phrase); assert.strictEqual(back[0].ex2, E[0].ex2);
assert.deepStrictEqual(V.parseCSV('a,"b, c",d\n"x""y",,z\n'), [['a', 'b, c', 'd'], ['x"y', '', 'z']]);
assert.deepStrictEqual(V.fromCSV('hit it off, we really hit it off\nmull over\n', E).lines, ['hit it off, we really hit it off', 'mull over']);
// the story splits into readable parts, maps inflected brackets back to their entry, and reports what the model skipped
const SL = [{ phrase: 'eke out', meaning: 'a' }, { phrase: 'weed out', meaning: 'b' }, { phrase: 'deference', meaning: 'c' }];
const st = V.parseStory('```json\n["They [[eked out]] a win once the panel had [[weeded out]] the rest."]\n```', SL);
assert.strictEqual(st.passages.length, 1);
assert.deepStrictEqual(st.passages[0].filter(x => typeof x === 'object').map(x => x.entry.phrase), ['eke out', 'weed out']);
assert.strictEqual(st.passages[0].filter(x => typeof x === 'string').join('').trim(), 'They  a win once the panel had  the rest.');
assert.deepStrictEqual(st.missing.map(e => e.phrase), ['deference']);
assert.strictEqual(V.parseStory('["one [[eke out]]","two [[deference]]"]', SL).passages.length, 2);
assert.throws(() => V.parseStory('["nothing marked here"]', SL), /no marked expressions/);
assert.throws(() => V.parseStory('not json', SL), /No JSON/);
assert(V.makePrompt('story', {}, SL).includes('eke out (a)'));
assert(V.makePrompt('translate', {}, 'They eked out a win.').includes('They eked out a win.'));

// Review ignores study priority, deals the full notebook and reconciles edits.
const library = [...E, { ...E[0], id: 100, phrase: 'HASH OUT' }];
const draws = [];
let history = [];
for (let i = 0; i < 12; i++) {
  const batch = V.drawReview(library, history);
  assert.strictEqual(new Set(batch.ids).size, 5);
  draws.push(...batch.ids);
  history = JSON.parse(JSON.stringify(batch.history)); // persisted across reloads
}
for (let i = 0; i + E.length <= draws.length; i += E.length)
  assert.strictEqual(new Set(draws.slice(i, i + E.length)).size, E.length);
assert.deepStrictEqual(V.drawReview([], history).ids, []);
assert.strictEqual(V.drawReview(library.slice(0, 3), history).ids.length, 3);
const kept = V.drawReview(E.slice(1), history, [2, 3, 1]);
assert(kept.ids.includes(2) && kept.ids.includes(3) && !kept.ids.includes(1));
assert.deepStrictEqual(V.drawReview([E[0]], [E[0].phrase]).ids, [1]);
assert.deepStrictEqual(V.readNotebook({ entries: [{ id: 1, phrase: 'hello' }] })[0].srs, { hits: 0, misses: 0, due: null, interval: 0 });
for (const bad of [null, { entries: [null] }, { entries: [E[0], E[0]] }, { entries: [{ ...E[0], use: -1 }] }])
  assert.throws(() => V.readNotebook(bad));
const originalRandom = Math.random;
try {
  Math.random = () => 0.999;
  assert.deepStrictEqual(V.drawReview(library).ids, [100, 2, 3, 4, 5]);
  Math.random = () => 0;
  assert.deepStrictEqual(V.drawReview(library).ids, [2, 3, 4, 5, 6]);
} finally { Math.random = originalRandom; }

// Changing the card count keeps the shuffled cycle and caps it at five distinct phrases.
for (const count of [1, 3, 8, 1000]) {
  const batch = V.drawReview(E, [], [], count);
  assert.strictEqual(batch.ids.length, Math.min(count, 5, E.length));
  assert.strictEqual(new Set(batch.ids).size, batch.ids.length);
  assert.strictEqual(V.drawReview(E, batch.history, batch.ids, 1).ids.length, 1);
}
assert.strictEqual(V.drawReview(E, [], E.map(e => e.id), 25).ids.length, 5);
assert.strictEqual(V.reviewCount(0), 1);
assert.strictEqual(V.reviewCount(999), 5);
const one = V.drawReview(E, [], [], 1);
assert.notDeepStrictEqual(V.drawReview(E, one.history, [], 1).ids, one.ids);
const promptArgs = {
  entry: ['test phrase', E], usage: [hash], example: [hash], quiz: [E], story: [E],
  simplify: ['They had to hash it out.', [hash]], translate: ['some text'],
  chat: [hash, [{ role: 'user', text: 'Why?' }]], suggestions: [], connection: [],
};
for (const [name, args] of Object.entries(promptArgs)) {
  assert(!V.makePrompt(name, {}, ...args).includes('{{'));
  assert.strictEqual(V.makePrompt(name, { [name]: 'My instructions' }, ...args), 'My instructions');
}
assert.strictEqual(V.makePrompt('translate', { translate: 'Use {{text}}.' }, 'literal {{text}}'), 'Use literal {{text}}.');
// Portable preferences preserve study settings and prompts without exporting provider credentials.
const prefs = V.notebookPreferences({
  settings: { provider: 'custom', accent: 'purple', reviewCount: 8, key: 'private', base: 'https://user:pass@example.com/v1',
    profiles: { custom: { model: 'local-model', key: 'private' } }, prompts: { chat: 'My instructions' } },
  quizCfg: { n: 20, cats: ['work'], src: 'ai', star: true },
  side: false, reviewHistory: ['one', 'two'], fabPos: { x: 10, y: 20 },
});
assert.deepStrictEqual(prefs.settings, { provider: 'custom', accent: 'purple', reviewCount: 5,
  prompts: { chat: 'My instructions' }, profiles: { custom: { model: 'local-model' } } });
assert.deepStrictEqual(prefs.quizCfg, { n: 20, cats: ['work'], star: true, src: 'ai' });
assert.strictEqual(prefs.side, false);
assert.deepStrictEqual(prefs.reviewHistory, ['one','two']);
assert.deepStrictEqual(V.notebookPreferences(prefs), prefs);

console.log('Vocabulary checks passed');
