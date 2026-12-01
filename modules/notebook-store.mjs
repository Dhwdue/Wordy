import { notebookDocument } from './notebook.mjs';

// Wordy's file is authoritative; sessionStorage only journals edits awaiting acknowledgement.
export function createNotebookStore({ request, session, changed = () => {} }) {
  const dataKey = 'vocab.pendingSave', revisionKey = 'vocab.pendingRevision';
  let pending = null, revision = null;
  let saving = false, replacing = false, conflict = false;

  function checkpoint() {
    try {
      if (pending === null) {
        session.removeItem(dataKey);
        session.removeItem(revisionKey);
      } else {
        if (revision !== null) session.setItem(revisionKey, revision);
        session.setItem(dataKey, pending);
      }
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

  async function flush() {
    if (!pending || saving || replacing || conflict) return;
    saving = true;
    changed();
    try {
      while (pending) {
        const sent = pending;
        const response = await write(sent);
        if (!response?.ok) { conflict = response?.status === 412; break; }
        if (pending === sent) pending = null;
        checkpoint();
      }
    } finally {
      saving = false;
      changed();
    }
  }

  return {
    get pendingBackup() { return pending; },
    get status() {
      if (conflict) return 'conflict';
      if (saving || replacing) return 'saving';
      return pending ? 'pending' : 'saved';
    },
    async load() {
      pending = session.getItem(dataKey);
      if (pending !== null) {
        revision = session.getItem(revisionKey);
        return JSON.parse(pending);
      }
      const response = await request('/vocab.json', { cache: 'no-store' });
      if (!response.ok) throw new Error('Vocabulary file could not be loaded');
      revision = response.headers.get('ETag');
      return response.json();
    },
    save(entries, online) {
      pending = JSON.stringify(notebookDocument(entries));
      checkpoint();
      if (online) return flush();
      changed();
    },
    flush,
    async replace(entries) {
      if (pending || saving || replacing) throw new Error('Wait for the current changes to finish saving before importing.');
      const priorRevision = revision;
      replacing = true;
      changed();
      try {
        const response = await write(JSON.stringify(notebookDocument(entries)));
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
