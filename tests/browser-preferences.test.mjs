import test from 'node:test';
import assert from 'node:assert/strict';
import Vocab from '../lib.js';
import { createProviderConfig } from '../modules/provider-config.mjs';
import { createBrowserPreferences } from '../modules/browser-preferences.mjs';

function fixture(saved = {}) {
  const cells = new Map(Object.entries(saved));
  const storage = {
    getItem: key => cells.get(key) ?? null,
    setItem: (key, value) => cells.set(key, value),
    removeItem: key => cells.delete(key),
  };
  const providers = createProviderConfig({ defaultModel: 'gpt-6.1-terra', automaticModel: 'default', defaultLabel: '6.1 Terra Med' });
  const store = createBrowserPreferences(storage, { providers, reviewCount: Vocab.reviewCount, portablePreferences: Vocab.notebookPreferences });
  const read = () => store.read({ wide: false, legacyPort: true });
  return { cells, storage, store, read };
}

test('keeps released keys, values and migration behavior', () => {
  const f = fixture({
    'vocab.settings': JSON.stringify({ provider: 'openai', model: 'existing', key: 'stored locally', reviewCount: 30, openAIMethod: 'openai' }),
    'vocab.quiz': JSON.stringify({ n: 20, cats: ['work'], star: true, src: 'ai' }),
    'vocab.learn': JSON.stringify({ n: 5, cats: ['slang'] }),
    'vocab.side': '1', 'vocab.showEx': '0', 'vocab.chatPos': '{"x":42,"y":7}',
    'vocab.review': '["hinge"]',
  });
  const state = f.read();
  assert.equal(state.side, true); assert.equal(state.showEx, false);
  assert.deepEqual(state.chatPos, { x: 42, y: 7 });
  assert.deepEqual(state.reviewHistory, ['hinge']);
  assert.deepEqual(state.settings.profiles.openai, { key: 'stored locally', model: 'existing' });
  assert.equal(state.settings.reviewCount, 5);
  assert.equal(state.settings.autoConnect, true);
  assert.equal(state.quizCfg.src, 'ai'); assert.deepEqual(state.learnCfg.cats, ['slang']);
  assert(!Object.hasOwn(JSON.parse(f.cells.get('vocab.settings')), 'key'));
  f.store.persist('side', false);
  f.store.persist('learnCfg', { ...state.learnCfg, n: 20 });
  assert.equal(f.cells.get('vocab.side'), '0');
  assert.equal(JSON.parse(f.cells.get('vocab.learn')).n, 20);
  assert.equal(f.read().side, false);
});

test('one launch policy handles missing notebooks, empty backups, deferred setup and returning users', () => {
  const f = fixture();
  assert.equal(f.read().learnCfg.n, 5);
  assert.equal(f.read().quizCfg.n, 10);
  f.store.persist('learnCfg', { n: 10 });
  assert.equal(f.read().learnCfg.n, 10);
  assert.equal(f.store.firstView({ entries: [] }), 'welcome');
  assert.equal(f.store.firstView({ entries: [{}] }), 'ledger');
  f.store.markStarted(true);
  assert.equal(f.store.firstView({ entries: [] }), 'connect');
  f.store.finishSetup();
  assert.equal(f.store.firstView({ entries: [] }), 'ledger');
  assert.equal(f.store.firstView({ newNotebook: true, entries: [] }), 'welcome');
});

