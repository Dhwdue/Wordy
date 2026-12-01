import { CATS, label, today } from './notebook.mjs';

// ---- export ----
const cell = s => String(s || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
function toMarkdown(entries) {
  let out = '# Wordy\n';
  for (const c of CATS) {
    const rows = entries.filter(e => e.category === c.key);
    if (!rows.length) continue;
    out += `\n### ${c.label}\n\n| 单词/表达 | 最常见意思 | 例句 1 | 例句 2 |\n| --- | --- | --- | --- |\n`;
    for (const e of rows) out += `| ${cell(e.phrase)} | ${cell(e.meaning)} | ${cell(e.ex1)} | ${cell(e.ex2)} |\n`;
  }
  return out;
}
const csvq = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
function toCSV(entries) {
  const head = ['phrase', 'meaning', 'category', 'topic', 'use', 'note', 'example1', 'example2', 'added', 'need_work', 'starred', 'misses', 'hits'];
  const lines = [head.join(',')];
  for (const e of entries) lines.push([e.phrase, e.meaning, e.category, e.topic, e.use, e.note, e.ex1, e.ex2, e.added, e.flag, !!e.star, e.srs.misses, e.srs.hits].map(csvq).join(','));
  return lines.join('\n') + '\n';
}

// ---- import ----
function parseCSV(text) {
  const rows = [], t = text.replace(/^\uFEFF/, ''); let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
// A CSV with a "meaning" column (our own export) becomes entries directly; anything else becomes "phrase, sentence" lines for the AI.
function fromCSV(text, entries, day = today()) {
  const rows = parseCSV(text); if (!rows.length) return { entries: [], lines: [] };
  const head = rows[0].map(h => h.trim().toLowerCase());
  if (!head.includes('meaning')) return { entries: [], lines: rows.map(r => r.map(x => x.trim()).filter(Boolean).slice(0, 2).join(', ')) };
  const col = n => head.indexOf(n);
  let nextId = entries.reduce((m, e) => Math.max(m, e.id), 0);
  const out = [];
  for (const r of rows.slice(1)) {
    const g = n => (col(n) >= 0 ? r[col(n)] || '' : '').trim();
    if (!g('phrase')) continue;
    out.push({ id: ++nextId, phrase: g('phrase'), meaning: g('meaning'), category: CATS.some(c => c.key === g('category')) ? g('category') : 'spoken', topic: '',
      use: Math.min(5, Math.max(1, parseInt(g('use'), 10) || 3)), note: g('note'), ex1: g('example1') || g('example'), ex2: g('example2'), added: g('added') || day,
      flag: g('need_work') === 'true', star: g('starred') === 'true', srs: { interval: 0, due: null, misses: Math.max(0, parseInt(g('misses'), 10) || 0), hits: Math.max(0, parseInt(g('hits'), 10) || 0) } });
  }
  return { entries: out, lines: [] };
}

export { toMarkdown, toCSV, parseCSV, fromCSV };
