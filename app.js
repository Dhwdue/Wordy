const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dots = n => '<span class="dots">' + '●'.repeat(n) + '<s>' + '●'.repeat(5 - n) + '</s></span>';
const GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
const CHEV = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${d === 'l' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;
function bold(text, phrase) {
  const m = Vocab.matchPhrase(text, phrase); if (!m) return null;
  return esc(text.slice(0, m[0])) + '<b>' + esc(text.slice(m[0], m[1])) + '</b>' + esc(text.slice(m[1]));
}
const ACCENTS = { blue: ['#0071e3', '#0a84ff'], orange: ['#c2570f', '#ff9f0a'], green: ['#1e7a3c', '#30d158'], purple: ['#6b3fb8', '#bf5af2'], teal: ['#0a7b8c', '#5ac8e0'] };
const HLS = { yellow: ['#fff3a3', '#3d3400', '#8a7a1e', '#fff8d6'], orange: ['#ffd8b0', '#5a3410', '#a2601f', '#fff1e0'], green: ['#cdf1c9', '#1f4a28', '#3f8a4c', '#e8ffe8'], pink: ['#ffcfe0', '#6b2340', '#a85578', '#ffe8f0'], blue: ['#cfe3ff', '#1f3a66', '#3d6fb8', '#e6f0ff'] };
const BRIDGE = location.origin;
const BRIDGE_MODEL = 'gpt-6.1-terra';
const S = {
  entries: [], view: 'ledger', sel: null, scope: { kind: 'all' }, quizCfg: Object.assign({ n: 10, cats: [], flag: false, due: false, star: false, src: 'examples' }, JSON.parse(localStorage.getItem('vocab.quiz') || '{}')), q: '', sortKey: 'new', sortDir: 'desc', showEx: true, side: true,
  draft: '', editing: null, pending: null, busy: false, err: '', quiz: null, bridged: false, review: { ids: [], i: 0, dirty: true, history: [] },
  learn: null, learnCfg: Object.assign({ n: 10, cats: [], flag: false, due: false, star: false }, JSON.parse(localStorage.getItem('vocab.learn') || '{}')),
  chatPos: JSON.parse(localStorage.getItem('vocab.chatPos') || 'null'),
  fabPos: JSON.parse(localStorage.getItem('vocab.fabPos') || 'null'),
  settings: Object.assign({ provider: 'bridge', profiles: {}, prompts: {}, reviewCount: Vocab.MAX_REVIEW_COUNT, base: 'http://localhost:11434/v1', accent: 'green', hl: 'yellow', bridgeModel: BRIDGE_MODEL }, JSON.parse(localStorage.getItem('vocab.settings') || '{}')),
};
S.settings.reviewCount = Vocab.reviewCount(S.settings.reviewCount);
// Earlier releases wrote Automatic even when the user had never picked a model.
if (S.settings.bridgeModel === 'default' && !S.settings.modelChosen) S.settings.bridgeModel = BRIDGE_MODEL;
try {
  const history = JSON.parse(localStorage.getItem('vocab.review'));
  if (Array.isArray(history)) S.review.history = history;
} catch { /* A damaged draw history can start a new shuffle. */ }
const defaultModels = { openai: BRIDGE_MODEL, anthropic: 'claude-haiku-4-5' };
const promptDrafts = {};
let promptName = 'entry', promptOpen = false, toastTimer;
const saveSettings = () => localStorage.setItem('vocab.settings', JSON.stringify(S.settings));
function profile() {
  const s = S.settings;
  return s.profiles[s.provider] ||= { model: defaultModels[s.provider] || '', key: '' };
}
if ('key' in S.settings || 'model' in S.settings) {
  if (['anthropic', 'openai', 'custom'].includes(S.settings.provider))
    Object.assign(profile(), { key: S.settings.key || '', model: S.settings.model || '' });
  delete S.settings.key; delete S.settings.model;
  saveSettings();
}
if (S.settings.provider === 'offline') {
  S.settings.provider = 'bridge'; S.settings.autoConnect = false; saveSettings();
}
S.settings.autoConnect ??= location.port === '8766';
for (const [provider, model] of Object.entries(defaultModels)) {
  if (S.settings.profiles[provider] && !S.settings.profiles[provider].model) S.settings.profiles[provider].model = model;
}
function aiConfigured() {
  if (S.settings.provider === 'bridge') return S.ready === true || (S.settings.autoConnect && S.codexAvailable);
  const { key, model } = profile();
  return !!(model && (S.settings.provider === 'custom' ? S.settings.base : key));
}
function notify(message) {
  const toast = $('#toast'); clearTimeout(toastTimer);
  toast.hidden = false; toast.textContent = message;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2500);
}
const isDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
function applyTheme() {
  const dark = isDark(), r = document.documentElement.style;
  const a = ACCENTS[S.settings.accent] || ACCENTS.blue, h = HLS[S.settings.hl] || HLS.yellow;
  r.setProperty('--accent', a[dark ? 1 : 0]);
  r.setProperty('--hl', h[dark ? 2 : 0]); r.setProperty('--hl-ink', h[dark ? 3 : 1]);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// ---------- segmented control ----------
const segHTML = (name, items, cur) => `<div class="seg" data-seg="${name}"><i class="thumb"></i>${items.map(([k, l]) => `<button type="button" data-v="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
const lastThumb = {};
function placeThumbs(root = document) {
  const segs = root.classList?.contains('seg') ? [root] : root.querySelectorAll('.seg');   // root can be one control or a whole subtree
  segs.forEach(seg => {
    const on = seg.querySelector('button.on'), t = seg.querySelector('.thumb'); if (!on) return;
    const key = seg.dataset.seg || '', target = { left: on.offsetLeft, width: on.offsetWidth };
    if (!t.style.width) {                       // fresh DOM: start where this control was, so it slides instead of flying in from the left
      const prev = lastThumb[key] || target;
      t.style.transition = 'none';
      t.style.left = prev.left + 'px'; t.style.width = prev.width + 'px';
      t.getBoundingClientRect();
      t.style.transition = '';
    }
    t.style.left = target.left + 'px'; t.style.width = target.width + 'px';
    lastThumb[key] = target;
  });
}
function selectSeg(seg, b) {
  seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); placeThumbs(seg);
  const kind = seg.dataset.seg, v = b.dataset.v;
  if (kind === 'qn') { S.quizCfg.n = +v; saveQuizCfg(); }
  if (kind === 'ln') { S.learnCfg.n = +v; saveLearnCfg(); }
  if (kind === 'qsrc') { S.quizCfg.src = v; saveQuizCfg(); }
  if (kind === 'bmodel') { S.settings.bridgeModel = v; S.settings.modelChosen = true; S.ready = null; S.aiError = ''; saveSettings(); render(); }
  if (kind === 'vendor' || kind === 'method') {
    if (['bridge', 'openai'].includes(S.settings.provider)) S.settings.openAIMethod = S.settings.provider;
    const provider = kind === 'vendor' && v === 'openai' ? S.settings.openAIMethod || 'bridge' : v;
    if (provider !== S.settings.provider) {
      S.settings.provider = provider; S.ready = null; S.aiError = ''; closeChat(); saveSettings(); render();
      if (provider === 'bridge') void checkBridge();
    }
  }
}
const nearestSeg = (seg, centre) => [...seg.querySelectorAll('button')].reduce((a, x) =>
  Math.abs(x.offsetLeft + x.offsetWidth / 2 - centre) < Math.abs(a.offsetLeft + a.offsetWidth / 2 - centre) ? x : a);
// the thumb rides the pointer but only ever rests on an option — it snaps live, never mid-gap.
// no setPointerCapture: it retargets the follow-up click to the .seg, which ate every plain click.
let drag = null;
const segAim = (seg, clientX) => nearestSeg(seg, clientX - seg.getBoundingClientRect().left);
document.addEventListener('pointerdown', ev => {
  const seg = ev.target.closest('.seg'); if (!seg || ev.button || seg.closest('fieldset:disabled')) return;
  drag = { seg, x0: ev.clientX, hit: ev.target.closest('button'), moved: false };
});
document.addEventListener('pointermove', ev => {
  if (!drag) return;
  if (!drag.moved && Math.abs(ev.clientX - drag.x0) < 4) return;
  drag.moved = true; drag.seg.classList.add('drag');
  const b = segAim(drag.seg, ev.clientX);
  if (b.classList.contains('on')) return;
  drag.seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  placeThumbs(drag.seg);
});
document.addEventListener('pointerup', ev => {
  if (!drag) return; const d = drag; drag = null; d.seg.classList.remove('drag');
  if (!d.moved) return;                 // a plain tap is left to the click handler below
  selectSeg(d.seg, segAim(d.seg, ev.clientX));
  d.seg._skip = Date.now();             // swallow the click this drag is about to fire (self-expiring, so a stray one can't stick)
});
document.addEventListener('pointercancel', () => { if (drag) { drag.seg.classList.remove('drag'); drag = null; placeThumbs(); } });
addEventListener('resize', () => placeThumbs());

// ---------- storage ----------
const PENDING_SAVE = 'vocab.pendingSave';
let pendingSave = null;
let saving = false;
let baseRevision = null;
let saveProblem = '';

async function load() {
  pendingSave = sessionStorage.getItem(PENDING_SAVE);
  baseRevision = sessionStorage.getItem('vocab.pendingRevision');
  const data = pendingSave || await fetch(BRIDGE + '/vocab.json', { cache: 'no-store' }).then(r => {
    if (!r.ok) throw new Error('Vocabulary file could not be loaded');
    baseRevision = r.headers.get('ETag');
    return r.text();
  });
  const notebook = JSON.parse(data);
  S.entries = Vocab.readNotebook(notebook);
  if (!S.entries.length && (notebook.newNotebook === true || !localStorage.getItem('vocab.started'))) S.view = 'welcome';
  else if (localStorage.getItem('vocab.aiSetupPending')) S.view = 'connect';
  S.showEx = localStorage.getItem('vocab.showEx') !== '0';
  const sidebar = localStorage.getItem('vocab.side');
  S.side = sidebar === null ? innerWidth > 700 : sidebar === '1';
  applyTheme();
}

async function save() {
  S.review.dirty = true;
  const data = JSON.stringify({ version: 1, entries: S.entries });
  pendingSave = data;
  try {
    if (baseRevision) sessionStorage.setItem('vocab.pendingRevision', baseRevision);
    sessionStorage.setItem(PENDING_SAVE, data);
  }
  catch (_) { /* Keep the pending save in memory if this tab's storage is full. */ }
  renderConn();
  await flushVocabulary();
}

