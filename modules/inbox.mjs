import { $, esc, placeThumbs } from './ui.mjs';
import { appendEntry, readNotebook } from './notebook.mjs';

export function createInbox({ notebook, editor, ledger, ai, save, status, visible }) {
  const drafts = notebook.inbox;
  let nextId = 0, rejected = null, working = false;
  const actions = () => rejected
    ? `<span role="status">Rejected “${esc(rejected.entry.phrase)}” <button class="btn t" data-inbox="undo">Undo</button></span>` : '';

  function updateStatus() {
    const count = $('#inbox-count');
    if (count) count.textContent = drafts.length;
    const pending = drafts.filter(d => d.waiting).length;
    const failed = drafts.filter(d => d.error && !d.waiting).length;
    status(drafts.length, pending, failed);
  }

  function refresh() {
    updateStatus();
    if (!visible()) return;
    // Background lookups must leave the active form, selection and unsaved edits in place.
    const body = $('#inbox-rows');
    const form = body.querySelector('.form');
    const next = document.createElement('div');
    next.innerHTML = ledger.inboxRows(drafts);
    const focus = form?.contains(document.activeElement) ? document.activeElement : null;
    if (form && editor.reviewing) next.querySelector('.form').replaceWith(form);
    body.replaceChildren(...next.childNodes);
    $('#inbox-feedback').innerHTML = actions();
    placeThumbs(body);
    if (focus?.isConnected) focus.focus({ preventScroll: true });
  }

  async function processQueue() {
    if (working) return;
    working = true;
    try {
      let item;
      while ((item = drafts.find(d => d.waiting))) {
        try {
          if (!ai.status.configured) throw new Error('Connect AI in Settings, then retry or enter a meaning.');
          const found = await editor.lookup(item.typed, notebook.entries);
          if (!found.entry.phrase || !found.entry.meaning) throw new Error('No meaning returned. Retry or enter one below.');
          item.entry = found.entry;
          item.sentence = found.sentence;
          item.error = '';
        } catch (err) {
          item.error = err.message;
        }
        item.waiting = false;
        if (drafts.includes(item)) {
          refresh();
          await save();
        }
      }
    } finally { working = false; }
  }

  function commit(item) {
    const index = drafts.indexOf(item);
    if (index < 0) return;
    drafts.splice(index, 1);
    updateStatus();
  }

  function click(target) {
    const control = target.closest('[data-inbox]');
    const row = target.closest('[data-draft]');
    if (control?.dataset.inbox === 'undo' && rejected) {
      drafts.unshift(rejected);
      rejected = null;
      refresh();
      void save();
      void processQueue();
      return;
    }
    if (!row || control?.disabled) return;
    const item = drafts.find(d => d.id === +row.dataset.draft);
    if (!item) return;
    switch (control?.dataset.inbox) {
      case 'reject':
        if (editor.reviewing === item) editor.cancel();
        rejected = item;
        commit(item);
        break;
      case 'approve':
        if (editor.reviewing === item) return $('#inbox-rows [data-a=save]').click();
        if (item.waiting || !item.entry.meaning || editor.duplicate(item)) return;
        appendEntry(notebook.entries, item.entry);
        commit(item);
        break;
      case 'retry':
        editor.cancel();
        item.waiting = true;
        item.error = '';
        break;
      default:
        if (item.waiting) return;
        if (editor.reviewing === item) editor.cancel();
        else editor.review(item);
        refresh();
        return;
    }
    refresh();
    void save();
    if (item.waiting) void processQueue();
  }

  return {
    click, commit, processQueue,
    load(items = []) {
      if (!Array.isArray(items)) throw new Error('Invalid Inbox.');
      const entries = readNotebook({ entries: items.map((item, i) => ({ ...item.entry, id: i + 1 })) });
      for (const [i, item] of items.entries()) {
        if (typeof item.typed !== 'string' || !item.typed.trim()) throw new Error('Invalid phrase in Inbox.');
        delete entries[i].id;
        drafts.push({ id: ++nextId, typed: item.typed, entry: entries[i], waiting: !!item.waiting,
          sentence: item.sentence, error: item.error || '' });
      }
    },
    async capture(text) {
      const typed = text.trim();
      const [phrase, sentence] = typed.split(/[,，\n](.*)/s);
      if (!phrase.trim()) throw new Error('Enter a word or phrase.');
      const entry = editor.blankEntry(phrase.trim());
      entry.ex1 = sentence?.trim() || '';
      drafts.unshift({ id: ++nextId, typed, entry, waiting: true });
      refresh();
      await save();
      void processQueue();
    },
    html(expand) {
      return `<div class="top inbox-heading">${expand}<h2>Inbox</h2><div id="inbox-feedback">${actions()}</div></div>
        <div id="inbox-rows">${ledger.inboxRows(drafts)}</div>`;
    },
    refresh,
  };
}
