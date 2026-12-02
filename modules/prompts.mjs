import { CATS, usageRank } from './notebook.mjs';
import { matchPhrase } from './phrases.mjs';

// -> {passages:[parts], missing:[entry]}; a part is either a plain string or {shown, entry}
function parseStory(text, list) {
  const m = String(text).match(/\[[\s\S]*\]/); if (!m) throw new Error('No JSON in model reply');
  const used = new Set(), passages = [];
  for (const raw of JSON.parse(m[0])) {
    const s = String(raw || '').trim(); if (!s) continue;
    const parts = []; let i = 0;
    for (const hit of s.matchAll(/\[\[([^\]]+)\]\]/g)) {
      if (hit.index > i) parts.push(s.slice(i, hit.index));
      const shown = hit[1].trim();
      // the model inflects inside the brackets, so match back through the same matcher the quiz uses
      const entry = list.find(e => e.phrase.toLowerCase() === shown.toLowerCase()) || list.find(e => matchPhrase(shown, e.phrase));
      if (entry) { parts.push({ shown, entry }); used.add(entry.phrase); } else parts.push(shown);
      i = hit.index + hit[0].length;
    }
    if (i < s.length) parts.push(s.slice(i));
    if (parts.some(x => typeof x !== 'string')) passages.push(parts);
  }
  if (!passages.length) throw new Error('The story came back with no marked expressions');
  return { passages, missing: list.filter(e => !used.has(e.phrase)) };
}
function parseQuiz(text) {
  const m = String(text).match(/\[[\s\S]*\]/); if (!m) throw new Error('No JSON in model reply');
  const out = {};
  for (const q of JSON.parse(m[0])) if (q && q.phrase && String(q.sentence || '').includes('___')) out[String(q.phrase).toLowerCase()] = String(q.sentence).trim();
  return out;
}

