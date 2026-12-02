import assert from 'node:assert/strict';
import test from 'node:test';
import { createProviderConfig } from '../modules/provider-config.mjs';
import { createAIConnection } from '../modules/ai-connection.mjs';

// Deliberately different from production. The shared catalog owns model ids.
const codex = { defaultModel: 'test-codex', defaultLabel: 'Test Codex', automaticModel: 'test-auto', reasoningEffort: 'medium' };
const config = createProviderConfig(codex);

function fixture(provider = 'bridge') {
  const settings = { ...config.defaults(), provider };
  config.migrate(settings);
  const calls = [], replies = [];
  const ai = createAIConnection(config, settings, {
    fetch(url, options) {
      calls.push({ url, headers: options?.headers || {}, body: options?.body && JSON.parse(options.body) });
      return new Promise((resolve, reject) => replies.push({ resolve, reject }));
    },
    saveSettings() {}, onStatus() {},
  });
  function reply(body, { index = 0, status = 200 } = {}) {
    const [{ resolve }] = replies.splice(index, 1);
    resolve(new Response(JSON.stringify(body), { status }));
  }
  return { ai, settings, calls, replies, reply };
}

test('released preferences migrate without sharing credentials between providers', () => {
  const local = { ...config.defaults(), provider: 'custom', key: 'secret', model: 'downloaded',
    bridgeModel: codex.automaticModel, profiles: null };
  assert.equal(config.migrate(local, true), true);
  assert.deepEqual(local.profiles.custom, { key: 'secret', model: 'downloaded' });
  assert.equal(local.bridgeModel, codex.defaultModel);
  assert.equal(local.autoConnect, true);
  assert.equal('key' in local || 'model' in local, false);
  assert.equal(config.migrate(local, true), false);
  const off = { ...config.defaults(), provider: 'offline', profiles: { openai: null, anthropic: 7 } };
  config.migrate(off, true);
  assert.equal(off.provider, 'bridge'); assert.equal(off.autoConnect, false);
  const automatic = { ...config.defaults(), bridgeModel: codex.automaticModel, modelChosen: true };
  config.migrate(automatic); assert.equal(automatic.bridgeModel, codex.automaticModel);
});

test('only portable provider fields cross a backup; a different endpoint drops its old key', () => {
  const settings = { ...config.defaults(), provider: 'custom', openAIMethod: 'openai', base: 'https://old.test/v1',
    profiles: { custom: { model: 'personal', key: 'private' }, openai: { key: 'other-key', model: 'faster' } } };
  const backup = config.portable(settings);
  assert.equal(backup.profiles.custom.model, 'personal');
  assert(!JSON.stringify(backup).includes('private')); assert(!JSON.stringify(backup).includes('other-key'));
  config.restore(settings, backup); assert.equal(settings.profiles.custom.key, 'private');
  config.restore(settings, { ...backup, base: 'https://new.test/v1' });
  assert.equal(settings.profiles.custom.key, ''); assert.equal(settings.profiles.openai.key, 'other-key');
  for (const base of ['ftp://old.test', 'https://me:pass@old.test/v1', 'https://old.test/?token=secret', 'not a url']) {
    assert(!('base' in config.portable({ ...settings, base })));
  }
});

test('Codex uses separate ask and verification routes; sign-in is explicit', async () => {
  const f = fixture();
  const status = f.ai.refreshBridge();
  f.reply({ bridge: true, ready: null, error: '', model: codex.defaultModel, codexAvailable: true, dataFile: '/notebook' });
  assert.equal((await status).dataFile, '/notebook');
  assert(!f.ai.status.configured);
  const connecting = f.ai.connect('ping', true);
  assert.equal(f.ai.status.testing, true);
  assert.deepEqual(f.calls.at(-1), { url: '/reconnect', headers: {}, body: { model: codex.defaultModel, prompt: 'ping', signIn: true } });
  f.reply({ ready: true }); await connecting; assert(f.settings.autoConnect);
  const prompt = f.ai.ask('Define it');
  assert.deepEqual(f.calls.at(-1), { url: '/ask', headers: {}, body: { prompt: 'Define it', model: codex.defaultModel } });
  f.reply({ text: 'a definition' });
  assert.equal(await prompt, 'a definition');
  f.ai.configure('bridgeModel', codex.automaticModel);
  const automatic = f.ai.connect('check');
  assert.equal(f.calls.at(-1).body.signIn, false); assert.equal(f.calls.at(-1).body.model, codex.automaticModel);
  f.reply({ ready: false, error: 'model unavailable' }, { status: 503 }); await automatic;
  assert.equal(f.ai.status.ready, false); assert.equal(f.ai.status.error, 'model unavailable');
});

