import { createLedger } from './modules/ledger.mjs';
import { createStudyScreen } from './modules/study-screen.mjs';
import { createEntryEditor } from './modules/entry-editor.mjs';
import { $, CHEV, placeThumbs, bindSegments } from './modules/ui.mjs';
import { createSettingsPanel } from './modules/settings-panel.mjs';
import { codex } from './modules/runtime-defaults.mjs';
import { portablePreferences } from './modules/portable-preferences.mjs';
import { starters, label, readNotebook, entryDraft, appendEntry } from './modules/notebook.mjs';
import { shuffle, reviewCount } from './modules/study.mjs';
import { makePrompt } from './modules/prompts.mjs';
import { toMarkdown, toCSV } from './modules/exchange.mjs';
import { createExpressionChat } from './modules/expression-chat.mjs';
import { bindSpeech } from './modules/speech.mjs';
import { createBrowserPreferences } from './modules/browser-preferences.mjs';
import { createNotebookStore } from './modules/notebook-store.mjs';
import { createProviderConfig } from './modules/provider-config.mjs';
import { createAIConnection } from './modules/ai-connection.mjs';
import { connectionHTML, paintConnection } from './modules/connection-view.mjs';

const BRIDGE = location.origin;
const providerConfig = createProviderConfig(codex);
const notebookPreferences = source => portablePreferences(source, providerConfig);
const preferences = createBrowserPreferences(localStorage, {
  providers: providerConfig, reviewCount, portablePreferences: notebookPreferences,
});
const S = {
  ...preferences.read({ wide: innerWidth > 700, legacyPort: location.port === '8766' }),
  entries: [], view: 'ledger', bridged: false,
};
const saveSettings = () => preferences.persist('settings', S.settings);
const ai = createAIConnection(providerConfig, S.settings, {
  fetch, saveSettings,
  onStatus: () => paintConnection(S.settings, providerConfig, ai.status),
});
// ---------- segmented control ----------
bindSegments((kind, v) => {
  study.selectSegment(kind, v);
  if (kind === 'bmodel') { ai.configure('bridgeModel', v); render(); }
  if (kind === 'vendor' || kind === 'method') {
    let provider = v;
    if (kind === 'vendor' && v === 'openai') {
      provider = providerConfig.isOpenAI(S.settings.provider) ? S.settings.provider : S.settings.openAIMethod || 'bridge';
    }
    if (ai.configure('provider', provider)) {
      chat.close(); render();
      if (provider === 'bridge') void checkBridge();
    }
  }
});

// ---------- storage ----------
const notebookStore = createNotebookStore({ request: window.fetch.bind(window), session: sessionStorage, changed: renderSaveStatus });

async function load() {
  const notebook = await notebookStore.load();
  S.entries = readNotebook(notebook);
  S.view = preferences.firstView(notebook);
  settingsPanel.refreshTheme();
}

function save() {
  ledger.invalidateReview();
  return notebookStore.save(S.entries, S.bridged);
}

addEventListener('beforeunload', ev => {
  if (notebookStore.status !== 'saved') { ev.preventDefault(); ev.returnValue = ''; }
});

// ---------- AI ----------
function askAI(name, ...args) {
  return ai.ask(makePrompt(name, S.settings.prompts, ...args));
}
const entryEditor = createEntryEditor({
  main: $('#main'), entries: () => S.entries, ai, askAI, save, render, openChat: id => chat.open(id),
});

bindSpeech(document);
const chat = createExpressionChat({
  lookup: id => S.entries.find(e => e.id === id),
  configured: () => ai.status.configured,
  respond: (entry, messages) => askAI('chat', entry, messages),
  suggestions: () => shuffle(makePrompt('suggestions', S.settings.prompts).split('\n').map(q => q.trim()).filter(Boolean)).slice(0, 3),
  position: (key, initial) => S[key] ||= initial,
  persistPosition: preferences.persist,
});

const ledger = createLedger(S, { editor: entryEditor, persist: preferences.persist,
  render, selectionChanged: updateChatTarget });

function updateChatTarget() {
  if (FULL()) {
    chat.setTarget(study.chatEntry, study.showChat);
  } else {
    const id = ledger.contextId;
    const entry = id ? S.entries.find(e => e.id === id) : null;
    chat.setTarget(entry, !['settings', 'setup', 'lsetup'].includes(S.view));
  }
}

