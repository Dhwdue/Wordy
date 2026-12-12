import { CATS, label } from './notebook.mjs';
import { hasStudyScope, isDue, poolSize } from './study.mjs';
import { esc, bold, segHTML } from './ui.mjs';
import { spk } from './speech.mjs';
import { usageHTML } from './usage.mjs';

const QCOUNTS = [['5', '5'], ['10', '10'], ['20', '20'], ['0', 'All']];
export function studyLabel(c) {
  const p = c.cats.map(k => label(k));
  if (c.flag) p.push('Need work');
  if (c.star) p.push('Starred');
  if (c.due) p.push('Due today');
  return p.length ? p.join(', ') : 'All';
}
export function setupHTML(learn, c, entries, { busy, configured, expand }) {
  const cnt = f => entries.filter(f).length;
  const chip = (on, lab, n, attr) => `<button aria-pressed="${!!on}" class="chip ${on ? 'on' : ''}" ${attr}>${lab}${n === undefined ? '' : `<i>${n}</i>`}</button>`;
  const pool = poolSize(entries, c);
  return `<div class="top">${expand}<h2>${learn ? 'Learn' : 'Quiz'}</h2></div>
  <div class="sheet glass">
    <div class="srow"><span class="lab">${learn ? 'Words' : 'Questions'}</span><div>${segHTML(learn ? 'ln' : 'qn', QCOUNTS, String(c.n))}</div></div>
    <div class="srow"><span class="lab">From</span><div class="chips">
      ${chip(!hasStudyScope(c), 'All', entries.length, 'data-f="all"')}
      ${CATS.map(x => chip(c.cats.includes(x.key), x.label, cnt(e => e.category === x.key), `data-f="cat" data-c="${x.key}"`)).join('')}
      ${chip(c.flag, '<mark>Need work</mark>', cnt(e => e.flag), 'data-f="flag"')}
      ${chip(c.star, '<span class="star on">★</span> Starred', cnt(e => e.star), 'data-f="star"')}
      ${chip(c.due, 'Due today', cnt(e => isDue(e)), 'data-f="due"')}
    </div></div>
    ${learn || !configured ? '' : `<div class="srow"><span class="lab">Sentences</span><div>${segHTML('qsrc', [['examples', 'My examples'], ['ai', 'AI writes new ones']], c.src)}</div></div>`}
    <div class="study-start">
      <button class="btn" id="${learn ? 'lstart' : 'qstart'}" ${busy || !pool ? 'disabled' : ''}>${busy ? (learn ? 'Writing scenes…' : 'Writing questions…') : 'Start'}</button>
      ${pool ? '' : '<span class="muted">Nothing matches this selection.</span>'}
      ${learn && configured ? '<span class="muted">Read short scenes, then review the cards.</span>' : ''}
    </div>
  </div>`;
}
export function quizHTML(z) {
  const strip = z.total <= 30 ? `<div class="prog">${z.order.map(e => `<i class="${z.mark[e.id] || ''}"></i>`).join('')}</div>` : '';
  let body;
  if (z.finished) {
    const right = z.order.filter(e => z.mark[e.id] === 'd').length;
    body = `<div class="card glass done"><div class="q">Done</div>
      <div class="ctx">${right} of ${z.total} right first try · best streak ${z.best}</div>
      <table class="sum">${z.order.map(e => `<tr data-ask="${e.id}"><td class="ph">${esc(e.phrase)}${spk(e.phrase)}</td><td>${esc(e.meaning)}<div class="muted fine">${bold(e.ex1, e.phrase) || esc(e.ex1)}${spk(e.ex1)}</div></td><td class="${z.mark[e.id] === 'x' ? 'no' : 'ok'}">${z.mark[e.id] === 'x' ? 'missed' : z.mark[e.id] === 'd' ? 'right' : ''}
        <button class="star ${e.star ? 'on' : ''}" data-star="${e.id}" title="Keep in the starred list">★</button></td></tr>`).join('')}</table>
      <div class="study-actions"><button class="btn" id="qback">Back to list</button></div></div>`;
  } else {
    const q = z.q, a = z.answered, e = q.entry;
    const english = q.type !== 'meaning';   // when the options are English they can each be spoken
    const ch = q.choices.map((c, i) => `<button class="choice ${a === null ? '' : c.ok ? 'ok' : i === a ? 'bad' : ''}" data-i="${i}" ${a === null ? '' : 'disabled'}><em>${i + 1}</em><span>${esc(c.text)}${english ? spk(c.text) : ''}</span></button>`).join('');
    const after = a === null ? `<div class="after answer-hint">Press ${q.choices.length === 1 ? '1' : '1–' + q.choices.length}${z.retrying ? ' · missed earlier, needs two in a row' : ''}</div>`
      : `<div class="after"><div class="v">${q.choices[a].ok ? 'Right.' : 'Not quite.'} <b>${esc(e.phrase)}</b>${spk(e.phrase)} — ${esc(e.meaning)}${e.note ? ` <span class="muted">· ${esc(e.note)}</span>` : ''}</div>
         ${[e.ex1, e.ex2].filter(Boolean).map(x => `<div class="ex">${bold(x, e.phrase) || esc(x)}${spk(x)}</div>`).join('')}
         <div class="study-actions"><button class="btn" id="qnext">Next</button></div></div>`;
    body = `<div class="card glass"><div class="q">${esc(q.prompt)}${q.type === 'phrase' ? '' : spk(q.prompt)}</div><div class="ctx">${esc(q.hint)}</div>${ch}${after}</div>`;
  }
  return `<div class="qtop"><button id="qdone">‹ Done</button><span>${z.done} / ${z.total} · streak ${z.streak}</span><span>${esc(z.label)}</span></div><div class="qwrap">${strip}${body}</div>`;
}

