import { grade, makeQuestion } from './study.mjs';
import { matchPhrase } from './phrases.mjs';
import { parseStory } from './prompts.mjs';

export class QuizSession {
  #queue;
  #all;
  #blanks;

  constructor(words, all, label, blanks = {}) {
    this.order = words;
    this.label = label;
    this.#all = all;
    this.#blanks = blanks || {};
    this.#queue = words.map(entry => ({ entry, missed: false, consecutive: 0 }));
    this.mark = {};
    this.done = this.streak = this.best = 0;
    this.q = null;
    this.answered = null;
    this.advance();
  }

  get total() { return this.order.length; }
  get finished() { return this.q === null; }
  get retrying() { return this.#queue[0]?.missed === true; }

  advance() {
    if (this.q && this.answered === null) return;
    const entry = this.#queue[0]?.entry;
    if (entry) {
      const key = entry.phrase.toLowerCase();
      const blank = Object.hasOwn(this.#blanks, key) ? this.#blanks[key] : undefined;
      this.q = makeQuestion(entry, this.#all, null, blank);
    } else this.q = null;
    this.answered = null;
  }

  answer(index, day) {
    if (this.answered !== null || !this.q?.choices[index]) return false;
    const item = this.#queue.shift();
    const correct = this.q.choices[index].ok;
    this.answered = index;
    if (correct) {
      this.mark[item.entry.id] ??= 'd';
      this.best = Math.max(this.best, ++this.streak);
      item.consecutive++;
      if (!item.missed || item.consecutive === 2) {
        this.done++;
        grade(item.entry, !item.missed, day);
        return true;
      }
    } else {
      this.mark[item.entry.id] = 'x';
      this.streak = item.consecutive = 0;
      item.missed = true;
    }
    this.#queue.splice(Math.min(3, this.#queue.length), 0, item);
    return true;
  }
}

export const SCENE_BATCH_SIZE = 10;
const sceneTargets = parts => parts.filter(part => part.entry).map(part => part.entry);

// An omitted expression can still appear in context using its saved example.
// Entries without a usable sentence remain in the full deck of cards.
export function learningScenes(reply, words, customStory = false) {
  const { passages } = parseStory(reply, words);
  const included = new Set();
  const scenes = [];
  for (const parts of passages) {
    const targets = sceneTargets(parts);
    if (!customStory && (targets.length > 2 || targets.some(entry => included.has(entry)))) continue;
    scenes.push(parts);
    for (const entry of targets) included.add(entry);
  }
  for (const entry of words) {
    if (included.has(entry)) continue;
    for (const example of [entry.ex1, entry.ex2]) {
      const match = example && matchPhrase(example, entry.phrase);
      if (!match) continue;
      const [start, end] = match;
      scenes.push([example.slice(0, start), { entry, shown: example.slice(start, end) }, example.slice(end)]);
      break;
    }
  }
  if (!scenes.length) throw new Error('No short scenes were available.');
  return scenes;
}

export class LearnSession {
  #translations = new Map();
  #rewrites = new Map();
  #covered;

  constructor(words, passages = []) {
    this.words = words;
    this.passages = passages;
    this.#covered = Math.min(words.length, SCENE_BATCH_SIZE);
    this.loading = false;
    this.loadError = '';
    this.phase = passages.length ? 'story' : 'cards';
    this.pi = this.ci = 0;
    this.shown = {};
    this.usage = new Map();
  }

  get hasMoreWords() { return this.#covered < this.words.length; }
  get rewrite() { return this.#rewrites.get(this.pi); }
  get parts() { return this.rewrite?.visible ? this.rewrite.parts : this.passages[this.pi]; }
  get text() { return this.parts.map(part => typeof part === 'string' ? part : part.shown).join(''); }
  get translation() { return this.#translations.get(this.parts); }

  async nextPassage(writeScenes) {
    if (this.phase !== 'story' || this.loading) return;
    if (this.pi + 1 < this.passages.length) { this.pi++; return; }
    if (!this.hasMoreWords) return this.skipToCards();
    const next = this.words.slice(this.#covered, this.#covered + SCENE_BATCH_SIZE);
    this.loading = true;
    this.loadError = '';
    try {
      const scenes = await writeScenes(next);
      if (this.phase !== 'story') return;
      this.passages.push(...scenes);
      this.#covered += next.length;
      this.pi++;
    } catch (error) {
      this.loadError = error.message;
    } finally {
      this.loading = false;
    }
  }

  skipToCards() {
    if (this.phase === 'story') this.phase = 'cards';
  }

  async toggleSimpler(simplify) {
    if (this.phase !== 'story' || this.rewrite?.pending) return;
    if (this.rewrite?.parts) {
      this.rewrite.visible = !this.rewrite.visible;
      return;
    }
    const targets = [...new Set(sceneTargets(this.parts))];
    const result = { pending: true, visible: false, error: '' };
    this.#rewrites.set(this.pi, result);
    try {
      const reply = await simplify(this.text, targets);
      const { passages, missing } = parseStory(reply, targets);
      if (passages.length !== 1 || missing.length) throw new Error('The simpler scene missed a word. Try again.');
      result.parts = passages[0];
      result.visible = true;
    } catch (error) {
      result.error = error.message;
    } finally {
      result.pending = false;
    }
  }

  stepCard(direction) {
    if (this.phase !== 'cards') return;
    if (this.ci + direction >= this.words.length) this.phase = 'done';
    else this.ci = Math.max(0, this.ci + direction);
  }

  reveal() {
    if (this.phase === 'cards') this.shown[this.ci] = !this.shown[this.ci];
  }

  async toggleTranslation(translate) {
    if (this.phase !== 'story' || this.translation?.pending) return;
    if (this.translation?.text) {
      this.translation.visible = !this.translation.visible;
      return;
    }
    // A reader may move on while a translation is in flight.
    const result = { pending: true, visible: true, text: '', error: '' };
    this.#translations.set(this.parts, result);
    try {
      result.text = await translate(this.text);
    } catch (error) {
      result.error = error.message;
      result.visible = false;
    } finally {
      result.pending = false;
    }
  }
}
