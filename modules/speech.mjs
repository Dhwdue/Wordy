import { esc } from './ui.mjs';

const speakerIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19.5 5.5a9 9 0 0 1 0 13"/></svg>';
export const spk = text => `<span class="spk" role="button" tabindex="-1" data-say="${esc(text)}" title="Say it">${speakerIcon}</span>`;

// Capture the speaker before its host choice, row or pop-up handles the same click.
export function bindSpeech(doc) {
  const view = doc.defaultView, synth = view.speechSynthesis;
  let voice;
  synth?.addEventListener('voiceschanged', () => { voice = undefined; });
  doc.addEventListener('click', ev => {
    const control = ev.target.closest('[data-say]');
    if (!control) return;
    ev.stopPropagation();
    const text = control.dataset.say;
    if (!text || !synth) return;
    if (voice === undefined) {
      const american = synth.getVoices().filter(v => /en[-_]US/i.test(v.lang));
      voice = american.find(v => /Samantha|Ava|Allison|Alex|Google US/i.test(v.name)) || american[0] || null;
    }
    synth.cancel();
    const utterance = new view.SpeechSynthesisUtterance(String(text));
    utterance.lang = 'en-US'; utterance.rate = 0.95;
    if (voice) utterance.voice = voice;
    synth.speak(utterance);
  }, true);
}