async function recheck(signIn = false) {
  if (ai.status.testing) return;
  const checking = ai.connect(makePrompt('connection', S.settings.prompts), signIn);
  render();
  if (await checking) render();
}
function renderSaveStatus() {
  const saveState = notebookStore.status;
  $('#savebar').hidden = saveState === 'saved';
  $('#quit').hidden = !S.bridged;
  $('#resolve-save').hidden = saveState !== 'conflict';
  const message = { saved: '', saving: 'Saving changes…', pending: 'Changes pending. Wordy will retry.', conflict: 'Another tab saved changes.' }[saveState];
  const saveStatus = $('#save-status');
  if (saveStatus.textContent !== message) saveStatus.textContent = message;
}
async function checkBridge() {
  const st = await ai.refreshBridge();
  S.bridged = !!st;
  if (st) {
    S.dataFile = st.dataFile;
    const notebookPath = $('#notebook-path');
    if (notebookPath && st.dataFile) notebookPath.textContent = st.dataFile;
  }
  paintConnection(S.settings, providerConfig, ai.status);
  renderSaveStatus();
  if (S.bridged) void notebookStore.flush();
}
const FULL = () => S.view === 'quiz' || S.view === 'learn';   // the two views that take over the window
const expandBtn = () => S.side || FULL() ? '' : `<button class="ic" id="expand" title="Show sidebar" style="flex:none">${CHEV('r')}</button>`;
function welcomeHTML() {
  return `<section class="welcome"><img class="welcome-icon" src="${$('link[rel=icon]').href}" alt="">
    <h1>Welcome to Wordy</h1>
    <p>Start your notebook with <strong>finicky</strong> and <strong>wiggle room</strong>, or import your own words from a backup.</p>
    <div class="row-btns"><button class="btn" id="start-samples">Use starter words</button>
    <label class="btn q file-pick">Choose a backup<input type="file" id="loadjson" accept=".json,application/json" aria-label="Choose a backup"></label>
    <button class="btn t" id="start-empty">Start empty</button></div></section>`;
}
const study = createStudyScreen({
  entries: () => S.entries, configs: { quiz: S.quizCfg, learn: S.learnCfg }, persist: preferences.persist,
  ask: askAI, configured: () => ai.status.configured, save, render, view: () => S.view,
  navigate(next) { S.view = next; entryEditor.edit(null); render(); },
});

// ---------- settings ----------
const settingsPanel = createSettingsPanel({
  main: $('#main'), settings: S.settings, persist: value => preferences.persist('settings', value), render,
  reviewChanged: () => ledger.invalidateReview(true),
});
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

// ---------- render + events ----------
function render() {
  study.sync(S.view);
  settingsPanel.rememberPanel();
  const onboarding = S.view === 'welcome' || S.view === 'connect';
  $('#app').className = onboarding ? 'welcome-screen' : FULL() ? 'quiz' : S.side ? '' : 'nosb';
  $('#side').hidden = FULL() || onboarding;
  $('#side').innerHTML = ledger.sidebarHTML(S.view, S.bridged);
  $('#main').innerHTML = S.view === 'welcome' ? welcomeHTML() : S.view === 'connect' ? connectionHTML(S.settings, providerConfig, ai.status, true) : S.view === 'settings' ? settingsPanel.html({ expand: expandBtn(), dataFile: S.dataFile, connection: connectionHTML(S.settings, providerConfig, ai.status), bulk: entryEditor.bulkHTML() })
    : (FULL() || S.view === 'setup' || S.view === 'lsetup') ? study.html(S.view, expandBtn()) : ledger.html(expandBtn(), study.busy);
  renderSaveStatus(); paintConnection(S.settings, providerConfig, ai.status);
  if (S.view === 'ledger' && !entryEditor.hasDraft && innerWidth > 700) $('#add')?.focus();
  if (S.view === 'quiz' && study.finishedQuiz) $('#qdone')?.focus();
  placeThumbs(); updateChatTarget();
}
$('#resolve-save').addEventListener('click', () => {
  download('wordy-unsaved.json', notebookStore.pendingBackup, 'application/json');
  if (!confirm('Keep the downloaded copy of your edits. Reload the last saved notebook?')) return;
  notebookStore.discardPending(); location.reload();
});