// English and Chinese share line breaks and speaker columns. Only marked English is interactive.
function sceneHTML(parts) {
  const lines = parts.map((part, index) => typeof part === 'string' ? esc(part)
    : `<button class="tw" data-k="${index}">${esc(part.shown.replace(/\s+/g, ' '))}</button>`)
    .join('').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return lines.map(line => {
    const turn = lines.length > 1 && line.match(/^([\p{L}][\p{L}.’-]{0,20})[:：]\s*(.+)$/u);
    if (!turn) return `<p>${line}</p>`;
    return `<p class="scene-line"><span class="scene-speaker">${turn[1]}</span><span>${turn[2]}</span></p>`;
  }).join('');
}

export function learnHTML(L, scope, { busy, configured, canListen, listening }) {
  const top = (mid, right) => `<div class="qtop"><button id="ldone">‹ Done</button><span>${mid}</span><span>${right}</span></div>`;

  if (L.phase === 'done') {
    return top('', esc(scope)) + `<div class="qwrap"><div class="card glass done">
      <div class="q">Read through</div>
      <div class="ctx">${L.words.length} word${L.words.length === 1 ? '' : 's'}</div>
      <table class="sum">${L.words.map(e => `<tr data-ask="${e.id}"><td class="ph">${esc(e.phrase)}${spk(e.phrase)}</td><td>${esc(e.meaning)}</td></tr>`).join('')}</table>
      <div class="study-actions study-pair">
        <button class="btn" id="ltest" ${busy ? 'disabled' : ''}>${busy ? 'Writing questions…' : 'Test these now'}</button>
        <button class="btn q" id="ldone2">Back to list</button></div>
    </div></div>`;
  }

  if (L.phase === 'cards') {
    const e = L.words[L.ci], shown = !!L.shown[L.ci];
    return top(`${L.ci + 1} / ${L.words.length}`, esc(scope)) + `<div class="qwrap"><div class="lwrap">
      <div class="lcard">
        <div class="lphrase">${esc(e.phrase)}${spk(e.phrase)}</div>
        <div class="lmeta">${esc(label(e.category))}${e.flag ? ' · need work' : ''}</div>
        <div aria-hidden="${!shown}" class="lback ${shown ? 'on' : ''}"><div class="m">${esc(e.meaning)}</div>
          ${e.ex1 ? `<div class="x">${bold(e.ex1, e.phrase) || esc(e.ex1)}${spk(e.ex1)}</div>` : ''}
          ${e.note ? `<div class="x">${esc(e.note)}</div>` : ''}
          ${shown ? usageHTML(e, { configured, preview: L.usage.get(e.id) }) : ''}</div>
      </div></div></div>
      <div class="ltray">
        <button class="arw ${L.ci ? '' : 'off'}" id="lprev" title="Previous">‹</button>
        <button class="btn ${shown ? 'q' : ''}" id="lshow" aria-expanded="${shown}">${shown ? 'Hide meaning' : 'Show meaning'}</button>
        <button class="arw" id="lnextc" title="Next">›</button>
      </div>`;
  }

  const last = !L.hasMoreWords && L.pi + 1 === L.passages.length;
  const count = 'Scene ' + (L.pi + 1) + (L.hasMoreWords ? '' : ' of ' + L.passages.length);
  const simplifyLabel = L.rewrite?.pending ? 'Simplifying…' : L.rewrite?.visible ? 'Show original' : 'Make it simpler';
  const error = L.loadError || L.rewrite?.error || L.translation?.error;
  return top(count, last ? '' : '<button id="lskip">Skip to cards</button>') + `<div class="qwrap"><div class="lwrap">
    <div class="prose scene">${sceneHTML(L.parts)}</div>
    ${L.translation?.visible ? `<div class="ltrans scene" lang="zh-CN">${L.translation.pending ? '<p class="muted">Translating…</p>'
      : sceneHTML([L.translation.text])}</div>` : ''}
    ${error ? `<p class="scene-error err" role="alert">${esc(error)}</p>` : ''}
  </div></div><div class="ltray scene-actions">
    <button class="btn q" id="ltrans" ${L.translation?.pending ? 'disabled' : ''}>${L.translation?.visible && !L.translation?.pending ? 'Hide 中文' : '中文'}</button>
    ${canListen ? `<button class="btn q" id="llisten">${listening ? 'Stop' : 'Listen'}</button>` : ''}
    <button class="btn q" id="lsimplify" ${L.rewrite?.pending ? 'disabled' : ''}>${simplifyLabel}</button>
    <button class="btn" id="lnext" ${L.loading ? 'disabled' : ''}>${L.loading ? 'Writing scenes…' : last ? 'Now the cards' : 'Next scene'}</button>
  </div>`;
}
