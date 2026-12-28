import { notebookVersion } from './runtime-defaults.mjs';

export const notebookDocument = (entries, inbox = []) => ({
  version: notebookVersion, entries, ...(inbox.length ? { inbox } : {}),
});

const CATS = [
  { key: 'formal', label: 'Formal' },
  { key: 'spoken', label: 'Everyday' },
  { key: 'slang', label: 'Slang' },
  { key: 'work', label: 'Work' },
  { key: 'specialized', label: 'Specialized' },
];
const label = k => (CATS.find(c => c.key === k) || {}).label || k;
export const usageFields = {
  tone: 'Tone', equivalent: 'In Chinese', alternative: 'At work', contrast: 'Compare', culture: 'Cultural context',
};

// Slang notes are optional. An incomplete AI answer must not prevent adding the word.
export function normalizeUsage(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const notes = {};
  for (const key of Object.keys(usageFields)) {
    if (typeof value[key] === 'string' && value[key].trim()) notes[key] = value[key].trim();
  }
  if (Object.keys(notes).length) return notes;
}

// Older notebooks may store the conversational translation separately from the gloss.
export function meaningLines(entry) {
  const usage = normalizeUsage(entry.usage);
  const primary = usage?.equivalent || entry.meaning;
  const secondary = usage?.tone || entry.note;
  return { primary, secondary: secondary === primary ? '' : secondary, usage };
}

const today = (d = new Date()) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

const starters = [
  { phrase: 'conk out', meaning: '突然坏掉；累得睡着了', category: 'spoken', use: 3,
    example: 'My laptop conked out halfway through the meeting.',
    example2: 'I conked out on the sofa before the movie ended.',
    note: '说机器就是“罢工了”，说人通常是“累得睡着了”。' },
  { phrase: 'hash out', meaning: '把细节谈妥', category: 'work', use: 4,
    example: 'Let’s hash out the details over lunch.',
    example2: 'We finally hashed out a deal.',
    note: '',
    usage: { tone: '常接 details 或 a plan，强调讨论出结果。', contrast: 'talk over 侧重交换意见，hash out 侧重把事情谈妥。' } },
  { phrase: 'get wind of', meaning: '听到风声', category: 'spoken', use: 3,
    example: 'How did the press get wind of the sale?',
    example2: 'Someone got wind of the surprise party.',
    note: '消息还没公开，就有人先听说了。' },
  { phrase: 'a tall order', meaning: '很难办到的事', category: 'work', use: 3,
    example: 'Finishing by Friday is a tall order.',
    example2: 'That’s a tall order for a team of two.',
    note: '',
    usage: { tone: '委婉地说对方的要求有点高。', alternative: 'That might be difficult by Friday.' } },
  { phrase: 'peter out', meaning: '逐渐减弱，最后消失', category: 'spoken', use: 3,
    example: 'The applause petered out.',
    example2: 'The trail petered out at the edge of the woods.',
    note: '强调慢慢停下来，和突然中断的 conk out 不同。' },
];

function readNotebook(data) {
  if (!Array.isArray(data?.entries) || (data.version != null && data.version !== notebookVersion))
    throw new Error('Choose a Wordy JSON backup.');
  const ids = new Set();
  return data.entries.map((e, index) => {
    const invalid = () => { throw new Error(`Check entry ${index + 1} in your backup. Its phrase, ID or study details are invalid.`); };
    if (!e || !Number.isSafeInteger(e.id) || e.id < 1 || ids.has(e.id) ||
        typeof e.phrase !== 'string' || !e.phrase.trim()) invalid();
    ids.add(e.id);
    const entry = { ...e };
    for (const field of ['meaning', 'ex1', 'ex2', 'note', 'topic', 'added']) {
      entry[field] ??= '';
      if (typeof entry[field] !== 'string') invalid();
    }
    entry.category ??= 'spoken';
    entry.use ??= 3;
    if (!CATS.some(c => c.key === entry.category) || !Number.isInteger(entry.use) || entry.use < 1 || entry.use > 5) invalid();
    if (e.srs != null && (typeof e.srs !== 'object' || Array.isArray(e.srs))) invalid();
    for (const field of ['star', 'flag']) if (entry[field] != null && typeof entry[field] !== 'boolean') invalid();
    // Preserve the v1 backup normalization order (new entries historically had another order).
    const { interval, hits, misses, due } = newSchedule();
    entry.srs = { interval, hits, misses, due, ...e.srs };
    if (['interval', 'hits', 'misses'].some(k => !Number.isSafeInteger(entry.srs[k]) || entry.srs[k] < 0) ||
        (entry.srs.due !== null && (typeof entry.srs.due !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.srs.due)))) invalid();
    return entry;
  });
}

function nextEntryId(entries) {
  return entries.reduce((max, entry) => Math.max(max, entry.id), 0) + 1;
}

function newSchedule() {
  return { interval: 0, due: null, misses: 0, hits: 0 };
}

// AI lookup and the manual form both produce an editable draft. Its ID is assigned
// when it joins the notebook, so two open drafts cannot reserve the same number.
function entryDraft(j, day = today()) {
  const usage = normalizeUsage(j.usage);
  return {
    phrase: j.phrase, meaning: j.meaning, category: j.category, topic: '', use: j.use, note: j.note,
    ex1: j.user_sentence || j.example, ex2: j.user_sentence ? j.example : j.example2, added: day, flag: false,
    srs: newSchedule(),
    ...(usage && { usage }),
  };
}

function appendEntry(entries, draft) {
  draft.id = nextEntryId(entries);
  entries.push(draft);
  return draft;
}

// Released standalone library callers can still construct an entry without appending it.
function newEntry(j, entries, day = today()) {
  return { id: nextEntryId(entries), ...entryDraft(j, day) };
}

function duplicateForDraft(result, entries) {
  return (result.duplicate_of && findDup(result.duplicate_of, entries)) || findDup(result.phrase, entries);
}

function usageRank(raw) {
  return Math.min(5, Math.max(1, parseInt(raw, 10) || 3));
}

// merging a duplicate keeps the existing entry and takes the new sentence as its second example
function mergeSentence(existing, incoming) {
  const s = String(incoming.user_sentence || '').trim();
  if (!s) return false;
  const seen = [existing.ex1, existing.ex2].map(x => String(x || '').trim().toLowerCase());
  if (seen.includes(s.toLowerCase())) return false;
  existing.ex2 = s;
  return true;
}
const findDup = (phrase, entries) => entries.find(e => e.phrase.toLowerCase() === phrase.toLowerCase());

export { CATS, starters, label, today, addDays, readNotebook, newEntry, mergeSentence, findDup, nextEntryId, entryDraft, appendEntry, duplicateForDraft, usageRank };