test('Codex reports Automatic fallback without changing the preferred model', async () => {
  const f = fixture();
  const connecting = f.ai.connect('ping');
  f.reply({ ready: true, model: codex.defaultModel, effectiveModel: codex.automaticModel });
  await connecting;
  assert.equal(f.ai.status.effectiveModel, codex.automaticModel);
  assert.equal(f.settings.bridgeModel, codex.defaultModel);
  const refreshing = f.ai.refreshBridge();
  f.reply({ bridge: true, ready: true, model: codex.defaultModel, effectiveModel: codex.automaticModel });
  await refreshing;
  assert.equal(f.ai.status.effectiveModel, codex.automaticModel);
});

test('OpenAI, Anthropic and custom providers keep their own wire contracts and keys', async () => {
  const f = fixture('openai');
  await assert.rejects(f.ai.ask('ping'), /OpenAI API key|API key/); assert.equal(f.calls.length, 0);
  f.ai.configure('key', ' azure '); f.ai.configure('model', ' fast ');
  const open = f.ai.ask('one');
  assert.deepEqual(f.calls.at(-1), { url: 'https://api.openai.com/v1/chat/completions',
    headers: { 'content-type': 'application/json', authorization: 'Bearer azure' },
    body: { model: 'fast', messages: [{ role: 'user', content: 'one' }], store: false } });
  f.reply({ choices: [{ message: { content: 'alpha' } }] }); assert.equal(await open, 'alpha');
  f.ai.configure('provider', 'anthropic');
  await assert.rejects(f.ai.ask('two'), /Anthropic.*key|API key/);
  f.ai.configure('key', 'green'); const anthropic = f.ai.ask('two');
  assert.deepEqual(f.calls.at(-1), { url: 'https://api.anthropic.com/v1/messages',
    headers: { 'content-type': 'application/json', 'x-api-key': 'green', 'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true' },
    body: { model: config.profile(f.settings).model, messages: [{ role: 'user', content: 'two' }], max_tokens: 1024 } });
  f.reply({ content: [{ text: 'beta' }] }); assert.equal(await anthropic, 'beta');
  f.ai.configure('provider', 'custom'); f.ai.configure('key', 'red');
  f.ai.configure('base', ' https://example.test/v1/ '); f.ai.configure('model', 'local');
  const local = f.ai.connect('test');
  assert.deepEqual(f.calls.at(-1), { url: 'https://example.test/v1/chat/completions',
    headers: { 'content-type': 'application/json' }, body: { model: 'local', messages: [{ role: 'user', content: 'test' }] } });
  f.reply({ choices: [{ message: { content: 'ok' } }] }); await local; assert(f.ai.status.ready);
  f.ai.configure('provider', 'openai'); assert.equal(config.profile(f.settings).key, 'azure');
});

test('an old configuration or poll cannot mark a changed connection ready', async () => {
  const f = fixture();
  const polling = f.ai.refreshBridge(), samePoll = f.ai.refreshBridge(); assert.equal(f.calls.length, 1);
  const old = f.ai.ask('before edit');
  f.ai.configure('provider', 'anthropic');
  f.reply({ text: 'old answer' }, { index: 1 }); assert.equal(await old, 'old answer'); assert.equal(f.ai.status.ready, null);
  f.reply({ bridge: true, ready: true, codexAvailable: true, model: codex.defaultModel }); await Promise.all([polling, samePoll]);
  assert.equal(f.ai.status.ready, null);
  f.ai.configure('provider', 'bridge');
  const stalePoll = f.ai.refreshBridge();
  const failed = f.ai.ask('fresh'); f.reply({ error: 'bad login' }, { index: 1, status: 503 });
  await assert.rejects(failed, /bad login/);
  f.reply({ bridge: true, ready: true, codexAvailable: true, model: codex.defaultModel }); await stalePoll;
  assert.equal(f.ai.status.ready, false); assert.equal(f.ai.status.error, 'bad login');
});

test('activity lasts until all current requests settle; only the latest request sets its status', async () => {
  const f = fixture();
  const older = f.ai.ask('older'), newer = f.ai.ask('newer');
  f.reply({ error: 'busy' }, { index: 1, status: 503 }); await assert.rejects(newer, /busy/);
  assert(f.ai.status.busy); f.reply({ text: 'ok' }); await older;
  assert.equal(f.ai.status.busy, false); assert.equal(f.ai.status.error, 'busy');
});

test('a response without usable text cannot pass setup', async () => {
  const f = fixture('openai'); f.ai.configure('key', 'test');
  const t = f.ai.connect('ping'); f.reply({ choices: [] }); await t;
  assert.equal(f.ai.status.ready, false); assert.equal(f.ai.status.error, 'The AI provider returned an empty answer.');
});

test('a late successful Codex probe cannot persist auto-connect after a newer failure', async () => {
  const f = fixture();
  const old = f.ai.connect('old probe', true), newer = f.ai.ask('newer');
  f.reply({ error: 'login expired' }, { index: 1, status: 503 });
  await assert.rejects(newer, /login expired/);
  f.reply({ ready: true }); await old;
  assert.equal(f.ai.status.ready, false);
  assert.equal(f.settings.autoConnect, false);
});
