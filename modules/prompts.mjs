import { CATS, normalizeUsage, usageRank } from './notebook.mjs';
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
const usageGuide = `Keep each field to one short line. Omit fields that add nothing. Use the sense in the example. Only add alternative, contrast or culture for a specific pitfall or reference that the tone line cannot cover.
"tone": one useful second line in natural Simplified Chinese, ideally under 20 characters. Show when to use it, how it sounds, or what makes the joke work. Never repeat the meaning. For example, 朋友间夸人发挥出色。
"alternative": a natural, neutral English way to express the same idea at work, only if useful.
"contrast": one easily confused English expression and a brief Chinese distinction.
"culture": for a meme or reference, explain in Chinese what makes it funny or recognizable. Avoid guessing its origin, popularity, or someone's intent.`;

function sceneTargets(list) {
  return list.map(e => {
    const context = [e.category, e.ex1 || e.ex2, e.note, e.usage?.tone].filter(Boolean);
    return `- ${e.phrase} (${e.meaning}) ${context.join(' | ')}`.trimEnd();
  }).join('\n');
}

const prompts = {
  entry: {
    label: 'Add or look up a word',
    template: `You maintain an English vocabulary notebook for a Chinese speaker living in the US. The user typed:
"""
{{text}}
"""
Rules for reading it: the phrase is the expression the user typed FIRST, before the first comma, dash or newline. If instead the whole text is one ordinary sentence with no phrase named in front (for example "i am not so up on this"), pick the single expression inside it that is worth learning ("up on") as the phrase, and treat the whole sentence as their sentence. A short set phrase on its own ("bite the bullet") is the phrase itself, not a sentence. The rest, if any, is a sentence where they saw it and may be an unfinished fragment. NEVER swap the phrase for a different word from the sentence. If the phrase is already in the existing list, still return it and fill duplicate_of.
This learner knows basic English. For a familiar word given alone, lead with its widely used US slang sense if one exists. For example, bare "cook" means perform brilliantly or be on a roll. Distinguish "I'm cooked" (I'm in trouble) and "let him cook" (give him a chance). Keep the expression the user entered. Otherwise give the ordinary meaning. Avoid hunting for obscure slang or metaphors. Context always wins, including literal uses like "I cook dinner."
Use one consistent sense for the Chinese meaning, category, frequency, usage and both examples.
The learner often sees only the meaning. Write what a Chinese speaker would naturally say in the same situation. Keep ordinary words precise. Make irony or a crucial warning clear even without the second line. For example, slang "cook" can be 这波太秀了！, "This is fine" as a meme can be 没事，问题不大。（反话）, and "shortfall" is 缺口，差额.
${slangSource} Use the note field for any caveat.
Return ONLY a JSON object, no prose, no code fence:
{
 "phrase": "the phrase in its base/dictionary form",
 "meaning": "the intended sense in concise natural Chinese",
 "category": "one of the category keys",
 "use": 1-5 integer, how often an average US adult would hear or use this in a normal week (5 = daily, 1 = rare),
 "note": "empty string unless a separate factual caveat is essential",
 "usage": object with tone for slang, idioms, memes and any word where a short explanation helps. Omit if there is nothing useful to add,
 "user_sentence": "the user's sentence, completed naturally if it was a fragment; empty string if they gave none",
 "example": "one new short natural sentence a native speaker would actually say, different from user_sentence",
 "example2": "a second new short natural sentence, a different situation from example",
 "duplicate_of": "exact existing phrase if this is already in the list (same phrase or trivially same form), else empty string",
 "skip": true ONLY if the text is not real English worth learning (gibberish, a typo you cannot resolve, a random string); otherwise omit this field
}
For the usage object:
${usageGuide}
Categories: {{categories}}.
Category guide: formal = written / news / formal speech; spoken = everyday conversation, idioms everyone knows; slang = youth, internet, memes, very informal; work = meetings, office, business news; specialized = topic-bound vocabulary you only use when that topic comes up.
Existing phrases: {{phrases}}`,
    values: (text, entries) => ({ text, categories: CATS.map(c => c.key + ' = ' + c.label).join('; '),
      phrases: entries.map(e => e.phrase).join(' | ') }),
  },
  usage: {
    label: 'Usage and cultural context',
    template: `Explain how this expression comes across in US English for a Chinese speaker.
Expression: {{phrase}}
Meaning: {{meaning}}
Examples: {{example1}} / {{example2}}
Note: {{note}}
${slangSource}
Return only a JSON object. Include tone. When a more natural Chinese translation would help, include "equivalent" as a short standalone translation in Simplified Chinese. Mark irony in the translation itself.
${usageGuide}`,
    values: e => ({ phrase: e.phrase, meaning: e.meaning, example1: e.ex1 || '', example2: e.ex2 || '', note: e.note || '' }),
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
    label: 'Learning scenes',
    template: `Write short scenes for an adult learning English. Cover all {{count}} target expressions, once each. Use one or two per scene. Give unrelated expressions separate scenes.
Use common, concrete words and short sentences (A2–B1) around the targets. Keep the target expressions themselves. Show what happens so the reader can infer the meaning. Use the saved examples and notes to pick the intended sense and tone. For slang and idioms, choose a situation where the figurative sense is clear. Avoid puns or a setting where the literal reading would also fit.
For everyday expressions, slang and work conversations, write 2–4 natural lines of dialogue or texts. Start each line with a short name and a colon. For formal or specialized vocabulary, write 2–3 plain explanatory sentences. Aim for 15–40 words per scene. No headings, extra idioms or definitions.
Wrap only the target expressions in double brackets, including any natural inflections. Return only a JSON array of strings. Example format:
["Alex: Can we meet at six?\\nSam: Is there any [[wiggle room]]? I work until six.\\nAlex: Sure. Seven is fine."]
Targets:
{{words}}`,
    values: list => ({ count: list.length, words: sceneTargets(list) }),
  },
  simplify: {
    label: 'Make a scene simpler',
    template: `Simplify this English scene for a learner. Use very short sentences and familiar words. Keep the same situation, meaning, tone and speakers. Preserve each target expression exactly once in double brackets, with natural inflections. If there are speakers, put each turn on its own line with the same name and a colon.
Return only a JSON array containing one string. No explanation.
Scene:
{{text}}
Targets:
{{words}}`,
    values: (text, list) => ({ text, words: sceneTargets(list) }),
  },
  translate: {
    label: 'Passage translation',
    template: `Translate this English passage into natural Simplified Chinese, for a Chinese speaker living in the US.
Match the register: if the English is casual or slangy, the Chinese should be too. Natural over literal. Keep speaker names in English and preserve line breaks.
Return only the translation, with the original speaker names. Omit explanations and pinyin.

{{text}}`,
    values: text => ({ text }),
  },
  chat: {
    label: 'Chat about a word',
    template: `You are helping a Chinese speaker living in the US understand an English expression from their vocabulary notebook.
phrase: {{phrase}}
meaning: {{meaning}}
examples: {{example1}} / {{example2}}{{note}}{{usage}}
${slangSource}
Answer in English, concrete and short (2–6 sentences unless asked for more). Add a Chinese gloss where it helps. Plain text, no markdown headings or bullet symbols.
Conversation so far:
{{conversation}}
Assistant:`,
    values: (e, messages) => ({ phrase: e.phrase, meaning: e.meaning, example1: e.ex1, example2: e.ex2,
      note: e.note ? '\nnote: ' + e.note : '',
      usage: e.usage ? '\nSaved usage notes: ' + JSON.stringify(normalizeUsage(e.usage) || {}) : '',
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

function parseObject(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) throw new Error('No JSON in model reply');
  return JSON.parse(m[0]);
}

export function parseUsage(text) {
  const usage = normalizeUsage(parseObject(text));
  if (!usage) throw new Error('No usage details came back. Try again.');
  return usage;
}

function parseAI(text) {
  const j = parseObject(text);
  if (!CATS.some(c => c.key === j.category)) j.category = 'spoken';
  j.use = usageRank(j.use);
  if (j.skip === true || j.skip === 'true') throw new Error('not a phrase worth adding');
  for (const k of ['phrase', 'meaning', 'note', 'user_sentence', 'example', 'example2', 'duplicate_of']) j[k] = String(j[k] || '').trim();
  if (!j.phrase || !j.meaning) throw new Error('The reply needs both a phrase and a meaning.');
  return j;
}

export { prompts, makePrompt, parseStory, parseQuiz, parseAI };