$('#side').addEventListener('click', async ev => {
  if (ev.target.closest('#conn')) { S.view = 'settings'; return render(); }
  const b = ev.target.closest('button'); if (!b) return;
  if (b.id === 'quit') {
    if (notebookStore.status !== 'saved') { alert('Wait for your vocabulary changes to finish saving before quitting.'); return; }
    if (!confirm('Quit Wordy and stop its background sessions? Unsaved changes will be lost.')) return;
    b.disabled = true;
    const response = await fetch(BRIDGE + '/quit', { method: 'POST' }).catch(() => null);
    if (!response?.ok) {
      b.disabled = false;
      alert('Could not quit Wordy. Try again.');
      return;
    }
    window.close();
    const closed = new Blob([`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wordy closed</title><style>html{color-scheme:light dark}main{max-width:30rem;margin:15vh auto;padding:0 1rem;font:1rem system-ui}</style><main><h1>Wordy closed</h1><p>Open Wordy again to return to your notebook.</p></main></html>`], { type: 'text/html' });
    location.replace(URL.createObjectURL(closed));
    return;
  }
  if (b.id === 'quizbtn') { S.view = 'setup'; entryEditor.edit(null); return render(); }
  if (b.id === 'learnbtn') { S.view = 'lsetup'; entryEditor.edit(null); return render(); }
  if (b.id === 'gear') { S.view = S.view === 'settings' ? 'ledger' : 'settings'; return render(); }
  if (b.id === 'collapse') { S.side = false; preferences.persist('side', false); return render(); }
  if (b.dataset.k) { ledger.setScope(b.dataset.k, b.dataset.c); S.view = 'ledger'; render(); }
});
$('#main').addEventListener('click', async ev => {
  const t = ev.target, b = t.closest('button');
  if (study.click(t, b)) return;
  if (b?.id === 'start-samples' || b?.id === 'start-empty') {
    if (b.id === 'start-samples') {
      for (const word of starters) appendEntry(S.entries, entryDraft(word));
    }
    S.view = 'connect'; preferences.markStarted(true); render();
    return save();
  }
  if (b?.id === 'finish-setup') {
    preferences.finishSetup(); S.view = 'ledger'; return render();
  }
  if (b?.id === 'reconnect') return recheck(true);
  if (b?.id === 'expand') { S.side = true; preferences.persist('side', true); return render(); }
  if (t.closest('.seg')) return;
  if (b?.dataset.star) { const e = S.entries.find(x => x.id === +b.dataset.star); if (e) { e.star = !e.star; await save(); render(); } return; }
  const ask = t.closest('tr[data-ask]'); if (ask) return chat.open(+ask.dataset.ask);
  if (S.view === 'settings' && b) {
    if (b.dataset.x === 'md') download('vocab_list.md', toMarkdown(S.entries), 'text/markdown');
    if (b.dataset.x === 'csv') download('vocab.csv', '﻿' + toCSV(S.entries), 'text/csv');
    if (b.dataset.x === 'json') {
      const backup = { version: 1, entries: S.entries, preferences: notebookPreferences(S) };
      download('Wordy-backup.json', JSON.stringify(backup, null, 1), 'application/json');
    }
  }
});
$('#main').addEventListener('input', ev => {
  const t = ev.target;
  if (['s-model', 's-key', 's-base'].includes(t.id)) {
    const field = t.id.slice(2);
    ai.configure(field, t.value);
    if (field === 'base') $('#s-key').value = '';
    paintConnection(S.settings, providerConfig, ai.status);
  }
});
$('#main').addEventListener('change', async ev => {
  const t = ev.target;
  if (t.id === 'loadjson' && t.files[0]) {
    if (notebookStore.status !== 'saved' || entryEditor.busy || study.busy) { t.value = ''; return alert('Wait for the current changes to finish saving before importing.'); }
    let entries, prefs;
    try {
      const data = JSON.parse(await t.files[0].text());
      entries = readNotebook(data);
      if (data.preferences !== undefined) prefs = notebookPreferences(data.preferences);
    } catch (err) { t.value = ''; return alert('Could not open this backup. ' + err.message); }
    if (S.entries.length && !confirm(`Replace your ${S.entries.length} entries with the ${entries.length} in this backup${prefs ? ' and restore its preferences' : ''}?`)) { t.value = ''; return; }
    const firstImport = S.view === 'welcome';
    // Only apply preferences after the file is on disk. A stale tab must not overwrite a newer notebook.
    try { await notebookStore.replace(entries); }
    catch (err) { t.value = ''; return alert(err.message); }
    S.entries = entries; ledger.reset();
    const preferencesSaved = preferences.restore(S, prefs, firstImport);
    if (prefs?.settings) {
      ai.reset();
      settingsPanel.restored();
    }
    chat.close();
    S.view = firstImport ? 'connect' : 'ledger'; render();
    if (!preferencesSaved) alert('Your notebook was restored. Some preferences could only be kept in this tab. Keep your backup and import it again when browser storage is available.');
  }
});
document.addEventListener('keydown', ev => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName);
  if (chat.handleKey(ev)) return;
  if (study.handleKey(ev)) return;
  ledger.keydown(ev, typing);
});
load().then(() => {
  render();
  checkBridge().then(() => {
    if (S.settings.provider === 'bridge' && S.settings.autoConnect && ai.status.codexAvailable && ai.status.ready == null && !['welcome', 'connect'].includes(S.view)) void recheck();
  });
  setInterval(() => { if (!document.hidden || notebookStore.pendingBackup) void checkBridge(); }, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkBridge(); });
}, () => {
  $('#main').innerHTML = '<p class="err" role="alert">Open Wordy from Applications to load your notebook.</p>';
});
