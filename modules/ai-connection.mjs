async function exchange(config, settings, send, prompt, probe, signIn) {
  let response, data, text;
  const provider = settings.provider;
  if (provider === 'bridge') {
    const body = { prompt, model: settings.bridgeModel };
    if (probe) body.signIn = signIn;
    try {
      response = await send(probe ? '/reconnect' : '/ask', { method: 'POST', body: JSON.stringify(body) });
      data = await response.json();
    } catch {
      throw new Error('Open Wordy again, then retry the request.');
    }
    if (!response.ok || data?.error || (probe && !data?.ready)) throw new Error(data?.error || 'Codex could not connect.');
    text = data?.text;
  } else {
    const { key, model } = config.profile(settings);
    if (!model) throw new Error('Enter your provider’s model ID in Settings.');
    if (provider !== 'custom' && !key) throw new Error('Enter your API key in Settings.');
    const messages = [{ role: 'user', content: prompt }];
    const headers = { 'content-type': 'application/json' };
    const body = { model, messages };
    let url;
    if (provider === 'anthropic') {
      url = 'https://api.anthropic.com/v1/messages';
      Object.assign(headers, {
        'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true',
      });
      body.max_tokens = 1024;
    } else {
      const base = provider === 'openai' ? 'https://api.openai.com/v1' : settings.base.replace(/\/$/, '');
      url = base + '/chat/completions';
      if (key) headers.authorization = 'Bearer ' + key;
      if (provider === 'openai') body.store = false;
    }
    response = await send(url, { method: 'POST', headers, body: JSON.stringify(body) });
    data = await response.json();
    if (!response.ok) throw new Error(data?.error?.message || response.statusText);
    text = provider === 'anthropic' ? data?.content?.[0]?.text : data?.choices?.[0]?.message?.content;
  }
  if (!(probe && provider === 'bridge') && (typeof text !== 'string' || !text.trim())) {
    throw new Error('The AI provider returned an empty answer.');
  }
  return { text, effectiveModel: provider === 'bridge' ? data.effectiveModel : undefined };
}

// One connection per browser page. Each request captures the configuration that
// started it; changing providers retires its status without cancelling the caller's result.
export function createAIConnection(config, settings, { fetch: send, saveSettings, onStatus }) {
  const idle = () => ({ ready: null, error: '', pending: 0, testing: false, revision: 0 });
  let current = idle(), codexAvailable, poll;

  async function request(prompt, probe, signIn) {
    const run = current;
    const revision = ++run.revision;
    const provider = settings.provider;
    run.pending++;
    if (probe) {
      run.testing = true;
      run.ready = null;
      run.error = '';
    }
    onStatus();

    try {
      const { text, effectiveModel } = await exchange(config, settings, send, prompt, probe, signIn);
      if (current === run && run.revision === revision) {
        run.ready = true;
        run.effectiveModel = effectiveModel;
        run.error = '';
        if (probe && provider === 'bridge') { settings.autoConnect = true; saveSettings(); }
      }
      return text;
    } catch (error) {
      if (run.revision === revision) { run.ready = false; run.error = error.message; }
      throw error;
    } finally {
      run.pending--;
      if (probe) run.testing = false;
      if (current === run) onStatus();
    }
  }

  return {
    get status() {
      let configured;
      if (settings.provider === 'bridge') {
        configured = current.ready === true || !!(settings.autoConnect && codexAvailable);
      } else {
        const { model, key } = config.profile(settings);
        configured = !!(model && (settings.provider === 'custom' ? settings.base : key));
      }
      return { ready: current.ready, error: current.error, busy: current.pending > 0,
        testing: current.testing, configured, codexAvailable, effectiveModel: current.effectiveModel };
    },

    reset() {
      current = idle();
    },

    configure(field, value) {
      if (field === 'provider') {
        if (value === settings.provider) return false;
        if (settings.provider === 'bridge' || settings.provider === 'openai') settings.openAIMethod = settings.provider;
        settings.provider = value;
      } else if (field === 'bridgeModel') {
        settings.bridgeModel = value;
        settings.modelChosen = true;
      } else if (field === 'base') {
        settings.base = value.trim();
        config.profile(settings).key = '';
      } else if (field === 'key' || field === 'model') {
        config.profile(settings)[field] = value.trim();
      } else {
        throw new Error('Unknown provider setting: ' + field);
      }
      current = idle();
      saveSettings();
      return true;
    },

    ask(prompt) {
      return request(prompt, false, false);
    },

    async connect(prompt, signIn = false) {
      const run = current;
      if (run.testing) return false;
      try { await request(prompt, true, signIn); } catch { /* The setup form displays the recorded error. */ }
      return run === current;
    },

    refreshBridge() {
      if (poll) return poll;
      const run = current, revision = run.revision, startedIdle = run.pending === 0;
      poll = send('/status').then(r => r.ok ? r.json() : null).catch(() => null).then(status => {
        if (status?.bridge !== true) return null;
        codexAvailable = status.codexAvailable;
        if (startedIdle && current === run && run.revision === revision &&
            settings.provider === 'bridge' && status.model === settings.bridgeModel) {
          run.ready = status.ready;
          run.effectiveModel = status.effectiveModel;
          run.error = status.error || '';
        }
        return status;
      }).finally(() => { poll = null; });
      return poll;
    },
  };
}
