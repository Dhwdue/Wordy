import { $, esc, dots, GEAR, CHEV, bold, placeThumbs } from './ui.mjs';
import { spk } from './speech.mjs';
import { CATS, label, meaningLines, today } from './notebook.mjs';
import { drawReview, isDue } from './study.mjs';

function matchesScope(entry, { kind, cat }, day) {
  if (kind === 'cat') return entry.category === cat;
  if (kind === 'flag') return entry.flag;
  if (kind === 'star') return entry.star;
  if (kind === 'due') return isDue(entry, day);
  return true;
}

export function visibleEntries(entries, { scope, query, sortKey, sortDir }, day = today()) {
  const needle = query.toLowerCase();
  const rows = entries.filter(e => matchesScope(e, scope, day) && (!needle ||
    [e.phrase, e.meaning, e.ex1, e.ex2, e.note, e.usage?.equivalent, e.usage?.tone].join(' ').toLowerCase().includes(needle)));
  const direction = sortDir === 'asc' ? 1 : -1;
  const categoryIndex = e => CATS.findIndex(c => c.key === e.category);
  rows.sort((a, b) => {
    let value;
    switch (sortKey) {
      case 'phrase': value = a.phrase.localeCompare(b.phrase); break;
      case 'use': value = a.use - b.use; break;
      case 'cat': value = categoryIndex(a) - categoryIndex(b); break;
      case 'weak': value = a.srs.misses - b.srs.misses; break;
      default: value = a.id - b.id;
    }
    return value * direction || b.id - a.id;
  });
  return rows;
}

