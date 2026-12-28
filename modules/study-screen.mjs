import { $, esc } from './ui.mjs';
import { spk } from './speech.mjs';
import { loadUsage } from './usage.mjs';
import { entryDraft, appendEntry, findDup, label } from './notebook.mjs';
import { parseAI, parseQuiz } from './prompts.mjs';
import { hasStudyScope, pickSession } from './study.mjs';
import { QuizSession, LearnSession, learningScenes, SCENE_BATCH_SIZE } from './study-session.mjs';
import { studyLabel, setupHTML, quizHTML, learnHTML } from './study-view.mjs';

// Study owns in-flight lessons and quiz rounds. The shell supplies navigation,
// the live notebook and saved study options; neither session depends on the DOM.
export function createStudyScreen({ entries, configs, persist, ask, configured, customStory, speech, save, navigate, render, view }) {
  let quiz, lesson, pending, listening = false;

  async function writeScenes(words) {
    const custom = customStory();
    return learningScenes(await ask('story', words), words, custom);
  }

  async function start(learn, explicit) {
    if (pending) return;
    const cfg = learn ? configs.learn : configs.quiz;
    const words = explicit || pickSession(entries(), { ...cfg, n: +cfg.n || entries().length });
    if (!words.length) return;
    if (!explicit) persist(learn ? 'learnCfg' : 'quizCfg', cfg);
    const request = { view: view() };
    pending = request;
    let generated;
    if (configured() && (learn || cfg.src === 'ai')) {
      render();
      try {
        generated = learn ? await writeScenes(words.slice(0, SCENE_BATCH_SIZE)) : parseQuiz(await ask('quiz', words));
      } catch (error) {
        if (pending !== request) return;
        alert(learn ? 'Could not write the scenes (' + error.message + '). Going straight to the cards.'
          : 'Could not write questions (' + error.message + '). Using your own examples instead.');
      }
    }
    if (pending !== request || view() !== request.view) return;
    pending = null;
    if (learn) lesson = new LearnSession(words, generated);
    else quiz = new QuizSession(words, entries(), explicit ? 'Just learned' : studyLabel(cfg), generated);
    navigate(learn ? 'learn' : 'quiz');
  }

  function leave() {
    if (view() === 'quiz') save();
    navigate('ledger');
  }

  function advanceQuiz() {
    quiz.advance();
    if (quiz.finished) save();
    render();
  }

  function listen() {
    if (listening) { speech.stop(); return; }
    const lines = [...document.querySelectorAll('.prose p')];
    const text = lines.map(line => (line.querySelector('.scene-speaker + span') || line).textContent).join('\n');
    listening = true;
    $('#llisten').textContent = 'Stop';
    speech.speak(text, () => {
      listening = false;
      const button = $('#llisten');
      if (button) button.textContent = 'Listen';
    });
  }

  async function sceneAction(id) {
    killPops();
    if (id === 'llisten') return listen();
    if (id !== 'ltrans') speech.stop();
    if (id === 'lskip') { lesson.skipToCards(); render(); return; }
    const current = lesson;
    const scene = current.pi;
    const parts = current.parts;
    let done;
    if (id === 'lnext') done = current.nextPassage(writeScenes);
    if (id === 'lsimplify') done = current.toggleSimpler((text, targets) => ask('simplify', text, targets));
    if (id === 'ltrans') done = current.toggleTranslation(text => ask('translate', text));
    if (current.loading || current.rewrite?.pending || current.translation?.pending) {
      render();
      await done;
      if (lesson !== current || current.phase !== 'story') return;
      if (id !== 'lnext' && current.pi !== scene) return;
      if (id === 'ltrans' && current.parts !== parts) return;
      if (current.parts !== parts) speech.stop();
    }
    render();
  }

  // ---- pop-ups that sit outside #main, so a re-render cannot wipe them ----
  const killPops = () => { document.querySelectorAll('.peek').forEach(x => x.remove()); document.querySelectorAll('.tw.open').forEach(w => w.classList.remove('open')); };
  function place(el, rect) {
    el.style.left = Math.max(12, Math.min(rect.left + scrollX, innerWidth - el.offsetWidth - 12)) + 'px';
    el.style.top = (rect.bottom + scrollY + 190 > innerHeight + scrollY ? rect.top + scrollY - el.offsetHeight - 8 : rect.bottom + scrollY + 8) + 'px';
  }
  function popup(html, rect) {
    const d = document.createElement('div');
    d.className = 'peek';
    d.innerHTML = html;
    document.body.appendChild(d); place(d, rect);
    return d;
  }
  function peek(w, e) {
    killPops(); w.classList.add('open');
    popup(`<b>${esc(e.phrase)}${spk(e.phrase)}</b>${esc(e.meaning)}<div class="n">${esc(label(e.category))}${e.note ? '<br>' + esc(e.note) : ''}</div>`,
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
    const known = findDup(sel.text, entries());
    if (known) {
      d.innerHTML = `<b>${esc(known.phrase)}${spk(known.phrase)}</b>${esc(known.meaning)}<div class="n">Already in your notebook</div>`;
      return place(d, sel.rect);
    }
    let j;
    try { j = parseAI(await ask('entry', sel.text + ', ' + sentenceAround(lesson.text, sel.text), entries())); }
    catch (e) { d.innerHTML = `<b>${esc(sel.text)}</b><span class="n">${esc(e.message)}</span>`; return place(d, sel.rect); }
    if (d !== document.querySelector('.peek')) return;   // the reader moved on while we were waiting
    d.innerHTML = `<b>${esc(j.phrase)}${spk(j.phrase)}</b>${esc(j.meaning)}
      ${j.note ? `<div class="n">${esc(j.note)}</div>` : ''}
      <button class="btn q act">Add to notebook</button>`;
    place(d, sel.rect);
    d.querySelector('.act').onclick = async () => {
      const btn = d.querySelector('.act'); btn.disabled = true; btn.textContent = 'Adding…';
      appendEntry(entries(), entryDraft(j));
      await save();
      btn.textContent = 'Added';
    };
  }

  document.addEventListener('mouseup', () => {
    if (view() !== 'learn' || lesson?.phase !== 'story') return;
    const selectedLesson = lesson;
    setTimeout(() => {
      if (lesson !== selectedLesson || lesson.phase !== 'story') return;
      const selection = selectionInProse();
      if (selection) void translateSelection(selection);
    }, 0);
  });

  function option(field, category) {
    const learn = view() === 'lsetup';
    const cfg = learn ? configs.learn : configs.quiz;
    if (field === 'all' && !hasStudyScope(cfg)) return;
    pending = null;
    if (field === 'all') Object.assign(cfg, { cats: [], flag: false, due: false, star: false });
    else if (field === 'cat') cfg.cats = cfg.cats.includes(category) ? cfg.cats.filter(c => c !== category) : [...cfg.cats, category];
    else cfg[field] = !cfg[field];
    persist(learn ? 'learnCfg' : 'quizCfg', cfg);
    render();
  }

  return {
    get busy() { return !!pending; },
    get finishedQuiz() { return !!quiz?.finished; },
    get chatEntry() { return quiz?.q?.entry ?? (lesson?.phase === 'cards' ? lesson.words[lesson.ci] : null); },
    get showChat() { return quiz ? !quiz.finished && quiz.answered !== null : lesson?.phase === 'cards'; },
    sync(route) {
      if (pending && pending.view !== route) pending = null;
      if (route !== 'quiz') quiz = null;
      if (lesson && route !== 'learn') { speech.stop(); lesson = null; killPops(); }
    },
    html(route, expand) {
      if (route === 'quiz') return quizHTML(quiz);
      if (route === 'learn') return learnHTML(lesson, studyLabel(configs.learn), {
        busy: !!pending, configured: configured(), canListen: speech.available, listening,
      });
      const learn = route === 'lsetup';
      return setupHTML(learn, learn ? configs.learn : configs.quiz, entries(), { busy: !!pending, configured: configured(), expand });
    },
    selectSegment(kind, value) {
      if (kind !== 'qn' && kind !== 'ln' && kind !== 'qsrc') return;
      const cfg = kind === 'ln' ? configs.learn : configs.quiz;
      const key = kind === 'qsrc' ? 'src' : 'n';
      const next = key === 'src' ? value : +value;
      if (cfg[key] === next) return;
      cfg[key] = next;
      persist(kind === 'ln' ? 'learnCfg' : 'quizCfg', cfg);
      if (pending) { pending = null; render(); }
    },
    click(target, button) {
      const route = view(), id = button?.id;
      if (route === 'setup' || route === 'lsetup') {
        if (id === 'qstart' || id === 'lstart') void start(route === 'lsetup');
        else if (button?.dataset.f) option(button.dataset.f, button.dataset.c);
        else return false;
      } else if (route === 'quiz') {
        if (button?.classList.contains('choice')) { if (quiz.answer(+button.dataset.i)) render(); }
        else if (id === 'qnext') advanceQuiz();
        else if (id === 'qdone' || id === 'qback') leave();
        else return false;
      } else if (route === 'learn') {
        if (id === 'ldone' || id === 'ldone2') leave();
        else if (id === 'ltest') { killPops(); void start(false, lesson.words); }
        else if (target.closest('.usage')) {
          if (button?.dataset.a === 'usage') void loadUsage(button, lesson.words[lesson.ci], ask, { previews: lesson.usage, render });
        } else if (id === 'lprev' || id === 'lnextc') { speech.stop(); lesson.stepCard(id === 'lprev' ? -1 : 1); render(); }
        else if (id === 'lshow' || target.closest('.lcard')) { lesson.reveal(); render(); }
        else if (lesson.phase === 'story') {
          const word = target.closest('.tw');
          if (word) peek(word, lesson.parts[+word.dataset.k].entry);
          else if (['lnext', 'ltrans', 'lsimplify', 'llisten', 'lskip'].includes(id)) void sceneAction(id);
          else killPops();
        } else return false;
      } else return false;
      return true;
    },
    handleKey(event) {
      const route = view(), key = event.key;
      if (route === 'setup' || route === 'lsetup') {
        if (key === 'Enter') { event.preventDefault(); void start(route === 'lsetup'); }
        else if (key === 'Escape') leave();
        else return false;
      } else if (route === 'quiz') {
        if (/^[1-4]$/.test(key)) { if (quiz.answer(+key - 1)) render(); }
        else if (key === 'Enter' || key === ' ') {
          event.preventDefault();
          if (quiz.finished) leave();
          else if (quiz.answered !== null) advanceQuiz();
        } else if (key === 'Escape') leave();
      } else if (route === 'learn') {
        if (key === 'Escape') leave();
        else if (event.target.closest('button, input, select, textarea, summary, .usage')) return true;
        else if (lesson.phase === 'story' && key === ' ') { event.preventDefault(); void sceneAction('ltrans'); }
        else if (lesson.phase === 'cards') {
          if (key === 'ArrowLeft' || key === 'ArrowRight') { event.preventDefault(); speech.stop(); lesson.stepCard(key === 'ArrowLeft' ? -1 : 1); render(); }
          else if (key === ' ' || key === 'Enter') { event.preventDefault(); lesson.reveal(); render(); }
        }
      } else return false;
      return true;
    },
  };
}
