import { createInbox } from './modules/inbox.mjs';
import { createLedger } from './modules/ledger.mjs';
import { createStudyScreen } from './modules/study-screen.mjs';
import { createEntryEditor } from './modules/entry-editor.mjs';
import { $, esc, CHEV, placeThumbs, bindSegments } from './modules/ui.mjs';
import { createSettingsPanel } from './modules/settings-panel.mjs';
import { codex } from './modules/runtime-defaults.mjs';
import { portablePreferences } from './modules/portable-preferences.mjs';
import { starters, notebookDocument, readNotebook, entryDraft, appendEntry } from './modules/notebook.mjs';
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
import { createDesktopTransport } from './modules/desktop-transport.mjs';

const native = window.webkit?.messageHandlers?.wordy;
const desktop = native ? createDesktopTransport(native) : null;
const request = desktop?.request ?? window.fetch.bind(window);
const providerConfig = createProviderConfig(codex);
const notebookPreferences = source => portablePreferences(source, providerConfig);
const preferences = createBrowserPreferences(localStorage, {
  providers: providerConfig, reviewCount, portablePreferences: notebookPreferences,
});
const notebook = {
  ...preferences.read({ wide: innerWidth > 700, legacyPort: location.port === '8766' }),
  entries: [], inbox: [],
};
if (desktop && window.wordyMigration) {
  try { preferences.migrateOnce(notebook, window.wordyMigration); }
  catch { /* Settings can still be loaded from a backup. */ }
}
let currentView = 'ledger', bridgeOnline = false, notebookPath;
const saveSettings = () => preferences.persist('settings', notebook.settings);
const ai = createAIConnection(providerConfig, notebook.settings, {
  fetch: request, saveSettings,
  onStatus: () => paintConnection(notebook.settings, providerConfig, ai.status),
});
// ---------- segmented control ----------
bindSegments((kind, v) => {
  study.selectSegment(kind, v);
  if (kind === 'bmodel') { ai.configure('bridgeModel', v); render(); }
  if (kind === 'vendor' || kind === 'method') {
    let provider = v;
    if (kind === 'vendor' && v === 'openai') {
      provider = providerConfig.isOpenAI(notebook.settings.provider) ? notebook.settings.provider : notebook.settings.openAIMethod || 'bridge';
    }
    if (ai.configure('provider', provider)) {
      chat.close(); render();
      if (provider === 'bridge') void checkBridge();
    }
  }
});

// ---------- storage ----------
const notebookStore = createNotebookStore({ request, session: sessionStorage, inbox: () => notebook.inbox, changed: renderSaveStatus });

async function load() {
  const data = await notebookStore.load();
  notebook.entries = readNotebook(data);
  inbox.load(data.inbox);
  currentView = preferences.firstView(data);
  settingsPanel.refreshAppearance();
}

function save() {
  ledger.invalidateReview();
  return notebookStore.save(notebook.entries, bridgeOnline);
}

addEventListener('beforeunload', ev => {
  if (notebookStore.status !== 'saved') { ev.preventDefault(); ev.returnValue = ''; }
});

// ---------- AI ----------
function askAI(name, ...args) {
  return ai.ask(makePrompt(name, notebook.settings.prompts, ...args));
}
const entryEditor = createEntryEditor({
  main: $('#main'), entries: () => notebook.entries, ai, askAI, save, render, openChat: id => chat.open(id),
  onApproved(item) { inbox.commit(item); },
  onRemoved(id) { ledger.clearSelection(id); chat.closeFor(id); },
});

const speech = bindSpeech(document);
const chat = createExpressionChat({
  lookup: id => notebook.entries.find(e => e.id === id),
  configured: () => ai.status.configured,
  respond: (entry, messages) => askAI('chat', entry, messages),
  suggestions: () => shuffle(makePrompt('suggestions', notebook.settings.prompts).split('\n').map(q => q.trim()).filter(Boolean)).slice(0, 3),
  position: (key, initial) => notebook[key] ||= initial,
  persistPosition: preferences.persist,
});

