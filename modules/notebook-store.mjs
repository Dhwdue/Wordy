import { notebookDocument } from './notebook.mjs';

// Wordy's file is authoritative; sessionStorage only journals edits awaiting acknowledgement.
export function createNotebookStore({ request, session, inbox = () => [], changed = () => {} }) {
  const journalKey = 'vocab.pendingWrite';
  const legacyDataKey = 'vocab.pendingSave', legacyRevisionKey = 'vocab.pendingRevision';
  let pending = null, revision = null;
  let writing = null, replacing = false, conflict = false;

  function checkpoint() {
    try {
      if (pending === null) session.removeItem(journalKey);
      else session.setItem(journalKey, JSON.stringify({ revision, notebook: JSON.parse(pending) }));
      // Do not retire a legacy checkpoint until the replacement is durable (or acknowledged).
      session.removeItem(legacyDataKey);
      session.removeItem(legacyRevisionKey);
    } catch {
      // Storage quota may be exhausted; keep the pending copy in memory for retry/recovery.
    }
  }

  async function write(data) {
    const response = await request('/save', {
      method: 'POST', headers: revision ? { 'If-Match': revision } : {}, body: data,
    }).catch(() => null);
    if (response?.ok) revision = response.headers.get('ETag');
    return response;
  }

  function flush() {
    if (writing) return writing;
    if (!pending || replacing || conflict) return;
    writing = drain();
    changed();
    return writing;
  }

  async function drain() {
    try {
      while (pending) {
        const sent = pending;
        const response = await write(sent);
        if (!response?.ok) { conflict = response?.status === 412; break; }
        if (pending === sent) pending = null;
        checkpoint();
      }
    } finally {
      writing = null;
      changed();
    }
  }

  return {
    get pendingBackup() { return pending; },
    get status() {
      if (conflict) return 'conflict';
      if (writing || replacing) return 'saving';
      return pending ? 'pending' : 'saved';
    },
    async load() {
      const journal = session.getItem(journalKey);
      if (journal !== null) {
        const record = JSON.parse(journal);
        revision = record.revision;
        pending = JSON.stringify(record.notebook);
        return record.notebook;
      }
      pending = session.getItem(legacyDataKey);
      if (pending !== null) {
        revision = session.getItem(legacyRevisionKey);
        return JSON.parse(pending);
      }
      const response = await request('/vocab.json', { cache: 'no-store' });
      if (!response.ok) throw new Error('Vocabulary file could not be loaded');
      revision = response.headers.get('ETag');
      return response.json();
    },
    save(entries, online) {
      pending = JSON.stringify(notebookDocument(entries, inbox()));
      checkpoint();
      if (online && !writing) return flush();
      changed();
    },
    flush,
    async replace(entries) {
      if (pending || writing || replacing) throw new Error('Wait for the current changes to finish saving before importing.');
      const priorRevision = revision;
      replacing = true;
      changed();
      try {
        const response = await write(JSON.stringify(notebookDocument(entries, inbox())));
        if (response?.status === 412) throw new Error('This notebook changed in another tab. Reload it before importing.');
        if (!response?.ok) throw new Error('Wordy could not save the backup. Reopen the app and try again.');
        if (pending) {
          // The tab still displays the pre-import notebook. Keep its edits on that original revision,
          // including later edits and reloads, until the user downloads them and reloads the file.
          revision = priorRevision;
          conflict = true;
          throw new Error('The backup was saved, but this tab also changed. Recover your edits and reload the saved notebook.');
        }
      } finally {
        replacing = false;
        changed();
      }
    },
    discardPending() {
      pending = null;
      conflict = false;
      checkpoint();
      changed();
    },
  };
}
