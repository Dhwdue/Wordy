import test from 'node:test';
import assert from 'node:assert/strict';
import { QuizSession, LearnSession, learningScenes, SCENE_BATCH_SIZE } from '../modules/study-session.mjs';
import { newEntry, starters } from '../modules/notebook.mjs';

const words = () => starters.slice(0, 2).map((word, i) => ({ ...newEntry(word, []), id: i + 1 }));
test('a missed word needs two successive correct answers; the notebook records one miss', () => {
  const all = words(), [word] = all, day = '2026-11-30';
  const session = new QuizSession([word], all, 'Starred');
  assert.equal(session.answer(8), false);
  const initial = session.q;
  session.advance();
  assert.equal(session.q, initial);
  for (const hit of [false, true, false, true, true]) {
    const index = session.q.choices.findIndex(c => c.ok === hit);
    assert.equal(session.answer(index, day), true);
    assert.equal(session.answer(index, day), false);
    session.advance();
  }
  assert.equal(session.finished, true);
  assert.equal(session.done, 1);
  assert.equal(session.best, 2);
  assert.equal(session.mark[word.id], 'x');
  assert.deepEqual(word.srs, { interval: 1, due: '2026-12-01', misses: 1, hits: 0 });
});
test('a fresh correct answer gets credit at once and AI blanks stay tied to their words', () => {
  const all = words();
  const session = new QuizSession(all, all, 'All', { 'conk out': 'My laptop might ______.' });
  assert.equal(session.q.prompt, 'My laptop might ______.');
  session.answer(session.q.choices.findIndex(c => c.ok));
  assert.equal(all[0].srs.hits, 1);
  session.advance();
  assert.equal(session.q.entry, all[1]);
  assert.equal(session.done, 1);
});
test('translations belong to their passage; cards keep per-card reveal state', async () => {
  const lesson = new LearnSession(words(), [['first'], ['second']]);
  let finish;
  const first = lesson.toggleTranslation(text => { assert.equal(text, 'first'); return new Promise(r => { finish = r; }); });
  const result = lesson.translation;
  lesson.nextPassage();
  await lesson.toggleTranslation(async () => '二');
  finish('一');
  await first;
  assert.equal(result.text, '一');
  assert.equal(lesson.translation.text, '二');
  await lesson.toggleTranslation(() => assert.fail());
  assert.equal(lesson.translation.visible, false);
  lesson.nextPassage();
  lesson.reveal(); lesson.stepCard(1); lesson.stepCard(-1);
  assert.equal(lesson.shown[0], true);
  lesson.stepCard(1); lesson.stepCard(1);
  assert.equal(lesson.phase, 'done');
});

test('a phrase can share a name with an Object property without providing an AI blank', () => {
  const all = words();
  all[0].phrase = 'constructor';
  for (const blanks of [undefined, {}, { unrelated: 'An ______ example.' }]) {
    const quiz = new QuizSession(all, all, 'All', blanks);
    assert.equal(typeof quiz.q.prompt, 'string');
  }
});

test('short scenes fall back to saved examples for omitted or crowded words', () => {
  const all = [...words(), { id: 3, phrase: 'talk it over' }];
  const crowded = '["Before we [[hash out]] a deal, let’s [[talk it over]] in case the laptop starts to [[conk out]]."]';
  const standard = learningScenes(crowded, all);
  assert.deepEqual(standard.map(parts => parts[1].entry), all.slice(0, 2));
  const custom = learningScenes(crowded, all, true);
  assert.equal(custom.length, 1);
  const lesson = new LearnSession(all, learningScenes('["Let’s [[hash out]] a plan."]', all));
  assert.equal(lesson.text, 'Let’s hash out a plan.');
  lesson.nextPassage();
  assert.equal(lesson.text, all[0].ex1);
  lesson.nextPassage();
  assert.equal(lesson.phase, 'cards');
  assert.deepEqual(lesson.words, all);
});

test('a late simplified scene cannot replace a later scene, or drop a target on retry', async () => {
  const all = words();
  const lesson = new LearnSession(all, learningScenes('["Did it [[conk out]]?","Can we [[hash out]] a deal?"]', all));
  let finish;
  const first = lesson.toggleSimpler((text, targets) => {
    assert.equal(text, 'Did it conk out?');
    assert.deepEqual(targets, [all[0]]);
    return new Promise(resolve => { finish = resolve; });
  });
  lesson.nextPassage();
  await lesson.toggleSimpler(async () => '["A simpler sentence."]');
  assert(lesson.rewrite.error);
  assert.equal(lesson.text, 'Can we hash out a deal?');
  await lesson.toggleSimpler(async () => '["We can [[hash out]] a deal."]');
  finish('["[[Finicky]]."]');
  await first;
  assert.equal(lesson.text, 'We can hash out a deal.');
  await lesson.toggleSimpler(() => assert.fail('cached version should toggle without a request'));
  assert.equal(lesson.text, 'Can we hash out a deal?');
});

test('large lessons request the next batch only at its boundary, and skip retains the whole deck', async () => {
  const all = Array.from({ length: 2 * SCENE_BATCH_SIZE + 3 }, (_, i) => ({ id: i, phrase: 'word ' + i }));
  const lesson = new LearnSession(all, [['First.'], ['Last.']]);
  await lesson.nextPassage(() => assert.fail('there is another scene in this batch'));
  await lesson.nextPassage(async () => { throw new Error('Try again'); });
  assert.equal(lesson.loadError, 'Try again');
  assert.equal(lesson.text, 'Last.');
  await lesson.nextPassage(async batch => {
    assert.deepEqual(batch, all.slice(SCENE_BATCH_SIZE, 2 * SCENE_BATCH_SIZE));
    return [['Second batch.']];
  });
  assert.equal(lesson.text, 'Second batch.');
  let finish;
  const pending = lesson.nextPassage(batch => {
    assert.deepEqual(batch, all.slice(-3));
    return new Promise(resolve => { finish = resolve; });
  });
  await lesson.nextPassage(() => assert.fail('the next batch is already being written'));
  lesson.skipToCards();
  finish([['Never shown.']]);
  await pending;
  assert.equal(lesson.phase, 'cards');
  assert.deepEqual(lesson.words, all);
  assert.equal(lesson.passages.length, 3);
});
