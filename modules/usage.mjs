import { esc } from './ui.mjs';
import { normalizeUsage, usageFields } from './notebook.mjs';
import { parseUsage } from './prompts.mjs';

function usageBody(notes, editable, configured) {
  const rows = Object.entries(notes || {}).map(([key, text]) =>
    `<dt>${usageFields[key]}</dt><dd data-usage="${key}">${esc(text)}</dd>`).join('');
  const explain = !rows && configured ? '<button type="button" class="btn q" data-a="usage">Explain usage</button>' : '';
  const edit = editable ? `<button type="button" class="btn t" data-a="edit-usage">${rows ? 'Edit usage' : 'Add notes'}</button>` : '';
  return `${rows ? `<dl class="usage-list">${rows}</dl>` : ''}
    ${explain || edit ? `<div class="usage-actions">${explain}${edit}</div>` : ''}`;
}

export function usageHTML(entry, { editable = false, configured = false, preview } = {}) {
  // Only project recognized notes here. Older JSON backups can have unrelated extra fields.
  const notes = normalizeUsage(entry.usage) || preview;
  if (!notes && !editable && !configured) return '';
  return `<details class="usage"><summary>Usage</summary>
    <div class="usage-body" aria-live="polite">${usageBody(notes, editable, configured)}</div></details>`;
}

export function editUsage(button) {
  const body = button.closest('.usage-body');
  const rows = Object.entries(usageFields).map(([key, label]) => {
    const text = body.querySelector(`[data-usage="${key}"]`)?.textContent;
    return `<label>${label}<textarea class="field" rows="1" data-usage="${key}">${esc(text)}</textarea></label>`;
  });
  body.dataset.edited = 'true';
  body.innerHTML = `<div class="usage-edit">${rows.join('')}</div>`;
  body.querySelector('textarea').focus();
}

export function editedUsage(form) {
  const notes = {};
  for (const el of form.querySelectorAll('.usage-body[data-edited] [data-usage]')) {
    const text = (el.value ?? el.textContent).trim();
    if (text) notes[el.dataset.usage] = text;
  }
  return notes;
}

export async function loadUsage(button, entry, ask, { previews, stillEditing }) {
  const body = button.closest('.usage-body');
  const editable = !!stillEditing;
  button.disabled = true;
  button.textContent = 'Explaining…';
  body.querySelector('.usage-error')?.remove();
  try {
    const notes = parseUsage(await ask('usage', entry));
    if (!button.isConnected) return;
    if (editable) {
      if (!stillEditing()) throw new Error('The entry changed. Try again with your edits.');
      body.dataset.edited = 'true';
    } else {
      previews.set(entry.id, notes);
    }
    body.innerHTML = usageBody(notes, editable, false);
  } catch (error) {
    if (!button.isConnected) return;
    button.disabled = false;
    button.textContent = 'Try again';
    body.insertAdjacentHTML('beforeend', `<div class="usage-error err" role="alert">${esc(error.message)}</div>`);
  }
}
