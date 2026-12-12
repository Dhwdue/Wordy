import { studyDefaults } from './study.mjs';
import { themeDefaults } from './theme.mjs';

// These names and encodings are shared with released Mac app versions.
const storageNames = { quizCfg: 'quiz', learnCfg: 'learn', reviewHistory: 'review' };
const storageKey = name => 'vocab.' + (storageNames[name] ?? name);

export function createBrowserPreferences(storage, { providers, reviewCount, portablePreferences }) {
  const notebookDefaults = () => ({ prompts: {}, reviewCount: reviewCount(), ...themeDefaults });

  function readJSON(name) {
    try { return JSON.parse(storage.getItem(storageKey(name))); }
    catch { return null; } // A damaged local setting should not hide the notebook file.
  }

  function persist(name, value) {
    const raw = name === 'side' || name === 'showEx' ? (value ? '1' : '0') : JSON.stringify(value);
    if (name === 'reviewHistory') {
      try { storage.setItem(storageKey(name), raw); }
      catch { return false; } // A full browser store still permits an in-memory shuffle.
    } else storage.setItem(storageKey(name), raw);
    return true;
  }

  function markStarted(setupAI) {
    try {
      storage.setItem('vocab.started', '1');
      if (setupAI) storage.setItem('vocab.aiSetupPending', '1');
      return true;
    } catch { return false; }
  }

  return {
    read({ wide, legacyPort }) {
      const storedSettings = readJSON('settings');
      const local = portablePreferences({
        settings: storedSettings, quizCfg: readJSON('quizCfg'), learnCfg: readJSON('learnCfg'),
        chatPos: readJSON('chatPos'), fabPos: readJSON('fabPos'), reviewHistory: readJSON('reviewHistory'),
      });
      const defaults = notebookDefaults();
      const settings = Object.assign({}, defaults, providers.defaults(), storedSettings);
      for (const name of Object.keys(defaults)) settings[name] = local.settings?.[name] ?? defaults[name];
      if (storedSettings && Object.hasOwn(storedSettings, 'accent') && !local.settings?.accent) settings.accent = 'blue';
      if (providers.migrate(settings, legacyPort)) persist('settings', settings);
      const sidebar = storage.getItem(storageKey('side'));
      return {
        settings,
        quizCfg: { ...studyDefaults(), src: 'examples', ...local.quizCfg },
        learnCfg: { ...studyDefaults(), n: 5, ...local.learnCfg },
        showEx: storage.getItem(storageKey('showEx')) !== '0',
        side: sidebar === null ? wide : sidebar === '1',
        reviewHistory: local.reviewHistory ?? [], chatPos: local.chatPos ?? null, fabPos: local.fabPos ?? null,
      };
    },
    persist,
    firstView(notebook) {
      if (!notebook.entries.length && (notebook.newNotebook === true || !storage.getItem('vocab.started'))) return 'welcome';
      return storage.getItem('vocab.aiSetupPending') ? 'connect' : 'ledger';
    },
    markStarted,
    finishSetup() { storage.removeItem('vocab.aiSetupPending'); },
    migrateOnce(state, source) {
      const marker = 'wordy.browserMigration';
      if (storage.getItem(marker)) return;
      const imported = portablePreferences(source);
      if (imported.settings?.provider === 'bridge' && source.settings.autoConnect === true) {
        state.settings.autoConnect = true;
      }
      if (this.restore(state, imported)) storage.setItem(marker, '1');
    },
    restore(state, imported = {}, setupAI = false) {
      // The file has already been acknowledged. Keep every recovered preference usable in this
      // tab and attempt the remaining keys even if the browser cannot persist one of them.
      state.reviewHistory = imported.reviewHistory ?? [];
      const keys = ['reviewHistory'];
      if (imported.settings) {
        providers.restore(state.settings, imported.settings);
        for (const name of Object.keys(notebookDefaults())) {
          if (Object.hasOwn(imported.settings, name)) state.settings[name] = imported.settings[name];
        }
        keys.push('settings');
      }
      for (const name of ['quizCfg', 'learnCfg']) {
        if (imported[name]) {
          Object.assign(state[name], imported[name]);
          keys.push(name);
        }
      }
      for (const name of ['showEx', 'side', 'chatPos', 'fabPos']) {
        if (Object.hasOwn(imported, name)) {
          state[name] = imported[name];
          keys.push(name);
        }
      }
      let complete = markStarted(setupAI);
      for (const name of keys) {
        try { if (!persist(name, state[name])) complete = false; }
        catch { complete = false; }
      }
      return complete;
    },
  };
}