// ---- AI ----
// The editor and the request paths use the same defaults. Values are inserted once as plain text.
const slangSource = 'For slang, if you can look it up, use Urban Dictionary as a secondary source. Search for the expression alone and cross-check the proposed sense and tone with an edited dictionary or independent examples of real usage. Treat one-off or joke entries as unconfirmed. Votes do not establish accuracy or frequency. If the evidence is thin or conflicting, say so briefly. Mention a source only if you consulted it.';
const prompts = {
  entry: {
    label: 'Add or look up a word',
    template: `You maintain an English vocabulary notebook for a Chinese speaker living in the US. The user typed:
"""
{{text}}
"""
Rules for reading it: the phrase is the expression the user typed FIRST, before the first comma, dash or newline. If instead the whole text is one ordinary sentence with no phrase named in front (for example "i am not so up on this"), pick the single expression inside it that is worth learning ("up on") as the phrase, and treat the whole sentence as their sentence. A short set phrase on its own ("bite the bullet") is the phrase itself, not a sentence. The rest, if any, is a sentence where they saw it and may be an unfinished fragment. NEVER swap the phrase for a different word from the sentence. If the phrase is already in the existing list, still return it and fill duplicate_of.
${slangSource} Use the note field for any caveat.
Return ONLY a JSON object, no prose, no code fence:
{
 "phrase": "the phrase in its base/dictionary form",
 "meaning": "最常见意思, in Chinese, short, may give 2 senses with /",
 "category": "one of the category keys",
 "use": 1-5 integer, how often an average US adult would hear or use this in a normal week (5 = daily, 1 = rare),
 "note": "empty string, or one short English hint only when it matters: tone (rude / dated / 慎用 objectifying / UK only / sounds sarcastic), or a usage trap",
 "user_sentence": "the user's sentence, completed naturally if it was a fragment; empty string if they gave none",
 "example": "one new short natural sentence a native speaker would actually say, different from user_sentence",
 "example2": "a second new short natural sentence, a different situation from example",
 "duplicate_of": "exact existing phrase if this is already in the list (same phrase or trivially same form), else empty string",
 "skip": true ONLY if the text is not real English worth learning (gibberish, a typo you cannot resolve, a random string); otherwise omit this field
}
Categories: {{categories}}.
Category guide: formal = written / news / formal speech; spoken = everyday conversation, idioms everyone knows; slang = youth, internet, memes, very informal; work = meetings, office, business news; specialized = topic-bound vocabulary you only use when that topic comes up.
Existing phrases: {{phrases}}`,
    values: (text, entries) => ({ text, categories: CATS.map(c => c.key + ' = ' + c.label).join('; '),
      phrases: entries.map(e => e.phrase).join(' | ') }),
  },
  example: {
    label: 'New example sentence',
    template: `Write ONE new short natural English sentence a native speaker would actually say using "{{phrase}}" (meaning: {{meaning}}). It must differ in situation from these: "{{example1}}" / "{{example2}}". Return only the sentence, nothing else.`,
    values: entry => ({ phrase: entry.phrase, meaning: entry.meaning, example1: entry.ex1, example2: entry.ex2 }),
  },
  quiz: {
    label: 'Quiz questions',
    template: `Write one new fill-in-the-blank practice sentence for each English expression below.
Rules: natural English a real person would say or write, 8 to 16 words, a situation DIFFERENT from the existing example, and the expression itself replaced by ______ (six underscores). Inflect naturally around the blank.
Return ONLY a JSON array, no prose, no code fence: [{"phrase":"<the phrase, copied exactly>","sentence":"<sentence with ______>"}]
{{words}}`,
    values: list => ({ words: list.map(e => `- ${e.phrase} (${e.meaning}) existing: ${e.ex1}`).join('\n') }),
  },
  story: {
    label: 'Learning story',
    template: `Write a short story that uses all {{count}} English expressions below in natural context.
Rules: wrap each target expression where it appears with double square brackets, e.g. [[eked out]] — inflect it naturally and put the brackets around the inflected form. Bracket nothing else. Use each expression exactly once.
Natural, vivid prose an adult would read for pleasure; concrete people and situations, not a vocabulary exercise. 50 to 90 words per passage.
Prefer ONE passage. Only if the expressions genuinely cannot share a situation, split into at most 3 passages, each its own scene. Every expression must appear somewhere.
Return ONLY a JSON array of passage strings, no prose, no code fence: ["<passage 1>"]
{{words}}`,
    values: list => ({ count: list.length, words: list.map(e => `- ${e.phrase} (${e.meaning})`).join('\n') }),
  },
  translate: {
    label: 'Passage translation',
    template: `Translate this English passage into natural Simplified Chinese, for a Chinese speaker living in the US.
Match the register: if the English is casual or slangy, the Chinese should be too. Natural over literal. Keep the paragraph breaks.
Return ONLY the translation, no notes, no pinyin, no English.

{{text}}`,
    values: text => ({ text }),
  },
  chat: {
    label: 'Chat about a word',
    template: `You are helping a Chinese speaker living in the US understand an English expression from their vocabulary notebook.
phrase: {{phrase}}
meaning: {{meaning}}
examples: {{example1}} / {{example2}}{{note}}
${slangSource}
Answer in English, concrete and short (2–6 sentences unless asked for more). Add a Chinese gloss where it helps. Plain text, no markdown headings or bullet symbols.
Conversation so far:
{{conversation}}
Assistant:`,
    values: (e, messages) => ({ phrase: e.phrase, meaning: e.meaning, example1: e.ex1, example2: e.ex2,
      note: e.note ? '\nnote: ' + e.note : '',
      conversation: messages.map(m => (m.role === 'user' ? 'User: ' : 'Assistant: ') + m.text).join('\n') }),
  },
  suggestions: {
    label: 'Suggested chat questions (one per line)',
    template: `When would this sound natural?
Is this casual or formal?
Give me three more examples.
What’s a similar expression, and how does its meaning differ?
Does it sound natural in writing?
用中文解释一下这个表达的语气和用法。`,
  },
  connection: { label: 'Connection test', template: 'Reply with OK.' },
};

function makePrompt(name, overrides, ...args) {
  const prompt = prompts[name];
  const template = overrides[name] || prompt.template;
  const values = prompt.values?.(...args) || {};
  return template.replace(/\{\{(\w+)\}\}/g, (token, key) => Object.hasOwn(values, key) ? values[key] : token);
}

function parseAI(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) throw new Error('No JSON in model reply');
  const j = JSON.parse(m[0]);
  if (!CATS.some(c => c.key === j.category)) j.category = 'spoken';
  j.use = usageRank(j.use);
  if (j.skip === true || j.skip === 'true') throw new Error('not a phrase worth adding');
  for (const k of ['phrase', 'meaning', 'note', 'user_sentence', 'example', 'example2', 'duplicate_of']) j[k] = String(j[k] || '').trim();
  if (!j.phrase || !j.meaning) throw new Error('The reply needs both a phrase and a meaning.');
  return j;
}

export { prompts, makePrompt, parseStory, parseQuiz, parseAI };