const ledger = createLedger(notebook, { editor: entryEditor, persist: preferences.persist,
  render, selectionChanged: updateChatTarget, askAbout: id => chat.open(id), canAsk: () => ai.status.configured });

const inbox = createInbox({
  notebook, editor: entryEditor, ledger, ai, save, visible: () => currentView === 'inbox',
  status(count, pending, failed) {
    if (desktop) void native.postMessage({ operation: 'inbox', count, pending, failed });
  },
});
function openInbox() {
  if (currentView === 'inbox') return;
  if ((entryEditor.hasDraft || settingsPanel.hasDraft) && !confirm('Discard your unfinished edit and open Inbox?')) return;
  entryEditor.cancel();
  navigate('inbox');
}

function updateChatTarget() {
  if (immersiveStudy()) {
    chat.setTarget(study.chatEntry, study.showChat);
  } else {
    const id = ledger.contextId;
    const entry = id ? notebook.entries.find(e => e.id === id) : null;
    chat.setTarget(entry, !['settings', 'setup', 'lsetup', 'inbox'].includes(currentView));
  }
}

async function recheck(signIn = false) {
  if (ai.status.testing) return;
  const checking = ai.connect(makePrompt('connection', notebook.settings.prompts), signIn);
  render();
  // Status paint already updates the sidebar. Only the connection form needs rebuilding.
  if (await checking && (currentView === 'connect' || currentView === 'settings')) render();
}
function renderSaveStatus() {
  const saveState = notebookStore.status;
  $('#savebar').hidden = saveState === 'saved';
  $('#quit').hidden = !bridgeOnline;
  $('#resolve-save').hidden = saveState !== 'conflict';
  const message = { saved: '', saving: 'Saving changes…', pending: 'Changes pending. Wordy will retry.', conflict: 'Another tab saved changes.' }[saveState];
  const saveStatus = $('#save-status');
  if (saveStatus.textContent !== message) saveStatus.textContent = message;
}
async function checkBridge() {
  const st = await ai.refreshBridge();
  bridgeOnline = !!st;
  if (st) {
    notebookPath = st.dataFile;
    const pathLabel = $('#notebook-path');
    if (pathLabel && st.dataFile) pathLabel.textContent = st.dataFile;
  }
  paintConnection(notebook.settings, providerConfig, ai.status);
  renderSaveStatus();
  if (bridgeOnline) void notebookStore.flush();
}
const immersiveStudy = () => currentView === 'quiz' || currentView === 'learn';   // the two views that take over the window
const expandBtn = () => notebook.side || immersiveStudy() ? '' : `<button class="ic" id="expand" title="Show sidebar">${CHEV('r')}</button>`;
function welcomeHTML() {
  return `<section class="welcome"><img class="welcome-icon" src="${$('link[rel=icon]').href}" alt="">
    <h1>Welcome to Wordy</h1>
    <p>Try five phrases, including <strong>${esc(starters[0].phrase)}</strong> and <strong>${esc(starters[1].phrase)}</strong>, or start with your own words.</p>
    <div class="row-btns"><button class="btn" id="start-samples">Use starter words</button>
    <label class="btn q file-pick">Choose a backup<input type="file" id="loadjson" accept=".json,application/json" aria-label="Choose a backup"></label>
    <button class="btn t" id="start-empty">Start empty</button></div></section>`;
}
const study = createStudyScreen({
  speech, customStory: () => !!notebook.settings.prompts.story,
  entries: () => notebook.entries, configs: { quiz: notebook.quizCfg, learn: notebook.learnCfg }, persist: preferences.persist,
  ask: askAI, configured: () => ai.status.configured, save, render, view: () => currentView,
  navigate(next) { entryEditor.edit(null); navigate(next); },
});

// ---------- settings ----------
const settingsPanel = createSettingsPanel({
  main: $('#main'), settings: notebook.settings, persist: value => preferences.persist('settings', value), render,
  reviewChanged: () => ledger.invalidateReview(true),
  applyTextScale: desktop
    ? scale => { void desktop.setTextScale(scale); }
    : scale => document.documentElement.style.setProperty('--text-scale', scale),
});
if (desktop) window.wordyAdjustTextSize = settingsPanel.adjustTextSize;
function download(name, text, type) {
  if (desktop) return desktop.download(name, text);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); URL.revokeObjectURL(a.href);
  return true;
}

