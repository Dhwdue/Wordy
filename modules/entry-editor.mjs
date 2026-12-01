import { $, esc, segHTML } from './ui.mjs';
import { CATS, entryDraft, appendEntry, duplicateForDraft, findDup, mergeSentence } from './notebook.mjs';
import { fromCSV, uniqueCsvEntries } from './exchange.mjs';
import { parseAI } from './prompts.mjs';

// Manual additions, AI lookups and bulk fixes all go through the same editor and commit path.
export function createEntryEditor({ main, entries, ai, askAI, save, render, openChat }) {
  let draft = '', editing = null, pending = null, adding = false, error = '';
  const bulk = { text: '', active: false, items: [], done: 0, total: 0, message: '' };
  const blankEntry = phrase => entryDraft({ phrase, meaning: '', category: 'spoken', use: 3, note: '', example: '', example2: '' });

  async function lookup(text) {
    const j = parseAI(await askAI('entry', text, entries()));
    return { j, entry: entryDraft(j), dup: duplicateForDraft(j, entries()), typed: text, sentence: j.user_sentence };
  }

  async function add(manual = false) {
    const field = $('#add'), text = field.value.trim();
    if (!text || field.disabled || adding) return;
    if (manual || !ai.status.configured) {
      pending = { entry: blankEntry(text), typed: text, dup: findDup(text, entries()) };
      draft = ''; editing = null; error = ''; render();
      return main.querySelector('[data-f=meaning]')?.focus();
    }
    adding = true; error = ''; render();
    try {
      pending = await lookup(text);
      editing = null;
    } catch (err) { error = err.message; }
    draft = pending ? '' : text;
    adding = false; render();
  }

  async function bulkAdd(lines) {
    lines = lines.map(line => line.trim()).filter(Boolean);
    if (!lines.length || bulk.active) return;
    if (!ai.status.configured) {
      bulk.message = 'To look up a list of phrases, choose an AI provider above. A CSV with phrase and meaning columns works offline.';
      return render();
    }
    Object.assign(bulk, { text: '', active: true, items: [], done: 0, total: lines.length });
    for (const line of lines) {
      bulk.message = `${bulk.done + 1} / ${bulk.total} · ${line}`; render();
      try {
        const result = await lookup(line);
        if (result.dup) bulk.items.push({ line, status: 'dup', ...result });
        else {
          appendEntry(entries(), result.entry);
          await save();
          bulk.items.push({ line, status: 'added', entry: result.entry });
        }
      } catch (err) { bulk.items.push({ line, status: 'fail', error: err.message }); }
      bulk.done++;
    }
    bulk.active = false; bulk.message = ''; render();
  }

  async function retry(item, form) {
    if (bulk.active || item.busy) return;
    const text = form?.querySelector('[data-f=phrase]').value.trim() || item.line;
    item.busy = true; render();
    try {
      const result = await lookup(text);
      Object.assign(item, result, { error: '', status: result.dup ? 'dup' : 'fail', open: !result.dup });
    } catch (err) { item.error = err.message; }
    item.busy = false; render();
  }

  async function importCSV(text) {
    const imported = fromCSV(text, entries());
    if (!imported.entries.length) return bulkAdd(imported.lines);
    const fresh = uniqueCsvEntries(imported.entries, entries());
    if (!confirm(`Add ${fresh.length} entries from this CSV (${imported.entries.length - fresh.length} already in the list)?`)) return;
    entries().push(...fresh); await save();
    bulk.message = `Added ${fresh.length} from CSV.`; render();
  }

  function formHTML(e, mode, extra = {}) {
    const configured = ai.status.configured;
    const udots = [1, 2, 3, 4, 5].map(u => `<button type="button" class="udot ${u <= e.use ? 'on' : ''}" data-u="${u}" aria-label="${u} out of 5" aria-pressed="${u === e.use}">●</button>`).join('');
    const typed = extra.typed && extra.sentence && extra.sentence !== extra.typed ? `<div class="typed">you typed: ${esc(extra.typed)}</div>` : '';
    const dup = extra.dup ? `<div class="dup">Already in the list as <b>${esc(extra.dup.phrase)}</b> — ${esc(extra.dup.meaning)}</div>` : '';
    const exrow = (f, ph) => `<div class="exrow"><textarea class="field" data-f="${f}" rows="1" placeholder="${ph}">${esc(e[f])}</textarea>${configured ? `<button type="button" class="btn t" data-re="${f}" title="New example">↻</button>` : ''}</div>`;
    return `<div class="form glass" data-mode="${mode}" data-qi="${extra.qi ?? ''}">
      <div class="g">
        <input class="field ph" data-f="phrase" value="${esc(e.phrase)}" placeholder="phrase">
        <input class="field" data-f="meaning" value="${esc(e.meaning)}" placeholder="意思">
        <span role="group" aria-label="How common" title="how common">${udots}</span>
      </div>
      <div class="segrow">${segHTML('cat', CATS.map(c => [c.key, c.label]), e.category)}</div>
      ${exrow('ex1', 'example 1')}${typed}
      ${exrow('ex2', 'example 2')}
      <input class="field" data-f="note" value="${esc(e.note)}" placeholder="note (tone, caution) — optional" style="margin-top:10px;padding:5px 10px">
      ${dup}
      <div class="act">
        <button class="btn" data-a="save">${extra.dup ? 'Save anyway' : 'Save'}</button>
        <button class="btn q" data-a="cancel">${mode === 'new' ? 'Discard' : mode === 'bulk' ? 'Skip' : 'Cancel'}</button>
        ${mode === 'bulk' ? `<button class="btn q" data-q="retry" data-i="${extra.qi}" ${extra.busy ? 'disabled' : ''}>${extra.busy ? '…' : 'Ask again'}</button>` : ''}
        ${mode === 'edit' && configured ? '<button class="btn t" data-a="ask">Ask about this expression</button>' : ''}
        ${mode === 'edit' ? `<button class="btn t" data-a="delete" style="color:var(--bad)">Delete</button>` : ''}
        <div class="r">${mode === 'edit' ? `<label><input type="checkbox" data-f="flag" ${e.flag ? 'checked' : ''}> need work</label><label><input type="checkbox" data-f="star" ${e.star ? 'checked' : ''}> starred</label><span>${e.srs.hits} hit · ${e.srs.misses} miss${e.srs.due ? ' · due ' + e.srs.due : ''}</span>` : ''}</div>
      </div></div>`;
  }
  function readForm(root, e) {
    for (const el of root.querySelectorAll('[data-f]')) e[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value.trim();
    e.category = root.querySelector('.seg button.on').dataset.v;
    e.use = root.querySelectorAll('.udot.on').length || 3;
    return e;
  }

  async function regen(form, which, btn) {
    const e = { ex1: '', ex2: '' }; readForm(form, e);
    btn.disabled = true; btn.textContent = '…';
    try { form.querySelector(`[data-f=${which}]`).value = (await askAI('example', e)).trim().replace(/^["']|["']$/g, ''); }
    catch (err) { alert(err.message); }
    btn.disabled = false; btn.textContent = '↻';
  }

  function bulkRows() {
    if (!bulk.items.length) return '';
    const need = bulk.items.map((it, i) => ({ it, i })).filter(({ it }) => it.open || it.status === 'fail' || it.status === 'dup');
    const inCount = bulk.items.filter(x => x.status === 'added' || x.status === 'merged').length;
    const rows = need.sort((a, b) => (a.it.status === 'fail' ? 0 : 1) - (b.it.status === 'fail' ? 0 : 1) || a.i - b.i).map(({ it, i }) => {
      if (it.open) return `<div class="queue-row"><div style="grid-column:1/-1">${formHTML(it.entry || blankEntry(it.line), 'bulk', { typed: it.line, qi: i, busy: it.busy })}</div></div>`;
      if (it.status === 'fail') return `<div class="queue-row err"><span><span class="raw">${esc(it.line)}</span> <span class="muted">${esc(it.error || 'no reply')}</span></span>
        <span class="st"><button class="btn t" data-q="fix" data-i="${i}">Fix</button><button class="btn t" data-q="retry" data-i="${i}" ${it.busy ? 'disabled' : ''}>${it.busy ? '…' : 'Ask again'}</button><button class="btn t" data-q="skip" data-i="${i}">Skip</button></span></div>`;
      const sentence = (it.j?.user_sentence || '').trim();
      return `<div class="queue-row"><span><span class="ph">${esc(it.dup.phrase)}</span> <span class="zh">${esc(it.dup.meaning)}</span> <span class="muted">already in the list</span>
        <div class="muted" style="font-size:12.5px">${sentence ? 'would add: ' + esc(sentence) : 'nothing new in this line'}</div></span>
        <span class="st">${sentence ? `<button class="btn t" data-q="merge" data-i="${i}">Merge</button>` : ''}<button class="btn t" data-q="skip" data-i="${i}">Skip</button></span></div>`;
    }).join('');
    const summary = bulk.active ? '' : `<p class="muted" style="margin:10px 2px 0">${inCount} saved${need.length ? ` · ${need.length} need you` : ''}</p>`;
    return (rows ? `<div class="pane glass" style="margin-top:12px;max-width:860px">${rows}</div>` : '') + summary;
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
  main.addEventListener('click', async ev => {
    const t = ev.target, b = t.closest('button'), form = t.closest('.form');
    if (t.closest('[data-say], .seg')) return;
    if (b?.id === 'addbtn' || b?.id === 'add-manual') return add(b.id === 'add-manual');
    if (b?.id === 'bulkgo') return bulkAdd($('#bulk').value.split('\n'));
    if (b?.dataset.q) {
      const item = bulk.items[+b.dataset.i];
      if (!item) return;
      if (b.dataset.q === 'retry') return retry(item, form);
      if (b.dataset.q === 'fix') { item.open = true; item.entry ||= blankEntry(item.line); }
      if (b.dataset.q === 'skip') { item.open = false; item.status = 'skipped'; }
      if (b.dataset.q === 'merge') {
        if (mergeSentence(item.dup, item.j)) { await save(); item.status = 'merged'; item.entry = item.dup; }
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
    const mode = form.dataset.mode, item = mode === 'bulk' ? bulk.items[+form.dataset.qi] : null;
    const entry = item ? item.entry : mode === 'new' ? pending.entry : entries().find(e => e.id === editing);
    if (b.dataset.a === 'ask') return openChat(entry.id);
    if (b.dataset.a === 'cancel' && item) { item.open = false; item.status = 'skipped'; return render(); }
    if (b.dataset.a === 'save') {
      const updated = readForm(form, { ...entry });
      if (!updated.phrase || !updated.meaning) return alert('Enter a phrase and a meaning before saving.');
      b.disabled = true;
      Object.assign(entry, updated);
      if (mode !== 'edit') appendEntry(entries(), entry);
      await save();
      if (item) { item.open = false; item.status = 'added'; return render(); }
    }
    if (b.dataset.a === 'delete') {
      if (!confirm('Delete "' + entry.phrase + '"?')) return;
      const list = entries();
      list.splice(list.indexOf(entry), 1);
      await save();
    }
    pending = null; editing = null; render();
  });

  return {
    get editingId() { return editing; },
    get hasDraft() { return !!(pending || editing); },
    get adding() { return adding; },
    get busy() { return adding || bulk.active || bulk.items.some(item => item.busy); },
    edit(id) { editing = id; if (id !== null) pending = null; },
    cancel() { editing = null; pending = null; },
    reset() { editing = null; pending = null; bulk.items = []; },
    editHTML(entry) { return formHTML(entry, 'edit'); },
    addHTML(expand, studyBusy) {
      const blocked = adding || studyBusy;
      return `<div class="top add-row">${expand}<input id="add" class="field" aria-label="Word or phrase to add" value="${esc(draft)}" placeholder="${!ai.status.configured ? 'Add a word or phrase' : 'Add a word or phrase, with an example if you have one'}" ${blocked ? 'disabled' : ''}><button class="btn" id="addbtn" ${blocked ? 'disabled' : ''}>${blocked ? 'Thinking…' : 'Add'}</button></div>
      ${error ? `<div class="err">${esc(error)} <button class="btn q" id="add-manual">Enter meaning myself</button></div>` : ''}
      ${pending ? formHTML(pending.entry, 'new', pending) : ''}`;
    },
    bulkHTML() {
      return `<h2>Add many</h2>
        <div class="bulkbox glass">
          <textarea class="field" id="bulk" rows="6" placeholder="one per line — a phrase, or phrase, the sentence you saw it in" ${bulk.active ? 'disabled' : ''}>${esc(bulk.text || '')}</textarea>
    <div class="row-btns" style="margin-top:10px;align-items:center">
      <button class="btn" id="bulkgo" ${bulk.active ? 'disabled' : ''}>${bulk.active ? `Adding ${bulk.done + 1} / ${bulk.total}` : 'Add all'}</button>
      <label class="btn q file-pick">Import CSV<input type="file" id="bulkcsv" accept=".csv,.txt" aria-label="Import CSV"></label>
      <span class="muted" id="bulkstat">${esc(bulk.message || '')}</span></div>
  </div>
        ${bulkRows()}`;
    },
  };
}
