// Runtime catalog values are shared with the Python Codex worker. Browser profiles
// and their persisted ids remain compatible with released notebooks.
export function createProviderConfig(codex) {
  const vendors = [['openai', 'OpenAI'], ['anthropic', 'Anthropic'], ['custom', 'Local / other']];
  const methods = [['bridge', 'Codex sign-in'], ['openai', 'API key']];
  const codexModels = [[codex.defaultModel, codex.defaultLabel], [codex.automaticModel, 'Automatic']];
  const hostedModels = { openai: codex.defaultModel, anthropic: 'claude-haiku-4-5' };
  const profiles = vendors.map(([id]) => id);
  const providers = new Set(['bridge', ...profiles]);

  function profile(settings) {
    return settings.profiles[settings.provider] ||= {
      model: hostedModels[settings.provider] || '', key: '',
    };
  }

  return {
    codex, vendors, methods, codexModels, profile,
    isOpenAI: provider => methods.some(([id]) => id === provider),

    defaults() {
      return { provider: 'bridge', profiles: {}, base: 'http://localhost:11434/v1', bridgeModel: codex.defaultModel };
    },

    migrate(settings, legacyPort = false) {
      const object = value => value && typeof value === 'object' && !Array.isArray(value);
      let writeBack = false;
      if (!object(settings.profiles)) settings.profiles = {};
      for (const id of profiles) {
        const saved = settings.profiles[id];
        if (!object(saved)) { delete settings.profiles[id]; continue; }
        if (typeof saved.key !== 'string') saved.key = '';
        if (typeof saved.model !== 'string') saved.model = '';
      }
      if (!providers.has(settings.provider) && settings.provider !== 'offline') settings.provider = 'bridge';
      if (typeof settings.base !== 'string') settings.base = this.defaults().base;
      if (!codexModels.some(([id]) => id === settings.bridgeModel)) settings.bridgeModel = codex.defaultModel;
      if (!methods.some(([id]) => id === settings.openAIMethod)) delete settings.openAIMethod;
      if (settings.bridgeModel === codex.automaticModel && !settings.modelChosen) settings.bridgeModel = codex.defaultModel;
      if ('key' in settings || 'model' in settings) {
        if (profiles.includes(settings.provider)) {
          Object.assign(profile(settings), {
            key: typeof settings.key === 'string' ? settings.key : '',
            model: typeof settings.model === 'string' ? settings.model : '',
          });
        }
        delete settings.key;
        delete settings.model;
        writeBack = true;
      }
      if (settings.provider === 'offline') {
        settings.provider = 'bridge';
        settings.autoConnect = false;
        writeBack = true;
      }
      if (typeof settings.autoConnect !== 'boolean') settings.autoConnect = legacyPort;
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
      if (providers.has(settings.provider)) result.provider = settings.provider;
      if (methods.some(([id]) => id === settings.openAIMethod)) result.openAIMethod = settings.openAIMethod;
      if (codexModels.some(([id]) => id === settings.bridgeModel)) result.bridgeModel = settings.bridgeModel;
      if (typeof settings.base === 'string') {
        let url;
        try { url = new URL(settings.base); } catch { /* Unfinished URLs stay local. */ }
        if (url && ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash) {
          result.base = settings.base;
        }
      }
      for (const provider of profiles) {
        const model = settings.profiles?.[provider]?.model;
        if (typeof model === 'string') result.profiles[provider] = { model };
      }
      return result;
    },

    restore(settings, portable) {
      if (portable.base && portable.base !== settings.base && settings.profiles.custom) settings.profiles.custom.key = '';
      for (const key of ['provider', 'openAIMethod', 'bridgeModel', 'base']) {
        if (key in portable) settings[key] = portable[key];
      }
      if (portable.bridgeModel) settings.modelChosen = true;
      for (const [provider, imported] of Object.entries(portable.profiles)) {
        settings.profiles[provider] = { ...settings.profiles[provider], model: imported.model };
      }
    },
  };
}
