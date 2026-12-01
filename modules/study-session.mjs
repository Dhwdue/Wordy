import { grade, makeQuestion } from './study.mjs';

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

export class LearnSession {
  #translations = new Map();

  constructor(words, passages = []) {
    this.words = words;
    this.passages = passages;
    this.phase = passages.length ? 'story' : 'cards';
    this.pi = this.ci = 0;
    this.shown = {};
  }

  get translation() { return this.#translations.get(this.pi); }

  nextPassage() {
    if (this.phase !== 'story') return;
    if (this.pi + 1 < this.passages.length) this.pi++;
    else this.phase = 'cards';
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
    this.#translations.set(this.pi, result);
    const text = this.passages[this.pi].map(part => typeof part === 'string' ? part : part.shown).join('');
    try {
      result.text = await translate(text);
    } catch (error) {
      result.error = error.message;
      result.visible = false;
    } finally {
      result.pending = false;
    }
  }
}