async function flushVocabulary() {
  if (!S.bridged || !pendingSave || saving || saveProblem) return;
  saving = true;
  renderConn();
  while (pendingSave) {
    const sent = pendingSave;
    const response = await fetch(BRIDGE + '/save', { method: 'POST', headers: baseRevision ? { 'If-Match': baseRevision } : {}, body: sent }).catch(() => null);
    if (response?.status === 412) saveProblem = 'Another tab saved changes.';
    if (!response?.ok) break;
    baseRevision = response.headers.get('ETag');
    if (baseRevision) sessionStorage.setItem('vocab.pendingRevision', baseRevision);
    if (pendingSave === sent) {
      sessionStorage.removeItem(PENDING_SAVE);
      sessionStorage.removeItem('vocab.pendingRevision');
      pendingSave = null;
    }
  }
  saving = false;
  renderConn();
}

addEventListener('beforeunload', ev => {
  if (pendingSave) { ev.preventDefault(); ev.returnValue = ''; }
});

// ---------- AI ----------
async function askAI(name, ...args) {
  const prompt = Vocab.makePrompt(name, S.settings.prompts, ...args);
  S.busyAI = true; renderConn();
  try { const out = await askProvider(prompt); S.ready = true; S.aiError = ''; return out; }
  catch (e) { S.ready = false; S.aiError = e.message; throw e; }
  finally { S.busyAI = false; renderConn(); }
}
async function askProvider(prompt) {
  const s = S.settings;
  const { key, model } = profile();
  if (s.provider !== 'bridge' && !model) throw new Error('Enter your provider’s model ID in Settings.');
  if (['openai', 'anthropic'].includes(s.provider) && !key) throw new Error('Enter your API key in Settings.');
  if (s.provider === 'bridge') {
    const j = await fetch(BRIDGE + '/ask', { method: 'POST', body: JSON.stringify({ prompt, model: s.bridgeModel }) }).then(r => r.json())
      .catch(() => { throw new Error('Open Wordy again, then retry the request.'); });
    if (j.error) throw new Error(j.error); return j.text;
  }
  if (s.provider === 'anthropic') {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model, max_tokens: 1024, messages: [{ role: 'user', content: prompt }] }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || r.statusText); return j.content[0].text;
  }
  const base = s.provider === 'openai' ? 'https://api.openai.com/v1' : s.base.replace(/\/$/, '');
  const r = await fetch(base + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) },
    body: JSON.stringify({ model, ...(s.provider === 'openai' ? { store: false } : {}), messages: [{ role: 'user', content: prompt }] }) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || r.statusText); return j.choices[0].message.content;
}
async function add(manual = false) {
  const t = $('#add').value.trim(); if (!t || S.busy) return;
  if (manual || !aiConfigured()) {
    S.pending = { entry: blankEntry(t), typed: t, dup: Vocab.findDup(t, S.entries) };
    S.draft = ''; S.editing = null; S.err = ''; render();
    return document.querySelector('[data-f=meaning]')?.focus();
  }
  S.busy = true; S.err = ''; render();
  try {
    const j = Vocab.parseAI(await askAI('entry', t, S.entries));
    const dup = (j.duplicate_of && Vocab.findDup(j.duplicate_of, S.entries)) || Vocab.findDup(j.phrase, S.entries);
    S.pending = { entry: Vocab.newEntry(j, S.entries), typed: t, sentence: j.user_sentence, dup };
    S.editing = null;
  } catch (e) { S.err = e.message; }
  S.draft = S.pending ? '' : t;
  S.busy = false; render();
}
async function bulkAdd(lines) {
  lines = lines.map(l => l.trim()).filter(Boolean); if (!lines.length || S.bulk) return;
  if (!aiConfigured()) { S.bulkMsg = 'To look up a list of phrases, choose an AI provider above. A CSV with phrase and meaning columns works offline.'; return render(); }
  S.bulkText = '';   // the lines are captured, so the box can empty now
  S.bulk = true; S.bulkQ = []; S.bulkDone = 0; S.bulkTotal = lines.length;
  for (const line of lines) {
    S.bulkMsg = `${S.bulkDone + 1} / ${lines.length} · ${line}`; render();
    try {
      const j = Vocab.parseAI(await askAI('entry', line, S.entries));
      const dup = (j.duplicate_of && Vocab.findDup(j.duplicate_of, S.entries)) || Vocab.findDup(j.phrase, S.entries);
      if (dup) S.bulkQ.push({ line, status: 'dup', dup, j, entry: Vocab.newEntry(j, S.entries) });
      else { const e = Vocab.newEntry(j, S.entries); S.entries.push(e); await save(); S.bulkQ.push({ line, status: 'added', entry: e }); }
    } catch (err) { S.bulkQ.push({ line, status: 'fail', error: err.message }); }
    S.bulkDone++;
  }
  S.bulk = false; S.bulkMsg = ''; render();
}
const blankEntry = phrase => Vocab.newEntry({ phrase, meaning: '', category: 'spoken', use: 3, note: '', example: '', example2: '' }, S.entries);
// re-ask about one queued line, using whatever is in the phrase box now
async function bulkRetry(i, form) {
  const it = S.bulkQ[i]; if (!it || S.bulk) return;
  const typed = form ? form.querySelector('[data-f=phrase]').value.trim() : it.line;
  it.busy = true; render();
  try {
    const j = Vocab.parseAI(await askAI('entry', typed || it.line, S.entries));
    it.entry = Vocab.newEntry(j, S.entries); it.j = j; it.error = null; it.status = 'fail'; it.open = true;
    const dup = (j.duplicate_of && Vocab.findDup(j.duplicate_of, S.entries)) || Vocab.findDup(j.phrase, S.entries);
    if (dup) { it.status = 'dup'; it.dup = dup; it.open = false; }
  } catch (err) { it.error = err.message; }
  it.busy = false; render();
}
function bulkRows() {
  if (!S.bulkQ?.length) return '';
  const need = S.bulkQ.map((it, i) => ({ it, i })).filter(({ it }) => it.open || it.status === 'fail' || it.status === 'dup');
  const inCount = S.bulkQ.filter(x => x.status === 'added' || x.status === 'merged').length;
  const rows = need.sort((a, b) => (a.it.status === 'fail' ? 0 : 1) - (b.it.status === 'fail' ? 0 : 1) || a.i - b.i).map(({ it, i }) => {
    if (it.open) return `<div class="queue-row"><div style="grid-column:1/-1">${formHTML(it.entry || blankEntry(it.line), 'bulk', { typed: it.line, qi: i, busy: it.busy })}</div></div>`;
    if (it.status === 'fail') return `<div class="queue-row err"><span><span class="raw">${esc(it.line)}</span> <span class="muted">${esc(it.error || 'no reply')}</span></span>
      <span class="st"><button class="btn t" data-q="fix" data-i="${i}">Fix</button><button class="btn t" data-q="retry" data-i="${i}" ${it.busy ? 'disabled' : ''}>${it.busy ? '…' : 'Ask again'}</button><button class="btn t" data-q="skip" data-i="${i}">Skip</button></span></div>`;
    const sentence = (it.j?.user_sentence || '').trim();
    return `<div class="queue-row"><span><span class="ph">${esc(it.dup.phrase)}</span> <span class="zh">${esc(it.dup.meaning)}</span> <span class="muted">already in the list</span>
      <div class="muted" style="font-size:12.5px">${sentence ? 'would add: ' + esc(sentence) : 'nothing new in this line'}</div></span>
      <span class="st">${sentence ? `<button class="btn t" data-q="merge" data-i="${i}">Merge</button>` : ''}<button class="btn t" data-q="skip" data-i="${i}">Skip</button></span></div>`;
  }).join('');
  const summary = S.bulk ? '' : `<p class="muted" style="margin:10px 2px 0">${inCount} saved${need.length ? ` · ${need.length} need you` : ''}</p>`;
  return (rows ? `<div class="pane glass" style="margin-top:12px;max-width:860px">${rows}</div>` : '') + summary;
}
async function importCSV(text) {
  const r = Vocab.fromCSV(text, S.entries);
  if (r.entries.length) {
    const known = new Set(S.entries.map(e => e.phrase.toLowerCase()));
    const fresh = r.entries.filter(e => {
      const k = e.phrase.toLowerCase();
      if (known.has(k)) return false;
      known.add(k); return true;
    });
    if (!confirm(`Add ${fresh.length} entries from this CSV (${r.entries.length - fresh.length} already in the list)?`)) return;
    S.entries.push(...fresh); await save(); S.bulkMsg = `Added ${fresh.length} from CSV.`; return render();
  }
  bulkAdd(r.lines);
}
async function regen(form, which, btn) {
  const e = { ex1: '', ex2: '' }; readForm(form, e);
  btn.disabled = true; btn.textContent = '…';
  try { form.querySelector(`[data-f=${which}]`).value = (await askAI('example', e)).trim().replace(/^["']|["']$/g, ''); }
  catch (err) { alert(err.message); }
  btn.disabled = false; btn.textContent = '↻';
}

// ---------- ask AI about an entry ----------
const MODEL_LABEL = { [BRIDGE_MODEL]: '6.1 Terra Med', default: 'Automatic' };
// --- say it, in a US voice ---
let usVoice;
function speak(text) {
  if (!text || !window.speechSynthesis) return;
  if (usVoice === undefined) {
    const vs = speechSynthesis.getVoices().filter(v => /en[-_]US/i.test(v.lang));
    usVoice = vs.find(v => /Samantha|Ava|Allison|Alex|Google US/i.test(v.name)) || vs[0] || null;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(String(text));
  u.lang = 'en-US'; u.rate = 0.95; if (usVoice) u.voice = usVoice;
  speechSynthesis.speak(u);
}
if (window.speechSynthesis) speechSynthesis.onvoiceschanged = () => { usVoice = undefined; };
const SPKICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19.5 5.5a9 9 0 0 1 0 13"/></svg>';
const spk = text => `<span class="spk" role="button" tabindex="-1" data-say="${esc(text)}" title="Say it">${SPKICON}</span>`;
const CHATICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.9 8.9 0 0 1-4-.9L3 21l1.9-4.9A8.4 8.4 0 0 1 12 3.1a8.4 8.4 0 0 1 9 8.4z"/></svg>';
// the phrase the floating button is about, wherever you are
function contextEntry() {
  if (S.view === 'quiz' && S.quiz) return S.quiz.finished ? null : S.quiz.q?.entry;
  if (S.view === 'learn' && S.learn) return S.learn.phase === 'cards' ? S.learn.words[S.learn.ci] : null;
  if (S.editing) return S.entries.find(e => e.id === S.editing);
  if (S.sel) return S.entries.find(e => e.id === S.sel);
  return null;   // nothing picked, nothing to ask about
}
function fabVisible() {
  if (!aiConfigured()) return false;
  if (S.view === 'settings' || S.view === 'setup' || S.view === 'lsetup') return false;   // nothing to ask about there
  if (S.view === 'quiz') return !!S.quiz && !S.quiz.finished && S.quiz.answered !== null;  // only once the answer is shown
  return !!contextEntry();
}
function openChat(id) {
  if (!aiConfigured()) return;
  const e = S.entries.find(x => x.id === id); if (!e) return;
  if (!S.chat || S.chat.entry !== e) S.chat = { entry: e, msgs: [], busy: false };
  renderChat(); $('#chat textarea')?.focus();
}
function closeChat() { $('#chat').hidden = true; S.chat = null; }
// defaults are worked out on first use: at script time the window may not have a size yet
const fabHome = () => (S.fabPos ||= { x: innerWidth - 74, y: innerHeight - 78 });
const chatHome = () => (S.chatPos ||= { x: Math.max(20, innerWidth - 410), y: 90 });
function placeFloat(el, pos, w, h) {
  const x = Math.max(8, Math.min(innerWidth - w - 8, pos.x)), y = Math.max(8, Math.min(innerHeight - h - 8, pos.y));
  el.style.left = x + 'px'; el.style.top = y + 'px';
}
function renderChat() {
  const c = S.chat, el = $('#chat'); if (!c) { el.hidden = true; return; }
  const e = c.entry;
  el.hidden = false;
  el.innerHTML = `<div class="ch"><div><b>${esc(e.phrase)}</b><div class="m">${esc(e.meaning)}</div></div><button class="ic" id="chatx" title="Close (Esc)">✕</button></div>
    <div class="msgs">${c.msgs.length ? c.msgs.map(m => `<div class="${m.role === 'user' ? 'u' : 'a'}">${esc(m.text)}</div>`).join('')
      : '<div class="muted" style="font-size:13px">Ask how to use this expression, or choose a question below.</div>'}${c.busy ? '<div class="a muted">…</div>' : ''}</div>
    <div class="foot"><div class="sug">${Vocab.shuffle(Vocab.makePrompt('suggestions', S.settings.prompts).split('\n').map(q => q.trim()).filter(Boolean)).slice(0, 3).map(q => `<button data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <div class="in"><textarea class="field" rows="1" aria-label="Question about this expression" placeholder="Ask a question…" ${c.busy ? 'disabled' : ''}></textarea><button class="btn" id="chatsend" ${c.busy ? 'disabled' : ''}>Send</button></div></div>`;
  placeFloat(el, chatHome(), el.offsetWidth, el.offsetHeight);
  const m = el.querySelector('.msgs'); m.scrollTop = m.scrollHeight;
}
function renderFab() {
  const el = $('#fab'), on = fabVisible();
  el.hidden = !on; if (!on) return;
  el.innerHTML = CHATICON;
  placeFloat(el, fabHome(), 46, 46);
}
async function chatSend(text) {
  const c = S.chat; text = (text || '').trim(); if (!c || !text || c.busy) return;
  c.msgs.push({ role: 'user', text }); c.busy = true; renderChat();
  try { c.msgs.push({ role: 'assistant', text: (await askAI('chat', c.entry, c.msgs)).trim() }); }
  catch (err) { c.msgs.push({ role: 'assistant', text: 'Error: ' + err.message }); }
  c.busy = false; renderChat(); $('#chat textarea')?.focus();
}
$('#chat').addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.id === 'chatx') return closeChat();
  if (b.id === 'chatsend') return chatSend($('#chat textarea').value);
  if (b.dataset.q) return chatSend(b.dataset.q);
});
$('#chat').addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); chatSend(ev.target.value); }
  if (ev.key === 'Escape') closeChat();
  ev.stopPropagation();
});
// drag the button and the window anywhere; both remember where you left them
let fdrag = null;
document.addEventListener('pointerdown', ev => {
  const fab = ev.target.closest('#fab'), head = ev.target.closest('#chat .ch');
  if (!fab && !head) return;
  if (head && ev.target.closest('button')) return;
  const el = fab || $('#chat'), pos = fab ? fabHome() : chatHome();
  fdrag = { el, pos, key: fab ? 'vocab.fabPos' : 'vocab.chatPos', x0: ev.clientX, y0: ev.clientY, ox: pos.x, oy: pos.y, moved: false };
  if (!fab) el.classList.add('drag');
});
document.addEventListener('pointermove', ev => {
  if (!fdrag) return;
  const dx = ev.clientX - fdrag.x0, dy = ev.clientY - fdrag.y0;
  if (!fdrag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
  fdrag.moved = true;
  fdrag.pos.x = fdrag.ox + dx; fdrag.pos.y = fdrag.oy + dy;
  placeFloat(fdrag.el, fdrag.pos, fdrag.el.offsetWidth, fdrag.el.offsetHeight);
});
document.addEventListener('pointerup', () => {
  if (!fdrag) return; const d = fdrag; fdrag = null; d.el.classList.remove('drag');
  if (d.moved) localStorage.setItem(d.key, JSON.stringify(d.pos));
  else if (d.el.id === 'fab') { const e = contextEntry(); if (e) openChat(e.id); }
});
$('#main').addEventListener('contextmenu', ev => {
  const row = ev.target.closest('tr.row') || ev.target.closest('tr[data-ask]'), rv = ev.target.closest('#review');
  const id = row ? +(row.dataset.id || row.dataset.ask) : rv ? +rv.dataset.id : 0;
  if (id) { ev.preventDefault(); openChat(id); }
});

// ---------- ledger ----------
function visible() {
  let r = S.entries;
  const sc = S.scope;
  if (sc.kind === 'cat') r = r.filter(e => e.category === sc.cat);
  else if (sc.kind === 'flag') r = r.filter(e => e.flag);
  else if (sc.kind === 'star') r = r.filter(e => e.star);
  else if (sc.kind === 'due') r = r.filter(e => Vocab.isDue(e));
  if (S.q) { const q = S.q.toLowerCase(); r = r.filter(e => [e.phrase, e.meaning, e.ex1, e.ex2, e.note].join(' ').toLowerCase().includes(q)); }
  r = r.slice();
  const k = S.sortKey, d = S.sortDir === 'asc' ? 1 : -1;
  const catIdx = e => Vocab.CATS.findIndex(c => c.key === e.category);
  r.sort((a, b) => {
    const v = k === 'phrase' ? a.phrase.localeCompare(b.phrase) : k === 'use' ? a.use - b.use : k === 'cat' ? catIdx(a) - catIdx(b) : k === 'weak' ? a.srs.misses - b.srs.misses : a.id - b.id;
    return v * d || b.id - a.id;
  });
  return r;
}
function formHTML(e, mode, extra = {}) {
  const ai = aiConfigured();
  const udots = [1, 2, 3, 4, 5].map(u => `<span class="udot ${u <= e.use ? 'on' : ''}" data-u="${u}">●</span>`).join('');
  const typed = extra.typed && extra.sentence && extra.sentence !== extra.typed ? `<div class="typed">you typed: ${esc(extra.typed)}</div>` : '';
  const dup = extra.dup ? `<div class="dup">Already in the list as <b>${esc(extra.dup.phrase)}</b> — ${esc(extra.dup.meaning)}</div>` : '';
  const exrow = (f, ph) => `<div class="exrow"><textarea class="field" data-f="${f}" rows="1" placeholder="${ph}">${esc(e[f])}</textarea>${ai ? `<button type="button" class="btn t" data-re="${f}" title="New example">↻</button>` : ''}</div>`;
  return `<div class="form glass" data-mode="${mode}" data-qi="${extra.qi ?? ''}">
    <div class="g">
      <input class="field ph" data-f="phrase" value="${esc(e.phrase)}" placeholder="phrase">
      <input class="field" data-f="meaning" value="${esc(e.meaning)}" placeholder="意思">
      <span title="how common">${udots}</span>
    </div>
    <div class="segrow">${segHTML('cat', Vocab.CATS.map(c => [c.key, c.label]), e.category)}</div>
    ${exrow('ex1', 'example 1')}${typed}
    ${exrow('ex2', 'example 2')}
    <input class="field" data-f="note" value="${esc(e.note)}" placeholder="note (tone, caution) — optional" style="margin-top:10px;padding:5px 10px">
    ${dup}
    <div class="act">
      <button class="btn" data-a="save">${extra.dup ? 'Save anyway' : 'Save'}</button>
      <button class="btn q" data-a="cancel">${mode === 'new' ? 'Discard' : mode === 'bulk' ? 'Skip' : 'Cancel'}</button>
      ${mode === 'bulk' ? `<button class="btn q" data-q="retry" data-i="${extra.qi}" ${extra.busy ? 'disabled' : ''}>${extra.busy ? '…' : 'Ask again'}</button>` : ''}
      ${mode === 'edit' && ai ? '<button class="btn t" data-a="ask">Ask about this expression</button>' : ''}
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
function rowsHTML() {
  const rows = visible();
  if (!rows.length) return `<p class="muted" style="margin-top:20px">Nothing here${S.q ? ' for "' + esc(S.q) + '"' : ''}.</p>`;
  const ex = S.showEx;
  const th = (k, lab) => `<th data-sort="${k}">${lab}${S.sortKey === k ? `<span class="arr">${S.sortDir === 'asc' ? '▲' : '▼'}</span>` : ''}</th>`;
  let h = `<table><colgroup><col class="c-ph"><col class="c-mn"><col class="c-ex"><col class="c-cat"><col class="c-use"></colgroup>
    <tr>${th('phrase', 'Phrase')}<th>Meaning</th><th>${ex ? 'Examples' : ''}</th>${th('cat', 'Category')}${th('use', 'Use')}</tr>`;
  for (const e of rows) {
    if (S.editing === e.id) { h += `<tr><td colspan="5" style="padding:8px 0">${formHTML(e, 'edit')}</td></tr>`; continue; }
    const ph = (e.flag ? `<mark>${esc(e.phrase)}</mark>` : esc(e.phrase)) + (e.star ? ' <span class="star on">★</span>' : '') + spk(e.phrase);
    h += `<tr class="row ${S.sel === e.id ? 'sel' : ''}" data-id="${e.id}"><td class="ph">${ph}</td><td>${esc(e.meaning)}${ex && e.note ? `<div class="note">${esc(e.note)}</div>` : ''}</td><td class="exc">${ex ? `<div>${esc(e.ex1)}</div>${e.ex2 ? `<div>${esc(e.ex2)}</div>` : ''}` : ''}</td><td class="cat">${Vocab.label(e.category)}</td><td>${dots(e.use)}</td></tr>`;
  }
  return h + '</table>';
}
function syncReview(fresh = false) {
  const r = S.review;
  if (!fresh && !r.dirty) return;
  const batch = Vocab.drawReview(S.entries, r.history, fresh ? [] : r.ids, S.settings.reviewCount);
  r.ids = batch.ids;
  r.history = batch.history;
  r.dirty = false;
  try { localStorage.setItem('vocab.review', JSON.stringify(r.history)); }
  catch { /* The current shuffle still works when storage is full. */ }
  if (fresh || r.i >= r.ids.length) r.i = 0;
}
function reviewHTML() {
  syncReview();
  const e = S.entries.find(x => x.id === S.review.ids[S.review.i]); if (!e) return '';
  const ex = e.ex1 || e.ex2;
  const sentence = bold(ex, e.phrase) || `<b>${esc(e.phrase)}</b>${ex ? ' — ' + esc(ex) : ''}`;
  const other = e.ex1 && e.ex2 ? ` &nbsp;·&nbsp; ${esc(e.ex2)}` : '';
  const position = S.review.i + 1, count = S.review.ids.length;
  return `<button class="story-nav" data-nav="-1" title="Previous card (←)" aria-label="Previous card">${CHEV('l')}</button>
    <div class="story-text" data-edit><div class="s">${sentence}<span class="story-speaker">${spk(ex || e.phrase)}</span></div>
    <div class="m">${esc(e.meaning)}${other}</div></div>
    <button class="story-nav" data-nav="1" title="Next card (→) · ${position} of ${count}" aria-label="Next card, currently ${position} of ${count}">
      <span class="story-count" aria-hidden="true">${position} / ${count}</span>
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle class="timer-track" cx="16" cy="16" r="13.5"/>
        <circle class="timer-arc" cx="16" cy="16" r="13.5" pathLength="100" transform="rotate(-90 16 16)"/>
        <path d="m14 11 5 5-5 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
      </svg></button>`;
}
function renderReview() { const r = $('#review'); if (r) { r.innerHTML = reviewHTML(); r.dataset.id = S.review.ids[S.review.i] || ''; } }
function stepReview(d) {
  if (S.view !== 'ledger') return;
  const r = S.review, n = r.ids.length;
  if (!n) return;
  if (d > 0 && r.i === n - 1) syncReview(true);
  else r.i = (r.i + d + n) % n;
  renderReview();
}
document.addEventListener('animationend', ev => { if (ev.animationName === 'review-timer' && S.view === 'ledger' && !document.hidden) stepReview(1); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && S.view === 'ledger') renderReview();
});

async function recheck(signIn = false) {
  if (S.reconnecting) return;
  S.reconnecting = true; S.ready = null; S.aiError = ''; render();
  try {
    const prompt = Vocab.makePrompt('connection', S.settings.prompts);
    if (S.settings.provider === 'bridge') {
      const st = await fetch(BRIDGE + '/reconnect', { method: 'POST', body: JSON.stringify({ model: S.settings.bridgeModel, prompt, signIn }) }).then(r => r.json());
      if (!st.ready) throw new Error(st.error || 'Codex could not connect.');
    } else await askProvider(prompt);
    S.ready = true;
    if (S.settings.provider === 'bridge') { S.settings.autoConnect = true; saveSettings(); }
  } catch (err) { S.ready = false; S.aiError = err.message; }
  S.reconnecting = false; render();
}
function connHTML() {
  const p = S.settings.provider;
  if (S.busyAI || S.reconnecting) return '<span class="dot busy"></span>Working…';
  if (S.ready === false) return '<span class="dot bad"></span>Connection failed';
  const who = p === 'bridge' ? MODEL_LABEL[S.settings.bridgeModel] : p === 'anthropic' ? 'Anthropic' : p === 'openai' ? 'OpenAI' : 'Local / other';
  return `<span class="dot ${S.ready ? 'on' : 'off'}"></span>${S.ready ? 'connected' : aiConfigured() ? 'untested' : 'Set up AI'}<span class="mdl">${esc(who)}</span>`;
}
function renderConn() {
  $('#savebar').hidden = !pendingSave && !saveProblem;
  $('#quit').hidden = !S.bridged;
  $('#resolve-save').hidden = !saveProblem;
  const message = saveProblem || (saving ? 'Saving changes…' : pendingSave ? 'Changes pending. Wordy will retry.' : '');
  const saveStatus = $('#save-status');
  if (saveStatus.textContent !== message) saveStatus.textContent = message;
  const el = $('#conn'); if (el) { el.innerHTML = connHTML(); el.title = S.aiError || ''; }
  const hint = $('#codex-hint');
  if (hint) {
    hint.textContent = codexHint();
    $('#codex-install').hidden = S.codexAvailable !== false;
  }
  const status = $('#ai-connection-status');
  if (status && !S.reconnecting) {
    status.textContent = S.ready ? 'Connected' : S.aiError || '';
    status.className = S.aiError ? 'err' : 'muted';
    $('#reconnect').textContent = S.ready ? 'Test again' : 'Connect';
    const finish = $('#finish-setup');
    if (finish) finish.textContent = S.ready ? 'Open my notebook' : 'Set up later';
  }
}
async function checkBridge() {
  const st = await fetch(BRIDGE + '/status').then(r => r.ok ? r.json() : null).catch(() => null);
  S.bridged = st?.bridge === true;
  if (S.bridged) {
    S.dataFile = st.dataFile;
    const notebookPath = $('#notebook-path');
    if (notebookPath && st.dataFile) notebookPath.textContent = st.dataFile;
    S.codexAvailable = st.codexAvailable;
    if (S.settings.provider === 'bridge' && !S.busyAI && !S.reconnecting && st.model === S.settings.bridgeModel) {
      S.ready = st.ready; S.aiError = st.error || '';
    }
  }
  renderConn();
  void flushVocabulary();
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
function ledgerHTML() {
  const empty = !S.entries.length;
  const card = empty ? '' : reviewHTML();
  return `<div class="top add-row">${expandBtn()}<input id="add" class="field" aria-label="Word or phrase to add" value="${esc(S.draft)}" placeholder="${!aiConfigured() ? 'Add a word or phrase' : 'Add a word or phrase, with an example if you have one'}" ${S.busy ? 'disabled' : ''}><button class="btn" id="addbtn" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Thinking…' : 'Add'}</button></div>
  ${S.err ? `<div class="err">${esc(S.err)} <button class="btn q" id="add-manual">Enter meaning myself</button></div>` : ''}
  ${S.pending ? formHTML(S.pending.entry, 'new', S.pending) : ''}
  ${empty ? '<p class="muted">Add your first phrase above. You can enter the meaning yourself or connect AI in Settings.</p>'  : `
  <div class="story glass" id="review" data-id="${S.review.ids[S.review.i]}">${card}</div>
  <div class="tools"><input id="q" class="field" aria-label="Search your notebook" placeholder="Search English or 中文" value="${esc(S.q)}">
    <label><input type="checkbox" id="showex" ${S.showEx ? 'checked' : ''}> examples</label>
    <select class="pop" id="sort" aria-label="Sort notebook"><option value="new" ${S.sortKey === 'new' ? 'selected' : ''}>Newest</option><option value="weak" ${S.sortKey === 'weak' ? 'selected' : ''}>Most missed</option><option value="phrase" ${S.sortKey === 'phrase' ? 'selected' : ''}>A–Z</option><option value="use" ${S.sortKey === 'use' ? 'selected' : ''}>Most common</option></select>
    <span id="count"></span></div>
  <div id="rows">${rowsHTML()}</div>`}`;
}
function sideHTML() {
  const cnt = f => S.entries.filter(f).length;
  const on = (k, c) => S.scope.kind === k && (k !== 'cat' || S.scope.cat === c) && S.view === 'ledger' ? 'on' : '';
  const nav = (k, c, lab, n, tip) => `<button class="nav ${on(k, c)}" data-k="${k}" data-c="${c || ''}"${tip ? ` title="${tip}"` : ''}><span>${lab}</span><span>${n}</span></button>`;
  return `<div class="sh"><h1 class="brand"><img src="${$('link[rel=icon]').href}" alt="">Wordy</h1><span><button class="ic ${S.view === 'settings' ? 'on' : ''}" id="gear" title="Settings">${GEAR}</button><button class="ic" id="collapse" title="Hide sidebar">${CHEV('l')}</button></span></div>
  ${nav('all', '', 'All', S.entries.length)}
  ${Vocab.CATS.map(c => nav('cat', c.key, c.label, cnt(e => e.category === c.key))).join('')}
  <span class="lbl">Study</span>
  ${nav('flag', '', '<mark>Need work</mark>', cnt(e => e.flag), 'Missed twice or more')}
  ${nav('star', '', '<span class="star on">★</span> Starred', cnt(e => e.star), 'Words you starred to drill again')}
  ${nav('due', '', 'Due today', cnt(e => Vocab.isDue(e)), 'What the review schedule says to redo today')}
  <button class="btn wide" id="learnbtn" ${S.entries.length < 2 ? 'disabled' : ''}>Learn</button>
  <button class="btn wide" id="quizbtn" ${S.entries.length < 2 ? 'disabled' : ''}>Quiz</button>
  <button type="button" id="conn" aria-label="AI connection settings">${connHTML()}</button>
  <button class="btn q" id="quit" type="button" ${S.bridged ? '' : 'hidden'}>Quit</button>`;
}

// ---------- quiz ----------
const QCOUNTS = [['5', '5'], ['10', '10'], ['20', '20'], ['0', 'All']];
const saveQuizCfg = () => localStorage.setItem('vocab.quiz', JSON.stringify(S.quizCfg));
const saveLearnCfg = () => localStorage.setItem('vocab.learn', JSON.stringify(S.learnCfg));
function cfgLabel(c = S.quizCfg) {
  const p = c.cats.map(k => Vocab.label(k));
  if (c.flag) p.push('Need work');
  if (c.star) p.push('Starred');
  if (c.due) p.push('Due today');
  return p.length ? p.join(', ') : 'All';
}
function setupHTML() {
  const learn = S.view === 'lsetup';
  const c = learn ? S.learnCfg : S.quizCfg, cnt = f => S.entries.filter(f).length;
  const chip = (on, lab, n, attr) => `<button class="chip ${on ? 'on' : ''}" ${attr}>${lab}${n === undefined ? '' : `<i>${n}</i>`}</button>`;
  const pool = Vocab.poolSize(S.entries, c);
  return `<div class="top">${expandBtn()}<h2 style="margin:0">${learn ? 'Learn' : 'Quiz'}</h2></div>
  <div class="sheet glass">
    <div class="srow"><span class="lab">${learn ? 'Words' : 'Questions'}</span><div>${segHTML(learn ? 'ln' : 'qn', QCOUNTS, String(c.n))}</div></div>
    <div class="srow"><span class="lab">From</span><div class="chips">
      ${chip(!c.cats.length && !c.flag && !c.due && !c.star, 'All', S.entries.length, 'data-f="all"')}
      ${Vocab.CATS.map(x => chip(c.cats.includes(x.key), x.label, cnt(e => e.category === x.key), `data-f="cat" data-c="${x.key}"`)).join('')}
      ${chip(c.flag, '<mark>Need work</mark>', cnt(e => e.flag), 'data-f="flag"')}
      ${chip(c.star, '<span class="star on">★</span> Starred', cnt(e => e.star), 'data-f="star"')}
      ${chip(c.due, 'Due today', cnt(e => Vocab.isDue(e)), 'data-f="due"')}
    </div></div>
    ${learn || !aiConfigured() ? '' : `<div class="srow"><span class="lab">Sentences</span><div>${segHTML('qsrc', [['examples', 'My examples'], ['ai', 'AI writes new ones']], c.src)}</div></div>`}
    <div style="display:flex;gap:10px;align-items:center">
      <button class="btn" id="${learn ? 'lstart' : 'qstart'}" ${S.busy || !pool ? 'disabled' : ''}>${S.busy ? (learn ? 'Writing your story…' : 'Writing questions…') : 'Start'}</button>
      ${pool ? '' : '<span class="muted">Nothing matches this selection.</span>'}
      ${learn && aiConfigured() ? '<span class="muted">Read them in a story, then drill them as cards.</span>' : ''}
    </div>
  </div>`;
}
async function startQuiz(explicit) {
  const c = S.quizCfg;
  const picked = explicit || Vocab.pickSession(S.entries, { ...c, n: +c.n || S.entries.length });
  if (!picked.length) return;
  if (!explicit) saveQuizCfg();
  let ai = null;
  if (c.src === 'ai' && aiConfigured()) {
    S.busy = true; render();
    try { ai = Vocab.parseQuiz(await askAI('quiz', picked)); }
    catch (e) { alert('Could not write questions (' + e.message + '). Using your own examples instead.'); }
    S.busy = false;
  }
  S.quiz = { label: explicit ? 'Just learned' : cfgLabel(), queue: picked.map(e => ({ e, missed: false, streak: 0 })), order: picked, mark: {}, ai, total: picked.length, done: 0, streak: 0, best: 0, q: null, answered: null, missedList: [], finished: false };
  S.view = 'quiz'; S.editing = null; nextQ(); render();
}
function nextQ() {
  const z = S.quiz;
  if (!z.queue.length) { z.finished = true; z.q = null; save(); return; }
  const e = z.queue[0].e;
  z.q = Vocab.makeQuestion(e, S.entries, null, z.ai?.[e.phrase.toLowerCase()]); z.answered = null;
}
function answer(i) {
  const z = S.quiz; if (z.answered !== null || !z.q?.choices[i]) return;
  const item = z.queue.shift(); const ok = z.q.choices[i].ok;
  z.answered = i;
  if (!ok) z.mark[item.e.id] = 'x';
  else if (!z.mark[item.e.id]) z.mark[item.e.id] = 'd';
  if (ok) {
    z.streak++; z.best = Math.max(z.best, z.streak); item.streak++;
    if (!item.missed || item.streak >= 2) { z.done++; Vocab.grade(item.e, !item.missed); }
    else z.queue.splice(Math.min(3, z.queue.length), 0, item);
  } else {
    z.streak = 0; item.streak = 0;
    if (!item.missed) { item.missed = true; z.missedList.push(item.e); }
    z.queue.splice(Math.min(3, z.queue.length), 0, item);
  }
  render();
}
function quizHTML() {
  const z = S.quiz;
  const strip = z.total <= 30 ? `<div class="prog">${z.order.map(e => `<i class="${z.mark[e.id] || ''}"></i>`).join('')}</div>` : '';
  let body;
  if (z.finished) {
    const right = z.order.filter(e => z.mark[e.id] === 'd').length;
    body = `<div class="card glass done"><div class="q" style="text-align:center">Done</div>
      <div class="ctx" style="text-align:center">${right} of ${z.total} right first try · best streak ${z.best}</div>
      <table class="sum" style="table-layout:auto">${z.order.map(e => `<tr data-ask="${e.id}"><td class="ph">${esc(e.phrase)}${spk(e.phrase)}</td><td>${esc(e.meaning)}<div class="muted" style="font-size:12.5px">${bold(e.ex1, e.phrase) || esc(e.ex1)}${spk(e.ex1)}</div></td><td class="${z.mark[e.id] === 'x' ? 'no' : 'ok'}">${z.mark[e.id] === 'x' ? 'missed' : z.mark[e.id] === 'd' ? 'right' : ''}
        <button class="star ${e.star ? 'on' : ''}" data-star="${e.id}" title="Keep in the starred list">★</button></td></tr>`).join('')}</table>
      <div style="text-align:center"><button class="btn" id="qdone" style="margin-top:18px">Back to list</button></div></div>`;
  } else {
    const q = z.q, a = z.answered, e = q.entry;
    const english = q.type !== 'meaning';   // when the options are English they can each be spoken
    const ch = q.choices.map((c, i) => `<button class="choice ${a === null ? '' : c.ok ? 'ok' : i === a ? 'bad' : ''}" data-i="${i}" ${a === null ? '' : 'disabled'}><em>${i + 1}</em><span>${esc(c.text)}${english ? spk(c.text) : ''}</span></button>`).join('');
    const after = a === null ? `<div class="after" style="text-align:center">Press ${q.choices.length === 1 ? '1' : '1–' + q.choices.length}${z.queue[0].missed ? ' · missed earlier, needs two in a row' : ''}</div>`
      : `<div class="after"><div class="v">${q.choices[a].ok ? 'Right.' : 'Not quite.'} <b>${esc(e.phrase)}</b>${spk(e.phrase)} — ${esc(e.meaning)}${e.note ? ` <span class="muted">· ${esc(e.note)}</span>` : ''}</div>
         ${[e.ex1, e.ex2].filter(Boolean).map(x => `<div class="ex">${bold(x, e.phrase) || esc(x)}${spk(x)}</div>`).join('')}
         <div style="text-align:center"><button class="btn" id="qnext" style="margin-top:12px">Next</button></div></div>`;
    body = `<div class="card glass"><div class="q">${esc(q.prompt)}${q.type === 'phrase' ? '' : spk(q.prompt)}</div><div class="ctx">${esc(q.hint)}</div>${ch}${after}</div>`;
  }
  return `<div class="qtop"><button id="qdone">‹ Done</button><span>${z.done} / ${z.total} · streak ${z.streak}</span><span>${esc(z.label || cfgLabel())}</span></div><div class="qwrap">${strip}${body}</div>`;
}

// ---------- learn ----------
// Two passes over one set of words: read them in a story the model wrote, then page through them as cards.
async function startLearn() {
  const c = S.learnCfg;
  const words = Vocab.pickSession(S.entries, { ...c, n: +c.n || S.entries.length });
  if (!words.length) return;
  saveLearnCfg();
  S.busy = true; S.view = 'lsetup'; render();
  let story = null;
  try { if (aiConfigured()) story = Vocab.parseStory(await askAI('story', words), words); }
  catch (e) { alert('Could not write the story (' + e.message + '). Going straight to the cards.'); }
  S.busy = false;
  S.learn = { words, passages: story ? story.passages : [],
    phase: story ? 'story' : 'cards', pi: 0, ci: 0, shown: {}, trans: {}, showTrans: false, transBusy: false, transErr: '' };
  S.view = 'learn'; S.editing = null; render();
}
const marksOf = parts => parts.map((x, k) => ({ x, k })).filter(o => typeof o.x !== 'string');
function nextPassage() {
  const L = S.learn;
  if (L.pi + 1 < L.passages.length) { L.pi++; L.showTrans = false; L.transErr = ''; } else L.phase = 'cards';
  render();
}
// cards are a deck you page through, not a queue: arrows move, space reveals, and a revealed card stays revealed
function stepCard(d) {
  const L = S.learn, n = L.words.length;
  if (L.phase !== 'cards') return;
  if (L.ci + d >= n) { L.phase = 'done'; return render(); }
  L.ci = Math.max(0, L.ci + d);
  render();
}

// ---- pop-ups that sit outside #main, so a re-render cannot wipe them ----
const killPops = () => { document.querySelectorAll('.peek').forEach(x => x.remove()); document.querySelectorAll('.tw.open').forEach(w => w.classList.remove('open')); };
function place(el, rect) {
  el.style.left = Math.max(12, Math.min(rect.left + scrollX, innerWidth - el.offsetWidth - 12)) + 'px';
  el.style.top = (rect.bottom + scrollY + 190 > innerHeight + scrollY ? rect.top + scrollY - el.offsetHeight - 8 : rect.bottom + scrollY + 8) + 'px';
}
// bubbles sit on document.body, out of #main's reach, so they carry their own speaker handler
function popup(html, rect) {
  const d = document.createElement('div');
  d.className = 'peek';
  d.innerHTML = html;
  d.addEventListener('click', ev => { const say = ev.target.closest('[data-say]'); if (say) { ev.stopPropagation(); speak(say.dataset.say); } });
  document.body.appendChild(d); place(d, rect);
  return d;
}
function peek(w, e) {
  killPops(); w.classList.add('open');
  popup(`<b>${esc(e.phrase)}${spk(e.phrase)}</b>${esc(e.meaning)}<div class="n">${esc(Vocab.label(e.category))}${e.note ? ' · ' + esc(e.note) : ''}</div>`,
    w.getBoundingClientRect());
}
// the sentence the selection sits in, so the model glosses it in context and the saved example is a real one
function sentenceAround(text, sel) {
  const hit = text.split(/(?<=[.!?"])\s+/).find(x => x.includes(sel));
  return (hit || text).trim();
}
function selectionInProse() {
  const g = getSelection(); if (!g || g.isCollapsed || !g.rangeCount) return null;
  const text = g.toString().trim().replace(/\s+/g, ' ');
  if (!text || text.length > 70 || !/[A-Za-z]/.test(text)) return null;
  const node = g.anchorNode, host = node && (node.nodeType === 1 ? node : node.parentNode);
  if (!host || !host.closest?.('.prose')) return null;
  return { text, rect: g.getRangeAt(0).getBoundingClientRect() };
}
async function translateSelection(sel) {
  killPops();
  const d = popup(`<b>${esc(sel.text)}</b><span class="n">Looking it up…</span>`, sel.rect);
  const known = Vocab.findDup(sel.text, S.entries);
  if (known) {
    d.innerHTML = `<b>${esc(known.phrase)}${spk(known.phrase)}</b>${esc(known.meaning)}<div class="n">Already in your notebook</div>`;
    return place(d, sel.rect);
  }
  const plain = S.learn.passages[S.learn.pi].map(x => typeof x === 'string' ? x : x.shown).join('');
  let j;
  try { j = Vocab.parseAI(await askAI('entry', sel.text + ', ' + sentenceAround(plain, sel.text), S.entries)); }
  catch (e) { d.innerHTML = `<b>${esc(sel.text)}</b><span class="n">${esc(e.message)}</span>`; return place(d, sel.rect); }
  if (d !== document.querySelector('.peek')) return;   // the reader moved on while we were waiting
  d.innerHTML = `<b>${esc(j.phrase)}${spk(j.phrase)}</b>${esc(j.meaning)}
    ${j.note ? `<div class="n">${esc(j.note)}</div>` : ''}
    <button class="btn q act">Add to notebook</button>`;
  place(d, sel.rect);
  d.querySelector('.act').onclick = async () => {
    const btn = d.querySelector('.act'); btn.disabled = true; btn.textContent = 'Adding…';
    S.entries.push(Vocab.newEntry(j, S.entries));
    await save();
    btn.textContent = 'Added';
  };
}

async function translatePassage() {
  const L = S.learn;
  if (L.trans[L.pi]) { L.showTrans = !L.showTrans; return render(); }   // already have it: just toggle
  const plain = L.passages[L.pi].map(x => typeof x === 'string' ? x : x.shown).join('');
  L.showTrans = true; L.transBusy = true; render();
  try { L.trans[L.pi] = await askAI('translate', plain); }
  catch (e) { L.transErr = e.message; L.showTrans = false; }
  L.transBusy = false; render();
}
function learnHTML() {
  const L = S.learn;
  const top = (mid, right) => `<div class="qtop"><button id="ldone">‹ Done</button><span>${mid}</span><span>${right}</span></div>`;

  if (L.phase === 'done') {
    return top('', esc(cfgLabel(S.learnCfg))) + `<div class="qwrap"><div class="card glass done">
      <div class="q" style="text-align:center">Read through</div>
      <div class="ctx" style="text-align:center">${L.words.length} word${L.words.length === 1 ? '' : 's'}</div>
      <table class="sum" style="table-layout:auto">${L.words.map(e => `<tr data-ask="${e.id}"><td class="ph">${esc(e.phrase)}${spk(e.phrase)}</td><td>${esc(e.meaning)}</td></tr>`).join('')}</table>
      <div style="text-align:center;margin-top:18px;display:flex;gap:9px;justify-content:center">
        <button class="btn" id="ltest" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Writing questions…' : 'Test these now'}</button>
        <button class="btn q" id="ldone2">Back to list</button></div>
    </div></div>`;
  }

  if (L.phase === 'cards') {
    const e = L.words[L.ci], shown = !!L.shown[L.ci];
    return top(`${L.ci + 1} / ${L.words.length}`, esc(cfgLabel(S.learnCfg))) + `<div class="qwrap"><div class="lwrap">
      <div class="lcard">
        <div class="lphrase">${esc(e.phrase)}${spk(e.phrase)}</div>
        <div class="lmeta">${esc(Vocab.label(e.category))}${e.flag ? ' · need work' : ''}</div>
        <div class="lback ${shown ? 'on' : ''}"><div class="m">${esc(e.meaning)}</div>
          ${e.ex1 ? `<div class="x">${bold(e.ex1, e.phrase) || esc(e.ex1)}${spk(e.ex1)}</div>` : ''}
          ${e.note ? `<div class="x">${esc(e.note)}</div>` : ''}</div>
      </div></div></div>
      <div class="ltray">
        <button class="arw ${L.ci ? '' : 'off'}" id="lprev" title="Previous">‹</button>
        <button class="btn ${shown ? 'q' : ''}" id="lshow">${shown ? 'Hide meaning' : 'Show meaning'}</button>
        <button class="arw" id="lnextc" title="Next">›</button>
      </div>`;
  }

  // story
  const parts = L.passages[L.pi];
  const body = parts.map((x, k) => typeof x === 'string'
    ? esc(x).replace(/\n\n+/g, '</p><p>')
    : `<span class="tw" data-k="${k}">${esc(x.shown)}</span>`).join('');
  const last = L.pi + 1 >= L.passages.length;
  return top(`Reading ${L.pi + 1} of ${L.passages.length}`, esc(cfgLabel(S.learnCfg))) + `<div class="qwrap"><div class="lwrap">
    <div class="lstep">Written for the ${marksOf(parts).length} word${marksOf(parts).length === 1 ? '' : 's'} in this passage.</div>
    <div class="prose"><p>${body}</p></div>
    ${L.showTrans ? `<div class="ltrans">${L.transBusy ? '<p class="muted">Translating…</p>'
      : (L.trans[L.pi] || '').split(/\n\n+/).map(x => `<p>${esc(x.trim())}</p>`).join('')}</div>` : ''}
    ${L.transErr ? `<div class="err">${esc(L.transErr)}</div>` : ''}
  </div></div><div class="ltray">
    <span class="lead">Highlight for a translation.</span>
    <button class="btn q" id="ltrans" ${L.transBusy ? 'disabled' : ''}>${L.showTrans && !L.transBusy ? 'Hide 中文' : '中文'}</button>
    <button class="btn" id="lnext">${last ? 'Now the cards' : 'Next passage'}</button>
  </div>`;
}
function learnClick(t, b) {
  const L = S.learn;
  if (t.closest('.peek')) return;                       // the bubble runs its own handlers
  if (b?.id === 'ldone' || b?.id === 'ldone2') { S.learn = null; killPops(); S.view = 'ledger'; return render(); }
  if (b?.id === 'ltest') { killPops(); return startQuiz(L.words); }   // S.learn must outlive this: startQuiz re-renders before it switches view
  if (L.phase === 'cards') {
    if (b?.id === 'lprev') return stepCard(-1);
    if (b?.id === 'lnextc') return stepCard(1);
    if (b?.id === 'lshow' || t.closest('.lcard')) { L.shown[L.ci] = !L.shown[L.ci]; return render(); }
    return;
  }
  if (L.phase !== 'story') return;
  if (b?.id === 'lnext') { killPops(); return nextPassage(); }
  if (b?.id === 'ltrans') { killPops(); return translatePassage(); }
  const w = t.closest('.tw');
  if (!w) return killPops();
  peek(w, L.passages[L.pi][+w.dataset.k].entry);
}

// ---------- settings ----------
function codexHint() {
  if (S.codexAvailable === false) return 'Install Codex on this Mac, then click Connect. The setup guide shows how.';
  if (S.ready) return 'Wordy is using the account signed in to Codex on this Mac.';
  if (S.codexAvailable) return 'Wordy found Codex on this Mac. Connect uses your existing sign-in or opens a sign-in page.';
  return 'Wordy uses the Codex sign-in on your Mac.';
}
function connectionHTML() {
  const s = S.settings, codex = s.provider === 'bridge', openai = codex || s.provider === 'openai';
  const providers = [['openai', 'OpenAI'], ['anthropic', 'Anthropic'], ['custom', 'Local / other']];
  return `<fieldset aria-label="AI connection" class="set glass connection-fields" ${S.reconnecting ? 'disabled' : ''}>
    <span>AI provider</span>${segHTML('vendor', providers, openai ? 'openai' : s.provider)}
    ${openai ? `<span>Connect using</span>${segHTML('method', [['bridge', 'Codex sign-in'], ['openai', 'API key']], s.provider)}` : ''}
    ${codex ? `${S.view === 'connect' && !S.aiError && s.bridgeModel === BRIDGE_MODEL ? '' : `<span>Model</span><div>${segHTML('bmodel', [BRIDGE_MODEL, 'default'].map(m => [m, MODEL_LABEL[m]]), s.bridgeModel)}
      <p class="hint">6.1 Terra uses medium reasoning. Choose Automatic to let Codex pick.</p></div>`}
      <p class="connection-note"><span id="codex-hint">${esc(codexHint())}</span> <a id="codex-install" href="https://developers.openai.com/codex/cli/" target="_blank" rel="noreferrer" ${S.codexAvailable === false ? '' : 'hidden'}>Install Codex</a></p>` : `
    ${s.provider === 'custom' ? `<label for="s-base">Base URL</label><input class="field" id="s-base" value="${esc(s.base)}" placeholder="http://localhost:11434/v1">` : ''}
    <label for="s-key">API key</label><div><input class="field" id="s-key" type="password" autocomplete="off" value="${esc(profile().key)}" placeholder="${s.provider === 'custom' ? 'Optional' : 'Paste your API key'}">
    ${s.provider !== 'custom' ? `<p class="hint"><a href="${openai ? 'https://platform.openai.com/api-keys' : 'https://platform.claude.com/settings/keys'}" target="_blank" rel="noreferrer">Get a key from ${openai ? 'OpenAI' : 'Anthropic'}</a>. API usage is billed to that account.</p>` : ''}</div>
    <label for="s-model">Model</label><input class="field" id="s-model" value="${esc(profile().model)}" placeholder="Your installed model name">`}
    <span class="connection-label">Connection</span><div class="connection-actions"><button class="btn" id="reconnect">${S.reconnecting ? 'Connecting…' : S.ready ? 'Test again' : 'Connect'}</button>
    <a href="docs/ai-setup.md" target="_blank" rel="noopener">Setup guide</a></div>
    <p id="ai-connection-status" role="status" class="${S.aiError ? 'err' : 'muted'}">${esc(S.reconnecting ? (codex ? 'Finish sign-in in your browser if prompted.' : 'Sending a test request…') : S.aiError || (S.ready ? 'Connected' : ''))}</p>
  </fieldset>`;
}
function firstConnectionHTML() {
  return `<section class="first-connection"><h1>Connect AI to Wordy</h1>
    <p>For definitions, examples, and stories, start with your ChatGPT account or choose another provider.</p>
    ${connectionHTML()}
    <button class="btn ${S.ready ? '' : 't'}" id="finish-setup" ${S.reconnecting ? 'disabled' : ''}>${S.ready ? 'Open my notebook' : 'Set up later'}</button></section>`;
}
function promptFields(name) {
  const { label, template } = Vocab.prompts[name];
  const tags = [...new Set(template.match(/\{\{\w+\}\}/g) || [])];
  const saved = S.settings.prompts[name] || template, draft = promptDrafts[name] ?? saved;
  return `<textarea class="field" id="prompt-text" aria-label="${esc(label)} instructions" rows="8">${esc(draft)}</textarea>
    ${tags.length ? `<p class="muted">Wordy fills in ${tags.map(t => `<code>${t}</code>`).join(', ')} when it sends the request.</p>` : ''}
    <div class="prompt-actions"><button class="btn" id="prompt-save">Save prompt</button>
    <button class="btn q" id="prompt-reset">Restore default</button><span class="muted" id="prompt-state">${draft !== saved ? 'Unsaved changes' : ''}</span></div>`;
}
function settingsHTML() {
  const s = S.settings, dark = isDark();
  const sw = (obj, cur, kind, idx) => `<div class="sw">${Object.entries(obj).map(([k, v]) => `<button data-${kind}="${k}" class="${cur === k ? 'on' : ''}" style="--c:${v[idx]}" title="${k}"></button>`).join('')}</div>`;
  return `<div class="top">${expandBtn()}<h2 style="margin:0">Settings</h2></div>
  <div class="set glass">
    <span>Theme color</span>${sw(ACCENTS, s.accent, 'accent', dark ? 1 : 0)}
    <span>Need-work color</span>${sw(HLS, s.hl, 'hl', dark ? 2 : 0)}
    <label for="review-count">Words per card set</label><input class="field" id="review-count" type="number" inputmode="numeric" min="1" max="${Vocab.MAX_REVIEW_COUNT}" step="1" value="${s.reviewCount}">
    <span>Notebook file</span><p id="notebook-path" class="muted" title="New words and edits are saved here.">${esc(S.dataFile || 'Checking save location…')}</p>
    <span>Notebook files</span><div class="row-btns" style="margin:0"><button class="btn q" data-x="md">Markdown</button><button class="btn q" data-x="csv">CSV</button><button class="btn q" data-x="json">Backup JSON</button><label class="btn q file-pick">Import backup<input type="file" id="loadjson" accept=".json" aria-label="Import backup"></label></div>
  </div>
  ${connectionHTML()}
  <details class="glass prompt-editor" ${promptOpen ? 'open' : ''}><summary>AI prompts</summary>
    <label for="prompt-kind">Choose a prompt</label>
    <select class="pop" id="prompt-kind">${Object.entries(Vocab.prompts).map(([key, prompt]) => `<option value="${key}" ${key === promptName ? 'selected' : ''}>${esc(prompt.label)}</option>`).join('')}</select>
    <div id="prompt-fields">${promptFields(promptName)}</div>
  </details>
  <h2>Add many</h2>
  <div class="bulkbox glass">
    <textarea class="field" id="bulk" rows="6" placeholder="one per line — a phrase, or phrase, the sentence you saw it in" ${S.bulk ? 'disabled' : ''}>${esc(S.bulkText || '')}</textarea>
    <div class="row-btns" style="margin-top:10px;align-items:center">
      <button class="btn" id="bulkgo" ${S.bulk ? 'disabled' : ''}>${S.bulk ? `Adding ${S.bulkDone + 1} / ${S.bulkTotal}` : 'Add all'}</button>
      <label class="btn q file-pick">Import CSV<input type="file" id="bulkcsv" accept=".csv,.txt" aria-label="Import CSV"></label>
      <span class="muted" id="bulkstat">${esc(S.bulkMsg || '')}</span></div>
  </div>
  ${bulkRows()}`;
}
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

// ---------- render + events ----------
function render() {
  const editor = $('.prompt-editor');
  if (editor) promptOpen = editor.open;
  const onboarding = S.view === 'welcome' || S.view === 'connect';
  $('#app').className = onboarding ? 'welcome-screen' : FULL() ? 'quiz' : S.side ? '' : 'nosb';
  $('#side').hidden = FULL() || onboarding;
  $('#side').innerHTML = sideHTML();
  $('#main').innerHTML = S.view === 'welcome' ? welcomeHTML() : S.view === 'connect' ? firstConnectionHTML() : S.view === 'quiz' ? quizHTML() : S.view === 'learn' ? learnHTML() : S.view === 'settings' ? settingsHTML()
    : S.view === 'setup' || S.view === 'lsetup' ? setupHTML() : ledgerHTML();
  renderConn();
  if (S.view === 'ledger') { const c = $('#count'); if (c) c.textContent = visible().length + ' shown'; if (!S.pending && !S.editing && innerWidth > 700) $('#add')?.focus(); }
  if (S.view === 'quiz' && S.quiz.finished) $('#qdone')?.focus();
  placeThumbs(); renderFab();
}
function markSelection() {
  document.querySelectorAll('#rows tr.row').forEach(r => r.classList.toggle('sel', +r.dataset.id === S.sel));
  renderFab();
}
function rerender() { const r = $('#rows'); if (r) { r.innerHTML = rowsHTML(); $('#count').textContent = visible().length + ' shown'; placeThumbs(); } }

$('#resolve-save').addEventListener('click', () => {
  download('wordy-unsaved.json', pendingSave, 'application/json');
  if (!confirm('Keep the downloaded copy of your edits. Reload the last saved notebook?')) return;
  sessionStorage.removeItem(PENDING_SAVE); sessionStorage.removeItem('vocab.pendingRevision');
  pendingSave = null; location.reload();
});


$('#side').addEventListener('click', async ev => {
  if (ev.target.closest('#conn')) { S.view = 'settings'; return render(); }
  const b = ev.target.closest('button'); if (!b) return;
  if (b.id === 'quit') {
    if (pendingSave) { alert('Wait for your vocabulary changes to finish saving before quitting.'); return; }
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
  if (b.id === 'quizbtn') { S.view = 'setup'; S.editing = null; return render(); }
  if (b.id === 'learnbtn') { S.view = 'lsetup'; S.editing = null; return render(); }
  if (b.id === 'gear') { S.view = S.view === 'settings' ? 'ledger' : 'settings'; return render(); }
  if (b.id === 'collapse') { S.side = false; localStorage.setItem('vocab.side', '0'); return render(); }
  S.scope = b.dataset.k === 'cat' ? { kind: 'cat', cat: b.dataset.c } : { kind: b.dataset.k }; S.view = 'ledger'; S.editing = null; render();
});
$('#main').addEventListener('click', async ev => {
  const t = ev.target, b = t.closest('button');
  const say = t.closest('[data-say]'); if (say) { ev.stopPropagation(); return speak(say.dataset.say); }
  if (S.view === 'learn') return learnClick(t, b);
  if (b?.id === 'start-samples' || b?.id === 'start-empty') {
    if (b.id === 'start-samples') {
      for (const word of Vocab.starters) S.entries.push(Vocab.newEntry(word, S.entries));
    }
    S.view = 'connect'; localStorage.setItem('vocab.started', '1'); localStorage.setItem('vocab.aiSetupPending', '1'); render();
    return save();
  }
  if (b?.id === 'finish-setup') {
    localStorage.removeItem('vocab.aiSetupPending'); S.view = 'ledger'; return render();
  }
  if (b?.id === 'reconnect') return recheck(true);
  if (b?.id === 'expand') { S.side = true; localStorage.setItem('vocab.side', '1'); return render(); }
  const seg = t.closest('.seg');
  if (seg) { if (Date.now() - (seg._skip || 0) < 400) return; if (b?.dataset.v) selectSeg(seg, b); return; }
  const form = t.closest('.form');
  if (form) {
    if (t.matches('.udot')) { const u = +t.dataset.u; form.querySelectorAll('.udot').forEach(x => x.classList.toggle('on', +x.dataset.u <= u)); return; }
    if (b?.dataset.re) return regen(form, b.dataset.re, b);
    if (b?.dataset.q === 'retry') return bulkRetry(+b.dataset.i, form);
    if (!b || !b.dataset.a) return;
    const mode = form.dataset.mode, isNew = mode === 'new', isBulk = mode === 'bulk';
    const qit = isBulk ? S.bulkQ[+form.dataset.qi] : null;
    const e = isBulk ? qit.entry : isNew ? S.pending.entry : S.entries.find(x => x.id === S.editing);
    if (b.dataset.a === 'ask') return openChat(e.id);
    if (b.dataset.a === 'cancel' && isBulk) { qit.open = false; qit.status = 'skipped'; return render(); }
    if (b.dataset.a === 'save') {
      const updated = readForm(form, { ...e });
      if (!updated.phrase || !updated.meaning) return alert('Enter a phrase and a meaning before saving.');
      Object.assign(e, updated);
      if (isNew || isBulk) { e.id = S.entries.reduce((max, entry) => Math.max(max, entry.id), 0) + 1; S.entries.push(e); }
      await save();
      if (isBulk) { qit.open = false; qit.status = 'added'; return render(); }
    }
    if (b.dataset.a === 'delete') { if (!confirm('Delete "' + e.phrase + '"?')) return; S.entries = S.entries.filter(x => x !== e); await save(); }
    S.pending = null; S.editing = null; return render();
  }
  if (b?.id === 'qstart') return startQuiz();
  if (b?.id === 'lstart') return startLearn();
  if ((S.view === 'setup' || S.view === 'lsetup') && b?.dataset.f) {
    const learn = S.view === 'lsetup', c = learn ? S.learnCfg : S.quizCfg, f = b.dataset.f;
    if (f === 'all') { c.cats = []; c.flag = false; c.due = false; c.star = false; }
    else if (f === 'cat') c.cats = c.cats.includes(b.dataset.c) ? c.cats.filter(x => x !== b.dataset.c) : [...c.cats, b.dataset.c];
    else c[f] = !c[f];
    (learn ? saveLearnCfg : saveQuizCfg)(); return render();
  }
  if (b?.id === 'addbtn' || b?.id === 'add-manual') return add(b.id === 'add-manual');
  if (b?.id === 'bulkgo') return bulkAdd($('#bulk').value.split('\n'));
  if (b?.id === 'bulkclear') { S.bulkQ = []; return render(); }
  if (b?.dataset.q) {
    const i = +b.dataset.i, it = S.bulkQ[i]; if (!it) return;
    if (b.dataset.q === 'fix') { it.open = true; it.entry = it.entry || blankEntry(it.line); return render(); }
    if (b.dataset.q === 'retry') return bulkRetry(i, t.closest('.form'));
    if (b.dataset.q === 'skip') { it.open = false; it.status = 'skipped'; return render(); }
    if (b.dataset.q === 'merge') {
      if (Vocab.mergeSentence(it.dup, it.j)) { await save(); it.status = 'merged'; it.entry = it.dup; }
      else it.status = 'skipped';
      return render();
    }
  }
  const th = t.closest('th[data-sort]');
  if (th) { const k = th.dataset.sort; S.sortDir = S.sortKey === k ? (S.sortDir === 'asc' ? 'desc' : 'asc') : (k === 'use' ? 'desc' : 'asc'); S.sortKey = k; const sel = $('#sort'); if (sel) sel.value = ['phrase', 'use'].includes(k) ? k : 'new'; return rerender(); }
  const rv = t.closest('#review');
  if (rv) {
    if (b?.dataset.nav) return stepReview(+b.dataset.nav);
    if (t.closest('[data-edit]') && rv.dataset.id) {
      S.editing = +rv.dataset.id; S.pending = null; S.q = '';
      if (!visible().some(e => e.id === S.editing)) S.scope = { kind: 'all' };
      return render();
    }
    return;
  }
  if (b?.dataset.star) { const e = S.entries.find(x => x.id === +b.dataset.star); if (e) { e.star = !e.star; await save(); render(); } return; }
  const ask = t.closest('tr[data-ask]'); if (ask) return openChat(+ask.dataset.ask);
  const row = t.closest('tr.row');
  // select in place: re-rendering here would swallow the double-click that opens the editor
  if (row) { S.sel = +row.dataset.id; markSelection(); return; }
  if (S.view === 'ledger' && S.sel && !t.closest('.form') && !t.closest('#review')) { S.sel = null; markSelection(); }
  if (S.view === 'quiz') {
    if (b?.classList.contains('choice')) return answer(+b.dataset.i);
    if (b?.id === 'qnext') { nextQ(); return render(); }
    if (b?.id === 'qdone') { S.quiz = null; S.view = 'ledger'; await save(); return render(); }
  }
  if (S.view === 'settings' && b) {
    if (b.dataset.accent) { S.settings.accent = b.dataset.accent; saveSettings(); applyTheme(); return render(); }
    if (b.dataset.hl) { S.settings.hl = b.dataset.hl; saveSettings(); applyTheme(); return render(); }
    if (b.id === 'prompt-reset') {
      const field = $('#prompt-text');
      field.value = Vocab.prompts[promptName].template; field.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (b.id === 'prompt-save') {
      const field = $('#prompt-text'), template = Vocab.prompts[promptName].template;
      const text = field.value.trim() ? field.value : template;
      const prompts = { ...S.settings.prompts };
      if (text === template) delete prompts[promptName]; else prompts[promptName] = text;
      try { localStorage.setItem('vocab.settings', JSON.stringify({ ...S.settings, prompts })); }
      catch { return notify('Couldn’t save this prompt. Your edits are still here.'); }
      S.settings.prompts = prompts; delete promptDrafts[promptName];
      field.value = text; $('#prompt-state').textContent = ''; notify('Prompt saved'); return;
    }
    if (b.dataset.x === 'md') download('vocab_list.md', Vocab.toMarkdown(S.entries), 'text/markdown');
    if (b.dataset.x === 'csv') download('vocab.csv', '﻿' + Vocab.toCSV(S.entries), 'text/csv');
    if (b.dataset.x === 'json') {
      const preferences = Vocab.notebookPreferences({ ...S, reviewHistory: S.review.history });
      download('Wordy-backup.json', JSON.stringify({ version: 1, entries: S.entries, preferences }, null, 1), 'application/json');
    }
  }
});
$('#main').addEventListener('dblclick', ev => {
  const row = ev.target.closest('tr.row'); if (!row) return;
  S.editing = +row.dataset.id; S.sel = null; S.pending = null; render();
});
$('#main').addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'add') S.draft = t.value;
  if (t.id === 'review-count' && t.valueAsNumber > Vocab.MAX_REVIEW_COUNT) t.value = Vocab.MAX_REVIEW_COUNT;
  if (t.id === 'prompt-text') {
    promptDrafts[promptName] = t.value;
    $('#prompt-state').textContent = t.value === (S.settings.prompts[promptName] || Vocab.prompts[promptName].template) ? '' : 'Unsaved changes';
  }
  if (t.id === 'q') { S.q = t.value; rerender(); }
  if (t.id === 'bulk') S.bulkText = t.value;
  if (t.id === 's-model') { profile().model = t.value.trim(); S.ready = null; S.aiError = ''; saveSettings(); }
  if (t.id === 's-key') { profile().key = t.value.trim(); S.ready = null; S.aiError = ''; saveSettings(); }
  if (t.id === 's-base') { S.settings.base = t.value.trim(); profile().key = ''; $('#s-key').value = ''; S.ready = null; S.aiError = ''; saveSettings(); }
  if (['s-model', 's-key', 's-base'].includes(t.id)) renderConn();
});
$('#main').addEventListener('change', async ev => {
  const t = ev.target;
  if (t.id === 'prompt-kind') {
    promptName = t.value; $('#prompt-fields').innerHTML = promptFields(promptName);
  }
  if (t.id === 'review-count') {
    const n = Number.isSafeInteger(t.valueAsNumber) ? Vocab.reviewCount(t.valueAsNumber) : S.settings.reviewCount;
    if (n !== S.settings.reviewCount) {
      S.settings.reviewCount = n; saveSettings();
      S.review.ids = []; S.review.i = 0; S.review.dirty = true;
    }
    t.value = S.settings.reviewCount;
  }
  if (t.id === 'showex') { S.showEx = t.checked; localStorage.setItem('vocab.showEx', t.checked ? '1' : '0'); rerender(); }
  if (t.id === 'sort') { S.sortKey = t.value; S.sortDir = t.value === 'phrase' ? 'asc' : 'desc'; rerender(); }
  if (t.id === 'bulkcsv' && t.files[0]) t.files[0].text().then(importCSV);
  if (t.id === 'loadjson' && t.files[0]) {
    if (pendingSave || S.bulk || S.busy) { t.value = ''; return alert('Wait for the current changes to finish saving before importing.'); }
    let entries, prefs;
    try {
      const data = JSON.parse(await t.files[0].text());
      entries = Vocab.readNotebook(data);
      if (data.preferences !== undefined) prefs = Vocab.notebookPreferences(data.preferences);
    } catch (err) { t.value = ''; return alert('Could not open this backup. ' + err.message); }
    if (S.entries.length && !confirm(`Replace your ${S.entries.length} entries with the ${entries.length} in this backup${prefs ? ' and restore its preferences' : ''}?`)) { t.value = ''; return; }
    const firstImport = S.view === 'welcome';
    // Only apply preferences after the file is on disk. A stale tab must not overwrite a newer notebook.
    const response = await fetch(BRIDGE + '/save', {
      method: 'POST', headers: baseRevision ? { 'If-Match': baseRevision } : {},
      body: JSON.stringify({ version: 1, entries }),
    }).catch(() => null);
    if (!response?.ok) {
      t.value = '';
      return alert(response?.status === 412 ? 'This notebook changed in another tab. Reload it before importing.' : 'Wordy could not save the backup. Reopen the app and try again.');
    }
    baseRevision = response.headers.get('ETag');
    S.entries = entries; S.review = { ids: [], history: prefs?.reviewHistory || [], i: 0, dirty: true };
    localStorage.setItem('vocab.review', JSON.stringify(S.review.history));
    if (prefs) {
      if (prefs.settings) {
        const { profiles, ...settings } = prefs.settings;
        if (settings.base && settings.base !== S.settings.base && S.settings.profiles.custom) S.settings.profiles.custom.key = '';
        Object.assign(S.settings, settings);
        if (settings.bridgeModel) S.settings.modelChosen = true;
        for (const [provider, imported] of Object.entries(profiles))
          S.settings.profiles[provider] = { ...S.settings.profiles[provider], ...imported };
        S.ready = null; S.aiError = ''; saveSettings();
        for (const name of Object.keys(promptDrafts)) delete promptDrafts[name];
      }
      if (prefs.quizCfg) { Object.assign(S.quizCfg, prefs.quizCfg); saveQuizCfg(); }
      if (prefs.learnCfg) { Object.assign(S.learnCfg, prefs.learnCfg); saveLearnCfg(); }
      for (const key of ['showEx', 'side', 'chatPos', 'fabPos']) if (Object.hasOwn(prefs, key)) {
        S[key] = prefs[key];
        localStorage.setItem('vocab.' + key, typeof prefs[key] === 'boolean' ? (prefs[key] ? '1' : '0') : JSON.stringify(prefs[key]));
      }
      applyTheme();
    }
    localStorage.setItem('vocab.started', '1');
    S.pending = null; S.editing = null; S.sel = null; S.q = ''; S.scope = { kind: 'all' }; S.bulkQ = []; closeChat();
    if (firstImport) localStorage.setItem('vocab.aiSetupPending', '1');
    S.view = firstImport ? 'connect' : 'ledger'; render();
  }
});
document.addEventListener('mouseup', () => {
  if (S.view !== 'learn' || S.learn?.phase !== 'story') return;
  setTimeout(() => { const sel = selectionInProse(); if (sel) translateSelection(sel); }, 0);   // let the browser settle the selection first
});
document.addEventListener('keydown', ev => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName);
  if ((ev.metaKey || ev.ctrlKey) && (ev.key === 'i' || ev.key === 'I')) {   // ⌘I asks about whatever is in front of you
    const e = contextEntry(); if (e) { ev.preventDefault(); openChat(e.id); }
    return;
  }
  if (typing && ev.target.closest('#chat')) return;
  if (ev.key === 'Escape' && S.chat) return closeChat();
  if (S.view === 'quiz') {
    if (ev.key >= '1' && ev.key <= '4') return answer(+ev.key - 1);
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (S.quiz.finished) $('#qdone').click(); else if (S.quiz.answered !== null) { nextQ(); render(); } return; }
    if (ev.key === 'Escape') return $('#qdone').click();
    return;
  }
  if (S.view === 'learn') {
    const L = S.learn;
    if (ev.key === 'Escape') { S.learn = null; killPops(); S.view = 'ledger'; return render(); }
    if (L.phase === 'story') {
      if (ev.key === ' ') { ev.preventDefault(); return translatePassage(); }
      return;
    }
    if (L.phase !== 'cards') return;
    if (ev.key === 'ArrowLeft') { ev.preventDefault(); return stepCard(-1); }
    if (ev.key === 'ArrowRight') { ev.preventDefault(); return stepCard(1); }
    if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); L.shown[L.ci] = !L.shown[L.ci]; return render(); }
    return;
  }
  if (ev.key === 'Enter' && ev.target.id === 'add') return add();
  if (S.view === 'setup' || S.view === 'lsetup') {
    if (ev.key === 'Enter') { ev.preventDefault(); return S.view === 'lsetup' ? startLearn() : startQuiz(); }
    if (ev.key === 'Escape') { S.view = 'ledger'; return render(); }
  }
  if (typing) {
    if (ev.key === 'Escape' && ev.target.id === 'q') { S.q = ''; ev.target.value = ''; rerender(); ev.target.blur(); }
    else if (ev.key === 'Escape' && (S.pending || S.editing)) { S.pending = null; S.editing = null; render(); }
    return;
  }
  if (ev.key === '/') { ev.preventDefault(); $('#q')?.focus(); return; }
  if (ev.key === 'ArrowLeft') return stepReview(-1);
  if (ev.key === 'ArrowRight') return stepReview(1);
  if (ev.key === 'Escape') { if (S.pending || S.editing) { S.pending = null; S.editing = null; render(); } else if (S.sel) { S.sel = null; markSelection(); } }
});
load().then(() => {
  render();
  checkBridge().then(() => {
    if (S.settings.provider === 'bridge' && S.settings.autoConnect && S.codexAvailable && S.ready == null && !['welcome', 'connect'].includes(S.view)) void recheck();
  });
  setInterval(() => { if (!document.hidden || pendingSave) void checkBridge(); }, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkBridge(); });
}, () => {
  $('#main').innerHTML = '<p class="err" role="alert">Open Wordy from Applications to load your notebook.</p>';
});
