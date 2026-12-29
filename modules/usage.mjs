import { esc } from './ui.mjs';
import { meaningLines, usageFields } from './notebook.mjs';
import { parseUsage } from './prompts.mjs';

export function meaningEditor(entry, configured) {
  const { primary, usage } = meaningLines(entry);
  const { equivalent, tone, ...extra } = usage || {};
  const field = (key, text, label, source = 'usage') =>
    `<textarea rows="1" data-${source}="${key}" aria-label="${label}" placeholder="${label}">${esc(text)}</textarea>`;
  const explain = configured && !tone ? '<button class="btn t" type="button" data-a="usage">Explain</button>' : '';
  const fields = `<div class="meaning-fields" role="group" aria-label="Meaning" lang="zh-CN">
    ${equivalent ? field('equivalent', primary, 'Natural Chinese') : field('meaning', primary, 'Meaning', 'f')}
    <div class="hint-row">${tone ? field('tone', tone, 'Usage hint') : field('note', entry.note, 'Usage hint', 'f')}${explain}</div>
  </div>`;
  // Keep the original definition and any personal note editable alongside richer translations.
  const extras = [
    equivalent && `<label>Definition${field('meaning', entry.meaning, 'Definition', 'f')}</label>`,
    tone && entry.note && `<label>Note${field('note', entry.note, 'Note', 'f')}</label>`,
    ...Object.entries(extra).map(([key, value]) => `<label>${usageFields[key]}${field(key, value, usageFields[key])}</label>`),
  ].filter(Boolean).join('');
  return { fields, extras };
}

export function learnMeaning(entry, configured, preview, exampleHTML) {
  const { primary, secondary, usage } = meaningLines(preview ? { ...entry, usage: { ...preview, ...entry.usage } } : entry);
  const { equivalent, tone, ...extra } = usage || {};
  const details = [
    secondary && `<dt>Usage</dt><dd>${esc(secondary)}</dd>`,
    tone && entry.note && entry.note !== tone && `<dt>Note</dt><dd>${esc(entry.note)}</dd>`,
    ...Object.entries(extra).map(([key, text]) => `<dt>${usageFields[key]}</dt><dd>${esc(text)}</dd>`),
    exampleHTML && `<dt>Example</dt><dd class="x">${exampleHTML}</dd>`,
  ].filter(Boolean).join('');
  return `<div class="m">${esc(primary)}</div>
    ${details ? `<dl class="usage-list">${details}</dl>` : ''}
    ${configured && !tone && !preview ? '<div class="usage"><button type="button" class="btn t" data-a="usage">Explain</button></div>' : ''}`;
}

export async function loadUsage(button, entry, ask, { previews, render, stillEditing }) {
  const root = button.closest('.form, .usage');
  button.disabled = true;
  button.textContent = 'Explaining…';
  root.querySelector('.usage-error')?.remove();
  try {
    const notes = parseUsage(await ask('usage', entry));
    if (!button.isConnected) return;
    if (stillEditing) {
      if (!stillEditing()) throw new Error('The entry changed. Try again with your edits.');
      const usage = { ...notes, ...entry.usage };
      const draft = { ...entry, usage };
      if (!entry.meaning && usage.equivalent) {
        draft.meaning = usage.equivalent;
        delete usage.equivalent;
      }
      const { fields, extras } = meaningEditor(draft, false);
      root.querySelector('.meaning-fields').outerHTML = fields;
      root.querySelector('.usage-extra').innerHTML = extras;
    } else {
      previews.set(entry.id, notes);
      render();
    }
  } catch (error) {
    if (!button.isConnected) return;
    button.disabled = false;
    button.textContent = 'Try again';
    root.insertAdjacentHTML('beforeend', `<div class="usage-error err" role="alert">${esc(error.message)}</div>`);
  }
}