test('portable restore preserves model/profile identity, excludes API keys, and clears stale custom credentials', () => {
  const f = fixture();
  const state = f.read();
  const originalSettings = state.settings, originalQuiz = state.quizCfg;
  Object.assign(state.settings, {
    base: 'http://localhost:1000', profiles: { custom: { model: 'custom', key: 'private-custom' }, openai: { model: 'old', key: 'private-key' } },
  });
  f.store.persist('settings', state.settings);
  const prefs = Vocab.notebookPreferences({
    settings: { provider: 'custom', base: 'http://localhost:2000', profiles: { custom: { key: 'injected', model: 'other' }, openai: { model: 'new' } }, prompts: { chat: 'my prompt' }, reviewCount: 8, hl: 'green' },
    side: true, showEx: false, fabPos: { x: 10, y: 20 },
    quizCfg: { n: 5, due: true }, reviewHistory: ['previous'],
  });
  f.store.restore(state, prefs);
  assert.strictEqual(state.settings, originalSettings); assert.strictEqual(state.quizCfg, originalQuiz);
  assert.equal(state.settings.profiles.custom.key, ''); assert.equal(state.settings.profiles.openai.key, 'private-key');
  assert.equal(state.settings.profiles.openai.model, 'new'); assert.equal(state.settings.reviewCount, 5);
  const saved = f.read();
  assert.equal(saved.settings.profiles.custom.model, 'other'); assert.deepEqual(saved.settings.prompts, { chat: 'my prompt' });
  assert.equal(saved.quizCfg.due, true); assert.equal(saved.quizCfg.n, 5);
  assert.equal(saved.side, true); assert.equal(saved.showEx, false); assert.deepEqual(saved.reviewHistory, ['previous']);
  assert.deepEqual(saved.fabPos, { x: 10, y: 20 });
  f.store.restore(state, undefined); // pre-preferences JSON backup
  assert.deepEqual(f.read().reviewHistory, []); assert.equal(f.read().settings.profiles.openai.key, 'private-key');
});

test('the Mac preview imports saved prompts once, then keeps edits made in the app', () => {
  const f = fixture();
  const browser = { settings: {
    provider: 'bridge', autoConnect: true, accent: 'green', reviewCount: 3, textSize: 150,
    prompts: { entry: 'Explain {{text}} in two lines.' },
  }, quizCfg: { n: 5, cats: ['slang'] }, showEx: false };
  f.store.migrateOnce(f.read(), browser);
  const app = f.read();
  assert.deepEqual(app.settings.prompts, browser.settings.prompts);
  assert.equal(app.settings.accent, 'green');
  assert.equal(app.settings.reviewCount, 3);
  assert.equal(app.settings.textSize, 150);
  assert.equal(app.settings.autoConnect, true);
  assert.deepEqual(app.quizCfg.cats, ['slang']);
  assert.equal(app.showEx, false);
  app.settings.prompts.entry = 'A new prompt saved in the app.';
  f.store.persist('settings', app.settings);
  f.store.migrateOnce(f.read(), browser);
  assert.equal(f.read().settings.prompts.entry, app.settings.prompts.entry);
});

test('corrupted settings recover to the same fresh defaults and full storage still permits a review', () => {
  const broken = fixture({ 'vocab.review': '{', 'vocab.settings': '{', 'vocab.quiz': '[' });
  assert.deepEqual(broken.read(), fixture().read());
  const malformed = fixture({ 'vocab.settings': JSON.stringify({ profiles: null, prompts: { chat: 5 }, accent: 'missing' }) });
  const fallback = fixture().read(); fallback.settings.accent = 'blue';
  assert.deepEqual(malformed.read(), fallback);
  broken.storage.setItem = () => { throw new Error('quota'); };
  assert.doesNotThrow(() => broken.store.persist('reviewHistory', ['seen']));
  assert.throws(() => broken.store.persist('settings', {}), /quota/);
});

test('a failed browser write after import retains every setting in memory and saves the remaining groups', () => {
  const f = fixture(), state = f.read(), write = f.storage.setItem;
  f.storage.setItem = (key, value) => {
    if (key === 'vocab.settings') throw new Error('quota exceeded');
    write(key, value);
  };
  const imported = Vocab.notebookPreferences({ settings: { prompts: { chat: 'custom' } },
    reviewHistory: ['hinge'], side: false, quizCfg: { n: 20 } });
  assert.equal(f.store.restore(state, imported, true), false);
  assert.equal(state.settings.prompts.chat, 'custom');
  assert.equal(f.cells.get('vocab.aiSetupPending'), '1');
  assert.deepEqual(f.read().reviewHistory, ['hinge']);
  assert.equal(f.read().quizCfg.n, 20);
  assert.equal(f.read().side, false);
  f.storage.setItem = write;
  assert.equal(f.store.restore(state, imported, true), true);
  assert.equal(f.read().settings.prompts.chat, 'custom');
});
