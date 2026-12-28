import { $, esc, segHTML } from './ui.mjs';
import { CATS, entryDraft, appendEntry, duplicateForDraft, findDup, mergeSentence } from './notebook.mjs';
import { fromCSV, uniqueCsvEntries } from './exchange.mjs';
import { parseAI } from './prompts.mjs';
import { meaningEditor, loadUsage } from './usage.mjs';

// Manual additions, AI lookups and bulk fixes all go through the same editor and commit path.
export function createEntryEditor({ main, entries, ai, askAI, save, render, onApproved, openChat, onRemoved }) {
  let draft = '', editing = null, pending = null, activeLookup = null, error = '';
  const newBatch = (total = 0) => ({ text: '', active: total > 0, items: [], done: 0, total, message: '' });
  let bulk = newBatch();
  const blankEntry = phrase => entryDraft({ phrase, meaning: '', category: 'spoken', use: 3, note: '', example: '', example2: '' });

  async function lookup(text, notebook) {
    const j = parseAI(await askAI('entry', text, notebook));
    return { j, entry: entryDraft(j), dup: duplicateForDraft(j, notebook), typed: text, sentence: j.user_sentence };
  }

  async function add(manual = false) {
    const field = $('#add'), text = field.value.trim();
    if (!text || field.disabled || activeLookup) return;
    if (manual || !ai.status.configured) {
      pending = { entry: blankEntry(text), typed: text, dup: findDup(text, entries()) };
      draft = ''; editing = null; error = ''; render();
      return main.querySelector('[data-f=meaning]')?.focus();
    }
    const request = activeLookup = lookup(text, entries());
    error = ''; render();
    try {
      const found = await request;
      if (activeLookup !== request) return;
      pending = found; editing = null;
    } catch (err) {
      if (activeLookup !== request) return;
      error = err.message;
    }
    draft = pending ? '' : text;
    activeLookup = null; render();
  }

  async function bulkAdd(lines) {
    lines = lines.map(line => line.trim()).filter(Boolean);
    if (!lines.length || bulk.active) return;
    if (!ai.status.configured) {
      bulk.message = 'To look up a list of phrases, choose an AI provider above. A CSV with phrase and meaning columns works offline.';
      return render();
    }
    const notebook = entries();
    const batch = bulk = newBatch(lines.length);
    for (const line of lines) {
      batch.message = `${batch.done + 1} / ${batch.total}\u2002${line}`; render();
      try {
        const result = await lookup(line, notebook);
        if (bulk !== batch) return; // A backup replaced the notebook while the lookup ran.
        if (result.dup) batch.items.push({ line, status: 'dup', ...result });
        else {
          appendEntry(notebook, result.entry);
          await save();
          batch.items.push({ line, status: 'added', entry: result.entry });
        }
      } catch (err) { batch.items.push({ line, status: 'fail', error: err.message }); }
      if (bulk !== batch) return;
      batch.done++;
    }
    batch.active = false; batch.message = ''; render();
  }

  async function retry(item, form, button) {
    if (bulk.active || item.busy) return;
    const batch = bulk;
    const fields = form && readForm(form);
    const text = fields?.phrase || item.line;
    item.busy = true;
    button.disabled = true; button.textContent = '…';
    let result, error;
    try { result = await lookup(text, entries()); } catch (err) { error = err.message; }
    item.busy = false;
    if (bulk !== batch || ['skipped', 'added', 'merged'].includes(item.status)) return;
    if (form && !stillEditing(form, fields)) {
      // Keep edits made after the retry started, including a replacement form's contents.
      const retryButton = main.querySelector(`[data-q="retry"][data-i="${bulk.items.indexOf(item)}"]`);
      if (retryButton) { retryButton.disabled = false; retryButton.textContent = 'Ask again'; }
      return;
    }
    if (!result) item.error = error || 'No reply';
    else Object.assign(item, result, { error: '', status: result.dup ? 'dup' : 'fail', open: !result.dup });
    render();
  }

  async function importCSV(text) {
    const imported = fromCSV(text, entries());
    if (!imported.entries.length) return bulkAdd(imported.lines);
    const fresh = uniqueCsvEntries(imported.entries, entries());
    if (!confirm(`Add ${fresh.length} entries from this CSV (${imported.entries.length - fresh.length} already in the list)?`)) return;
    entries().push(...fresh); await save();
    bulk.message = `Added ${fresh.length} from CSV.`; render();
  }

  function remove(id) {
    const list = entries();
    const index = list.findIndex(e => e.id === id);
    if (index < 0) return;
    const entry = list[index];
    if (!confirm(`Delete “${entry.phrase}” from your notebook?\n\n${entry.meaning}`)) return;
    list.splice(index, 1);
    if (editing === id) editing = null;
    // A row can be deleted while an unrelated edit is still open.
    const draftForm = (pending || editing) && main.querySelector('.form');
    if (pending?.dup === entry) pending.dup = findDup(pending.entry.phrase, list);
    onRemoved(id);
    void save();
    render();
    if (draftForm) {
      const replacement = main.querySelector('.form');
      if (replacement) {
        draftForm.querySelector('.dup')?.remove();
        const duplicate = replacement.querySelector('.dup');
        if (duplicate) draftForm.querySelector('.act').before(duplicate);
        draftForm.querySelector('[data-a=save]').textContent = replacement.querySelector('[data-a=save]').textContent;
        replacement.replaceWith(draftForm);
      }
    }
  }

  function formHTML(e, mode, extra = {}) {
    const configured = ai.status.configured;
    const { fields, extras } = meaningEditor(e, configured);
    const udots = [1, 2, 3, 4, 5].map(u => `<button type="button" class="udot ${u <= e.use ? 'on' : ''}" data-u="${u}" aria-label="${u} out of 5" aria-pressed="${u === e.use}">●</button>`).join('');
    const typed = extra.typed && extra.sentence && extra.sentence !== extra.typed ? `<div class="typed">you typed: ${esc(extra.typed)}</div>` : '';
    const dup = extra.dup ? `<div class="dup"><span>Already saved</span><b>${esc(extra.dup.phrase)}</b><span>${esc(extra.dup.meaning)}</span></div>` : '';
    const exrow = (f, ph) => `<div class="exrow"><textarea class="field" data-f="${f}" rows="1" placeholder="${ph}">${esc(e[f])}</textarea>${configured ? `<button type="button" class="btn t" data-re="${f}" title="New example">↻</button>` : ''}</div>`;
    return `<div class="form glass" data-mode="${mode}" data-qi="${extra.qi ?? ''}">
      <div class="g">
        <input class="field ph" data-f="phrase" value="${esc(e.phrase)}" placeholder="phrase">
        ${fields}
        <span role="group" aria-label="How common" title="how common">${udots}</span>
      </div>
      <div class="segrow">${segHTML('cat', CATS.map(c => [c.key, c.label]), e.category)}</div>
      ${exrow('ex1', 'example 1')}${typed}
      ${exrow('ex2', 'example 2')}
      <div class="usage-extra">${extras}</div>
      ${dup}
      <div class="act">
        <button class="btn" data-a="save">${extra.dup ? 'Save separately' : 'Save'}</button>
        <button class="btn q" data-a="cancel">${mode === 'new' ? 'Discard' : mode === 'bulk' ? 'Skip' : 'Cancel'}</button>
        ${mode === 'bulk' ? `<button class="btn q" data-q="retry" data-i="${extra.qi}" ${extra.busy ? 'disabled' : ''}>${extra.busy ? '…' : 'Ask again'}</button>` : ''}
        ${mode === 'edit' && configured ? '<button class="btn t" data-a="ask">Ask</button>' : ''}
        ${mode === 'edit' ? `<button class="btn t danger" data-a="delete">Delete</button>` : ''}
        <div class="r">${mode === 'edit' ? `<label><input type="checkbox" data-f="flag" ${e.flag ? 'checked' : ''}> need work</label><label><input type="checkbox" data-f="star" ${e.star ? 'checked' : ''}> starred</label>${e.srs.due ? `<span>due ${esc(e.srs.due)}</span>` : ''}` : ''}</div>
      </div></div>`;
  }
  function readForm(root, savedUsage) {
    const e = {};
    for (const el of root.querySelectorAll('[data-f]')) e[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value.trim();
    e.category = root.querySelector('.seg button.on').dataset.v;
    e.use = root.querySelectorAll('.udot.on').length || 3;
    for (const field of root.querySelectorAll('[data-usage]')) {
      e.usage ||= { ...savedUsage };
      const value = field.value.trim();
      if (value) e.usage[field.dataset.usage] = value;
      else delete e.usage[field.dataset.usage];
    }
    return e;
  }

  function stillEditing(form, original) {
    if (!form.isConnected) return false;
    return JSON.stringify(readForm(form)) === JSON.stringify(original);
  }

  async function regen(form, which, btn) {
    const fields = readForm(form);
    const field = form.querySelector(`[data-f=${which}]`);
    const initial = field.value;
    btn.disabled = true; btn.textContent = '…';
    try {
      const sentence = await askAI('example', fields);
      if (field.value === initial && stillEditing(form, fields))
        field.value = sentence.trim().replace(/^["']|["']$/g, '');
    } catch (err) {
      if (form.isConnected) alert(err.message);
    } finally {
      btn.disabled = false; btn.textContent = '↻';
    }
  }

  function bulkRows() {
    if (!bulk.items.length) return '';
    const need = bulk.items.map((it, i) => ({ it, i })).filter(({ it }) => it.open || it.status === 'fail' || it.status === 'dup');
    const inCount = bulk.items.filter(x => x.status === 'added' || x.status === 'merged').length;
    const rows = need.sort((a, b) => (a.it.status === 'fail' ? 0 : 1) - (b.it.status === 'fail' ? 0 : 1) || a.i - b.i).map(({ it, i }) => {
      if (it.open) return `<div class="queue-row"><div class="queue-edit">${formHTML(it.entry || blankEntry(it.line), 'bulk', { typed: it.line, qi: i, busy: it.busy })}</div></div>`;
      if (it.status === 'fail') return `<div class="queue-row err"><span><span class="raw">${esc(it.line)}</span> <span class="muted">${esc(it.error || 'no reply')}</span></span>
        <span class="st"><button class="btn t" data-q="fix" data-i="${i}">Fix</button><button class="btn t" data-q="retry" data-i="${i}" ${it.busy ? 'disabled' : ''}>${it.busy ? '…' : 'Ask again'}</button><button class="btn t" data-q="skip" data-i="${i}">Skip</button></span></div>`;
      const sentence = (it.j?.user_sentence || '').trim();
      return `<div class="queue-row"><span><span class="ph">${esc(it.dup.phrase)}</span> <span class="zh">${esc(it.dup.meaning)}</span> <span class="muted">already in the list</span>
        <div class="muted fine">${sentence ? 'would add: ' + esc(sentence) : 'nothing new in this line'}</div></span>
        <span class="st">${sentence ? `<button class="btn t" data-q="merge" data-i="${i}">Merge</button>` : ''}<button class="btn t" data-q="skip" data-i="${i}">Skip</button></span></div>`;
    }).join('');
    const summary = bulk.active ? '' : `<p class="muted queue-summary">${inCount} saved${need.length ? `, ${need.length} need review` : ''}</p>`;
    return (rows ? `<div class="queue-list glass">${rows}</div>` : '') + summary;
  }

  main.addEventListener('input', ({ target }) => {
    if (target.id === 'add') draft = target.value;
    if (target.id === 'bulk') bulk.text = target.value;
  });
  main.addEventListener('change', async ({ target }) => {
    if (target.id === 'bulkcsv' && target.files[0]) await importCSV(await target.files[0].text());
  });
  main.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && ev.target.id === 'add') {
      ev.preventDefault();
      void add();
    }
  });
  main.addEventListener('dblclick', ({ target }) => {
    if (!target.matches('.form, .segrow, .g, .exrow, .act')) return;
    target.closest('.form[data-mode="edit"]')?.querySelector('[data-a="cancel"]').click();
  });
  main.addEventListener('click', async ev => {
    const t = ev.target, b = t.closest('button'), form = t.closest('.form');
    if (t.closest('[data-say], .seg')) return;
    if (b?.id === 'addbtn' || b?.id === 'add-manual') return add(b.id === 'add-manual');
    if (b?.id === 'bulkgo') return bulkAdd($('#bulk').value.split('\n'));
    if (b?.dataset.q) {
      const item = bulk.items[+b.dataset.i];
      if (!item) return;
      if (b.dataset.q === 'retry') return retry(item, form, b);
      if (b.dataset.q === 'fix') { item.open = true; item.entry ||= blankEntry(item.line); }
      if (b.dataset.q === 'skip') { item.open = false; item.status = 'skipped'; }
      if (b.dataset.q === 'merge') {
        if (mergeSentence(item.dup, item.j)) { item.status = 'merged'; item.entry = item.dup; await save(); }
        else item.status = 'skipped';
      }
      return render();
    }
    if (!form) return;
    if (t.matches('.udot')) {
      form.querySelectorAll('.udot').forEach(dot => {
        dot.classList.toggle('on', +dot.dataset.u <= +t.dataset.u);
        dot.setAttribute('aria-pressed', String(dot === t));
      });
      return;
    }
    if (b?.dataset.re) return regen(form, b.dataset.re, b);
    if (!b?.dataset.a) return;
    if (b.dataset.a === 'usage') {
      const fields = readForm(form);
      if (!fields.phrase) return alert('Enter a phrase first.');
      return loadUsage(b, fields, askAI, { stillEditing: () => stillEditing(form, fields) });
    }
    const mode = form.dataset.mode, item = mode === 'bulk' ? bulk.items[+form.dataset.qi] : null;
    const entry = item ? item.entry : (mode === 'new' || mode === 'inbox') ? pending.entry : entries().find(e => e.id === editing);
    if (b.dataset.a === 'ask') return openChat(entry.id);
    if (b.dataset.a === 'cancel' && item) { item.open = false; item.status = 'skipped'; return render(); }
    if (b.dataset.a === 'save') {
      const updated = readForm(form, entry.usage);
      if (!updated.phrase || !updated.meaning) return alert('Enter a phrase and a meaning before saving.');
      b.disabled = true;
      Object.assign(entry, updated);
      if (updated.usage && !Object.keys(updated.usage).length) delete entry.usage;
      if (mode !== 'edit') appendEntry(entries(), entry);
      if (mode === 'inbox') onApproved(pending.inbox);
      if (item) { item.open = false; item.status = 'added'; }
      else { pending = null; editing = null; }
      await save();
      if (form.isConnected) render();
      return;
    }
    if (b.dataset.a === 'delete') return remove(entry.id);
    pending = null; editing = null; render();
  });

  return {
    remove,
    get editingId() { return editing; },
    get hasDraft() { return !!(pending || editing); },
    get adding() { return !!activeLookup; },
    get busy() { return !!activeLookup || bulk.active || bulk.items.some(item => item.busy); },
    edit(id) { activeLookup = null; editing = id; if (id !== null) pending = null; },
    cancel() { activeLookup = null; editing = null; pending = null; },
    reset() {
      activeLookup = null; editing = null; pending = null; draft = ''; error = '';
      bulk = newBatch();
    },
    lookup, blankEntry,
    duplicate(item) { return findDup(item.entry.phrase, entries()); },
    get reviewing() { return pending?.inbox ?? null; },
    review(item) { activeLookup = null; editing = null; pending = { inbox: item, entry: item.entry }; },
    inboxHTML(item) { return formHTML(item.entry, 'inbox', { ...item, dup: this.duplicate(item) }); },
    editHTML(entry) { return formHTML(entry, 'edit'); },
    addHTML(expand, studyBusy) {
      const blocked = !!activeLookup || studyBusy;
      return `<div class="top add-row">${expand}<input id="add" class="field" aria-label="Word or phrase to add" value="${esc(draft)}" placeholder="${!ai.status.configured ? 'Add a word or phrase' : 'Add a word or phrase, with an example if you have one'}" ${blocked ? 'disabled' : ''}><button class="btn" id="addbtn" ${blocked ? 'disabled' : ''}>${blocked ? 'Thinking…' : 'Add'}</button></div>
      ${error ? `<div class="err">${esc(error)} <button class="btn q" id="add-manual">Enter meaning myself</button></div>` : ''}
      ${pending ? formHTML(pending.entry, 'new', pending) : ''}`;
    },
    bulkHTML() {
      return `<h2>Add many</h2>
        <div class="bulkbox glass">
          <textarea class="field" id="bulk" rows="6" placeholder="one per line — a phrase, or phrase, the sentence you saw it in" ${bulk.active ? 'disabled' : ''}>${esc(bulk.text || '')}</textarea>
    <div class="row-btns">
      <button class="btn" id="bulkgo" ${bulk.active ? 'disabled' : ''}>${bulk.active ? `Adding ${bulk.done + 1} / ${bulk.total}` : 'Add all'}</button>
      <label class="btn q file-pick">Import CSV<input type="file" id="bulkcsv" accept=".csv,.txt" aria-label="Import CSV"></label>
      <span class="muted" id="bulkstat">${esc(bulk.message || '')}</span></div>
  </div>
        ${bulkRows()}`;
    },
  };
}