// ---------- render + events ----------
function navigate(next) {
  if (currentView === 'inbox' && next !== 'inbox' && entryEditor.reviewing) entryEditor.cancel();
  currentView = next;
  render();
}

function render() {
  study.sync(currentView);
  settingsPanel.rememberPanel();
  const onboarding = currentView === 'welcome' || currentView === 'connect';
  $('#app').className = onboarding ? 'welcome-screen' : immersiveStudy() ? 'quiz' : notebook.side ? '' : 'nosb';
  $('#side').hidden = immersiveStudy() || onboarding;
  $('#side').innerHTML = ledger.sidebarHTML(currentView, bridgeOnline);
  const main = $('#main');
  switch (currentView) {
    case 'welcome': main.innerHTML = welcomeHTML(); break;
    case 'connect': main.innerHTML = connectionHTML(notebook.settings, providerConfig, ai.status, true); break;
    case 'settings':
      main.innerHTML = settingsPanel.html({
        expand: expandBtn(), dataFile: notebookPath,
        connection: connectionHTML(notebook.settings, providerConfig, ai.status), bulk: entryEditor.bulkHTML(),
      });
      break;
    case 'setup': case 'lsetup': case 'quiz': case 'learn':
      main.innerHTML = study.html(currentView, expandBtn());
      break;
    case 'inbox': main.innerHTML = inbox.html(expandBtn()); break;
    case 'ledger': main.innerHTML = ledger.html(expandBtn(), study.busy); break;
    default: throw new Error('Unknown view: ' + currentView);
  }
  renderSaveStatus(); paintConnection(notebook.settings, providerConfig, ai.status);
  if (currentView === 'ledger' && !entryEditor.hasDraft && innerWidth > 700) $('#add')?.focus({ preventScroll: true });
  if (currentView === 'quiz' && study.finishedQuiz) $('#qdone')?.focus();
  placeThumbs(); updateChatTarget();
}
$('#resolve-save').addEventListener('click', async () => {
  if (!await download('wordy-unsaved.json', notebookStore.pendingBackup, 'application/json')) return;
  if (!confirm('Keep the downloaded copy of your edits. Reload the last saved notebook?')) return;
  notebookStore.discardPending(); location.reload();
});

if (desktop) window.wordyCanQuit = async () => {
  if ((entryEditor.hasDraft || settingsPanel.hasDraft) && !confirm('Close Wordy and discard the unfinished edit?')) return false;
  if (currentView === 'quiz' && notebookStore.status === 'saved') await save();
  await notebookStore.flush();
  if (notebookStore.status !== 'saved') {
    alert('Wait for your vocabulary changes to finish saving before quitting.');
    return false;
  }
  return true;
};