// The notebook owns entries and persisted preferences. Selection, sorting and the current
// review page belong to this view and can be discarded when a backup replaces the notebook.
export function createLedger(notebook, { editor, persist, render, selectionChanged, askAbout, canAsk }) {
  const main = $('#main');
  const list = { scope: { kind: 'all' }, query: '', sortKey: 'new', sortDir: 'desc', selected: null };
  const review = { ids: [], i: 0, dirty: true };

  function rowsHTML(rows, inbox = false) {
    if (!rows.length) return `<p class="muted empty-list">Nothing here${list.query ? ' for "' + esc(list.query) + '"' : ''}.</p>`;
    const ex = inbox || notebook.showEx;
    const th = (key, name) => {
      if (inbox) return `<th class="${key}">${name}</th>`;
      const active = list.sortKey === key;
      const direction = list.sortDir === 'asc' ? 'ascending' : 'descending';
      const arrow = active ? `<span class="arr" aria-hidden="true">${list.sortDir === 'asc' ? '▲' : '▼'}</span>` : '';
      return `<th data-sort="${key}"${active ? ` aria-sort="${direction}"` : ''}><button type="button">${name}${arrow}</button></th>`;
    };
    let h = `<table class="${ex ? '' : 'compact'}">
      <tr>${th('phrase', 'Phrase')}<th class="meaning">Meaning</th><th class="exc">Examples</th>${th('cat', 'Category')}${inbox ? '<th class="decision">Actions</th>' : th('use', 'Use')}</tr>`;
    for (const row of rows) {
      const e = inbox ? row.entry : row;
      if (!inbox && editor.editingId === e.id) { h += `<tr><td colspan="${ex ? 5 : 4}" class="editing-cell">${editor.editHTML(e)}</td></tr>`; continue; }
      const { primary, secondary } = meaningLines(e);
      const ph = inbox ? `<button class="draft-phrase" aria-expanded="${editor.reviewing === row}">${esc(e.phrase)}</button>` : (e.flag ? `<mark>${esc(e.phrase)}</mark>` : esc(e.phrase)) + (e.star ? ' <span class="star on">★</span>' : '') + spk(e.phrase);
      const duplicate = inbox && editor.duplicate(row);
      const attrs = inbox ? 'class="row draft-row" data-draft="' + row.id + '"' :
        `class="row ${list.selected === e.id ? 'sel' : ''}" data-id="${e.id}"`;
      h += `<tr ${attrs}><td class="ph">${ph}${inbox && row.error ? '<div class="note">Lookup failed</div>' : duplicate ? '<div class="note">Already saved</div>' : ''}</td>
        <td lang="zh-CN">${inbox && row.waiting ? 'Looking up…' : esc(primary)}${secondary ? `<div class="note" title="${esc(secondary)}">${esc(secondary)}</div>` : ''}</td>
        <td class="exc"><div>${esc(e.ex1)}</div>${e.ex2 ? `<div>${esc(e.ex2)}</div>` : ''}</td><td class="cat">${inbox && row.waiting ? '' : label(e.category)}</td>`;
      if (inbox) {
        const approve = !row.waiting && e.meaning && !duplicate;
        h += `<td class="decision">
          <button class="accept" data-inbox="approve" aria-label="Approve ${esc(e.phrase)}" title="${approve ? 'Approve and add to All' : 'Open this draft to review it first'}" ${approve ? '' : 'disabled'}>✓</button>
          <button class="reject" data-inbox="reject" aria-label="Reject ${esc(e.phrase)}" title="Reject draft">×</button></td></tr>`;
        if (editor.reviewing === row) h += `<tr><td colspan="5" class="editing-cell">${row.error ? `<p class="err">${esc(row.error)} <button class="btn q" data-inbox="retry" data-draft="${row.id}">Retry</button></p>` : ''}${editor.inboxHTML(row)}</td></tr>`;
        continue;
      }
      h += `<td aria-label="Usage frequency ${e.use} out of 5"><div class="row-use">${dots(e.use)}<button class="row-more" aria-label="More actions for ${esc(e.phrase)}" aria-haspopup="menu" title="More actions">•••</button></div></td></tr>`;
    }
    return h + '</table>';
  }

  function syncReview(fresh = false) {
    const r = review;
    if (!fresh && !r.dirty) return;
    const batch = drawReview(notebook.entries, notebook.reviewHistory, fresh ? [] : r.ids, notebook.settings.reviewCount);
    r.ids = batch.ids;
    notebook.reviewHistory = batch.history;
    r.dirty = false;
    persist('reviewHistory', batch.history);
    if (fresh || r.i >= r.ids.length) r.i = 0;
  }
  function reviewHTML() {
    syncReview();
    const e = notebook.entries.find(x => x.id === review.ids[review.i]); if (!e) return '';
    const ex = e.ex1 || e.ex2;
    const sentence = bold(ex, e.phrase) || `<b>${esc(e.phrase)}</b>${ex ? ' — ' + esc(ex) : ''}`;
    const other = e.ex1 && e.ex2 ? `<span>${esc(e.ex2)}</span>` : '';
    const position = review.i + 1, count = review.ids.length;
    return `<button class="story-nav" data-nav="-1" title="Previous card (←)" aria-label="Previous card">${CHEV('l')}</button>
      <div class="story-text" data-edit><div class="s">${sentence}<span class="story-speaker">${spk(ex || e.phrase)}</span></div>
      <div class="m"><span>${esc(meaningLines(e).primary)}</span>${other}</div></div>
      <button class="story-nav" data-nav="1" title="Next card (→), currently ${position} of ${count}" aria-label="Next card, currently ${position} of ${count}">
        <span class="story-count" aria-hidden="true">${position} / ${count}</span>
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <circle class="timer-track" cx="16" cy="16" r="13.5"/>
          <circle class="timer-arc" cx="16" cy="16" r="13.5" pathLength="100" transform="rotate(-90 16 16)"/>
          <path d="m14 11 5 5-5 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
        </svg></button>`;
  }
  function renderReview() {
    const card = $('#review');
    if (card) {
      const focused = card.querySelector('[data-nav]:focus-visible')?.dataset.nav;
      card.innerHTML = reviewHTML();
      card.dataset.id = review.ids[review.i] || '';
      if (focused) card.querySelector(`[data-nav="${focused}"]`)?.focus({ preventScroll: true });
    }
  }
  function stepReview(d) {
    if (!$('#review')) return;
    const r = review, n = r.ids.length;
    if (!n) return;
    if (d > 0 && r.i === n - 1) syncReview(true);
    else r.i = (r.i + d + n) % n;
    renderReview();
  }
  main.addEventListener('animationend', ev => {
    if (ev.animationName === 'review-timer' && !document.hidden) stepReview(1);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) renderReview();
  });

  function html(expand, studyBusy) {
    const rows = visibleEntries(notebook.entries, list);
    const empty = !notebook.entries.length;
    const card = empty ? '' : reviewHTML();
    return `${editor.addHTML(expand, studyBusy)}
    ${empty ? '<p class="muted">Add your first phrase above. You can enter the meaning yourself or connect AI in Settings.</p>'  : `
    <div class="story glass" id="review" data-id="${review.ids[review.i]}">${card}</div>
    <div class="tools"><input id="q" class="field" aria-label="Search your notebook" placeholder="Search English or 中文" value="${esc(list.query)}">
      <label><input type="checkbox" id="showex" ${notebook.showEx ? 'checked' : ''}> examples</label>
      <select class="pop" id="sort" aria-label="Sort notebook"><option value="new" ${list.sortKey === 'new' ? 'selected' : ''}>Newest</option><option value="weak" ${list.sortKey === 'weak' ? 'selected' : ''}>Most missed</option><option value="phrase" ${list.sortKey === 'phrase' ? 'selected' : ''}>A–Z</option><option value="use" ${list.sortKey === 'use' ? 'selected' : ''}>Most common</option></select>
      <span id="count">${rows.length} shown</span></div>
    <div id="rows">${rowsHTML(rows)}</div>`}`;
  }

  function sidebarHTML(view, bridged) {
    const on = (k, c) => list.scope.kind === k && (k !== 'cat' || list.scope.cat === c) && view === 'ledger' ? 'on' : '';
    const day = today();
    const nav = (kind, cat, text, tip) => {
      const count = notebook.entries.filter(e => matchesScope(e, { kind, cat }, day)).length;
      const selected = on(kind, cat);
      return `<button class="nav ${selected}" ${selected ? 'aria-current="page"' : ''} data-k="${kind}" data-c="${cat || ''}"${tip ? ` title="${tip}"` : ''}><span>${text}</span><span>${count}</span></button>`;
    };
    return `<div class="sh"><h1 class="brand"><img src="${$('link[rel=icon]').href}" alt="">Wordy</h1><span><button class="ic ${view === 'settings' ? 'on' : ''}" id="gear" title="Settings">${GEAR}</button><button class="ic" id="collapse" title="Hide sidebar">${CHEV('l')}</button></span></div>
    ${nav('all', '', 'All')}
    ${CATS.map(c => nav('cat', c.key, c.label)).join('')}
    ${notebook.inbox ? `<div class="inbox-rule"></div><button id="inbox" class="nav ${view === 'inbox' ? 'on' : ''}" ${view === 'inbox' ? 'aria-current="page"' : ''}><span><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M2 11l3-7h10l3 7v5H2Z"/><path d="M2 11h5l1.3 2h3.4l1.3-2h5"/></svg> Inbox</span><span id="inbox-count">${notebook.inbox.length}</span></button>` : ''}
    <span class="lbl">Study</span>
    ${nav('flag', '', '<mark>Need work</mark>', 'Missed twice or more')}
    ${nav('star', '', '<span class="star on">★</span> Starred', 'Words you starred to drill again')}
    ${nav('due', '', 'Due today', 'What the review schedule says to redo today')}
    <button class="btn wide" id="learnbtn" ${notebook.entries.length < 2 ? 'disabled' : ''}>Learn</button>
    <button class="btn wide" id="quizbtn" ${notebook.entries.length < 2 ? 'disabled' : ''}>Quiz</button>
    <button type="button" id="conn" aria-label="AI connection settings"></button>
    <button class="btn q" id="quit" type="button" ${bridged ? '' : 'hidden'}>Quit</button>`;
  }

  function redrawRows() {
    const root = $('#rows');
    if (!root) return;
    const rows = visibleEntries(notebook.entries, list);
    root.innerHTML = rowsHTML(rows);
    $('#count').textContent = rows.length + ' shown';
    placeThumbs(root);
  }

  function select(id) {
    list.selected = id;
    main.querySelectorAll('#rows tr.row').forEach(row => row.classList.toggle('sel', +row.dataset.id === id));
    selectionChanged();
  }

  function editRow(id) {
    editor.edit(id);
    list.selected = null;
    render();
  }

  function openRowMenu(row, x, y) {
    const id = Number(row.dataset.id);
    const trigger = row.querySelector('.row-more');
    const menu = document.createElement('div');
    menu.className = 'row-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', trigger.getAttribute('aria-label'));
    menu.innerHTML = `<button role="menuitem" data-action="edit" ${editor.hasDraft ? 'disabled' : ''}>Edit</button>
      ${canAsk() ? '<button role="menuitem" data-action="ask">Ask about this expression</button>' : ''}
      <button role="menuitem" data-action="delete">Delete…</button>`;
    main.append(menu);
    trigger.setAttribute('aria-expanded', 'true');
    menu.style.left = Math.max(6, Math.min(x, innerWidth - menu.offsetWidth - 6)) + 'px';
    menu.style.top = Math.max(6, Math.min(y, innerHeight - menu.offsetHeight - 6)) + 'px';
    const items = [...menu.querySelectorAll('button:enabled')];
    function close(restoreFocus = false) {
      trigger.setAttribute('aria-expanded', 'false');
      menu.remove();
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('blur', dismiss);
      if (restoreFocus) trigger.focus({ preventScroll: true });
    }
    function dismiss() { close(); }
    function outside(event) { if (!menu.contains(event.target)) close(); }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    window.addEventListener('blur', dismiss);
    menu.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Escape' || event.key === 'Tab') return close(true);
      if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement);
      items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
    });
    menu.addEventListener('click', event => {
      event.stopPropagation();
      const action = event.target.dataset.action;
      if (!action) return;
      close(true);
      if (action === 'delete') editor.remove(id);
      if (action === 'edit') editRow(id);
      if (action === 'ask') askAbout(id);
    });
    items[0].focus({ preventScroll: true });
  }

  main.addEventListener('contextmenu', event => {
    const row = event.target.closest('#rows tr.row');
    if (!row) return;
    event.preventDefault();
    openRowMenu(row, event.clientX, event.clientY);
  });

  main.addEventListener('click', ev => {
    const t = ev.target;
    if (!$('#add') || t.closest('.form, .seg, [data-say], #addbtn, #add-manual, #expand')) return;
    const th = t.closest('th[data-sort]');
    if (th) {
      const key = th.dataset.sort;
      list.sortDir = list.sortKey === key ? (list.sortDir === 'asc' ? 'desc' : 'asc') : (key === 'use' ? 'desc' : 'asc');
      list.sortKey = key;
      $('#sort').value = ['phrase', 'use'].includes(key) ? key : 'new';
      redrawRows();
      if (ev.detail === 0) main.querySelector(`th[data-sort="${key}"] button`)?.focus();
      return;
    }
    const card = t.closest('#review');
    if (card) {
      const nav = t.closest('[data-nav]');
      if (nav) return stepReview(+nav.dataset.nav);
      if (t.closest('[data-edit]') && card.dataset.id) {
        editor.edit(+card.dataset.id);
        list.query = '';
        if (!visibleEntries(notebook.entries, list).some(e => e.id === editor.editingId)) list.scope = { kind: 'all' };
        render();
      }
      return;
    }
    const row = t.closest('#rows tr.row');
    const more = t.closest('.row-more');
    if (more) {
      const rect = more.getBoundingClientRect();
      return openRowMenu(row, rect.left, rect.bottom + 3);
    }
    if (row) select(+row.dataset.id); // Preserve the DOM for the subsequent double-click.
    else if (list.selected) select(null);
  });
  main.addEventListener('dblclick', ({ target }) => {
    const row = target.closest('#rows tr.row');
    if (row && !target.closest('.row-more')) editRow(+row.dataset.id);
  });
  main.addEventListener('input', ({ target }) => {
    if (target.id === 'q') { list.query = target.value; redrawRows(); }
  });
  main.addEventListener('change', ({ target }) => {
    if (target.id === 'showex') {
      notebook.showEx = target.checked; persist('showEx', target.checked);
      // Switch the columns in place so an open editor keeps unsaved text.
      main.querySelector('#rows table')?.classList.toggle('compact', !target.checked);
      const editing = main.querySelector('.editing-cell');
      if (editing) editing.colSpan = target.checked ? 5 : 4;
    }
    if (target.id === 'sort') {
      list.sortKey = target.value; list.sortDir = target.value === 'phrase' ? 'asc' : 'desc'; redrawRows();
    }
  });

  function invalidateReview(reset = false) {
    if (reset) { review.ids = []; review.i = 0; }
    review.dirty = true;
  }

  return {
    html, sidebarHTML,
    inboxRows(items) { return items.length ? rowsHTML(items, true) : '<p class="muted empty-list">Inbox is empty.</p>'; },
    clearSelection(id) { if (list.selected === id) list.selected = null; },
    get contextId() { return editor.editingId || list.selected; },
    setScope(kind, cat) { list.scope = kind === 'cat' ? { kind, cat } : { kind }; editor.edit(null); },
    invalidateReview,
    reset() {
      editor.reset();
      list.selected = null; list.query = ''; list.scope = { kind: 'all' };
      invalidateReview(true);
    },
    keydown(ev, typing) {
      if (typing) {
        if (ev.key === 'Escape' && ev.target.id === 'q') { list.query = ''; ev.target.value = ''; redrawRows(); ev.target.blur(); }
        else if (ev.key === 'Escape' && editor.hasDraft) { editor.cancel(); render(); }
        return;
      }
      if (ev.key === '/' && $('#q')) { ev.preventDefault(); $('#q').focus(); return; }
      if (ev.key === 'ArrowLeft') return stepReview(-1);
      if (ev.key === 'ArrowRight') return stepReview(1);
      if (ev.key === 'Escape') {
        if (editor.hasDraft) { editor.cancel(); render(); }
        else if (list.selected) select(null);
      }
    },
  };
}
