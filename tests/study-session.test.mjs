import test from 'node:test';
import assert from 'node:assert/strict';
import { QuizSession, LearnSession } from '../modules/study-session.mjs';
import { newEntry, starters } from '../modules/notebook.mjs';

const words = () => starters.map((word, i) => ({ ...newEntry(word, []), id: i + 1 }));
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
  const session = new QuizSession(all, all, 'All', { finicky: 'A ______ cat.' });
  assert.equal(session.q.prompt, 'A ______ cat.');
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