$('#side').addEventListener('click', async ev => {
  if (ev.target.closest('#conn')) return navigate('settings');
  const b = ev.target.closest('button'); if (!b) return;
  if (b.id === 'inbox') return openInbox();
  if (b.id === 'quit') {
    if (notebookStore.status !== 'saved') { alert('Wait for your vocabulary changes to finish saving before quitting.'); return; }
    if (desktop) { await native.postMessage({ operation: 'quit' }); return; }
    if (!confirm('Quit Wordy and stop its background sessions? Unsaved changes will be lost.')) return;
    b.disabled = true;
    const response = await fetch('/quit', { method: 'POST' }).catch(() => null);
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
  if (b.id === 'quizbtn' || b.id === 'learnbtn') {
    entryEditor.edit(null);
    return navigate(b.id === 'quizbtn' ? 'setup' : 'lsetup');
  }
  if (b.id === 'gear') return navigate(currentView === 'settings' ? 'ledger' : 'settings');
  if (b.id === 'collapse') { notebook.side = false; preferences.persist('side', false); return render(); }
  if (b.dataset.k) { ledger.setScope(b.dataset.k, b.dataset.c); navigate('ledger'); }
});
$('#main').addEventListener('click', async ev => {
  const t = ev.target, b = t.closest('button');
  if (currentView === 'inbox' && t.closest('[data-draft], [data-inbox]')) return inbox.click(t);
  if (study.click(t, b)) return;
  if (b?.id === 'start-samples' || b?.id === 'start-empty') {
    if (b.id === 'start-samples') {
      for (const word of starters) appendEntry(notebook.entries, entryDraft(word));
    }
    preferences.markStarted(true); navigate('connect');
    return save();
  }
  if (b?.id === 'finish-setup') {
    preferences.finishSetup(); return navigate('ledger');
  }
  if (b?.id === 'reconnect') return recheck(true);
  if (b?.id === 'expand') { notebook.side = true; preferences.persist('side', true); return render(); }
  if (t.closest('.seg')) return;
  if (b?.dataset.star) { const e = notebook.entries.find(x => x.id === +b.dataset.star); if (e) { e.star = !e.star; await save(); render(); } return; }
  const ask = t.closest('tr[data-ask]'); if (ask) return chat.open(+ask.dataset.ask);
  if (currentView === 'settings' && b) {
    if (b.dataset.x === 'md') download('vocab_list.md', toMarkdown(notebook.entries), 'text/markdown');
    if (b.dataset.x === 'csv') download('vocab.csv', '﻿' + toCSV(notebook.entries), 'text/csv');
    if (b.dataset.x === 'json') {
      const backup = { ...notebookDocument(notebook.entries), preferences: notebookPreferences(notebook) };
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
    paintConnection(notebook.settings, providerConfig, ai.status);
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
    if (notebook.entries.length && !confirm(`Replace your ${notebook.entries.length} entries with the ${entries.length} in this backup${prefs ? ' and restore its preferences' : ''}?`)) { t.value = ''; return; }
    const firstImport = currentView === 'welcome';
    // Only apply preferences after the file is on disk. A stale tab must not overwrite a newer notebook.
    try { await notebookStore.replace(entries); }
    catch (err) { t.value = ''; return alert(err.message); }
    notebook.entries = entries; ledger.reset();
    const preferencesSaved = preferences.restore(notebook, prefs, firstImport);
    if (prefs?.settings) {
      ai.reset();
      settingsPanel.restored();
    }
    chat.close();
    navigate(firstImport ? 'connect' : 'ledger');
    if (!preferencesSaved) alert('Your notebook was restored. Some preferences could only be kept in this tab. Keep your backup and import it again when browser storage is available.');
  }
});
document.addEventListener('keydown', ev => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName);
  if (chat.handleKey(ev)) return;
  if (study.handleKey(ev)) return;
  if (currentView === 'inbox') {
    if (ev.key === 'Escape' && entryEditor.reviewing) { entryEditor.cancel(); render(); }
    return;
  }
  ledger.keydown(ev, typing);
});
load().then(() => {
  render();
  const connected = checkBridge();
  if (desktop) {
    window.wordyCapture = async text => {
      await connected;
      await inbox.capture(text);
      if (notebookStore.status === 'saving') await notebookStore.flush();
      return notebookStore.status === 'saved';
    };
    window.wordyInbox = openInbox;
    window.wordySettings = () => {
      if (currentView === 'settings') return;
      if (entryEditor.hasDraft && !confirm('Discard your unfinished edit and open Settings?')) return;
      entryEditor.cancel();
      navigate('settings');
    };
  }
  inbox.refresh();
  connected.then(() => {
    void inbox.processQueue();
    if (notebook.settings.provider === 'bridge' && notebook.settings.autoConnect && ai.status.codexAvailable && ai.status.ready == null && !['welcome', 'connect'].includes(currentView)) void recheck();
  });
  setInterval(() => { if (!document.hidden || notebookStore.pendingBackup) void checkBridge(); }, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkBridge(); });
}, () => {
  $('#main').innerHTML = '<p class="err" role="alert">Wordy couldn’t open your notebook. Quit and reopen Wordy to try again.</p>';
});
