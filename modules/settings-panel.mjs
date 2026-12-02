import { $, esc } from './ui.mjs';
import { prompts } from './prompts.mjs';
import { MAX_REVIEW_COUNT, reviewCount } from './study.mjs';
import { themeChoices, themeDefaults, textSizes } from './theme.mjs';

// Draft instructions live only in this panel until an explicit save succeeds.
export function createSettingsPanel({ main, settings, persist, render, reviewChanged, applyTextScale }) {
  const promptDrafts = {};
  let promptName = 'entry', promptOpen = false, toastTimer;
  function notify(message) {
    const toast = $('#toast'); clearTimeout(toastTimer);
    toast.hidden = false; toast.textContent = message;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2500);
  }
  function refreshAppearance() {
    document.documentElement.dataset.accent = settings.accent;
    document.documentElement.dataset.hl = settings.hl;
    applyTextScale(settings.textSize / 100);
  }

  function setTextSize(size) {
    if (size === settings.textSize) return;
    try { persist({ ...settings, textSize: size }); }
    catch { return notify('Couldn’t save the text size.'); }
    settings.textSize = size;
    applyTextScale(size / 100);
  }

  function promptFields(name) {
    const { label, template } = prompts[name];
    const tags = [...new Set(template.match(/\{\{\w+\}\}/g) || [])];
    const saved = settings.prompts[name] || template, draft = promptDrafts[name] ?? saved;
    return `<textarea class="field" id="prompt-text" aria-label="${esc(label)} instructions" rows="8">${esc(draft)}</textarea>
      ${tags.length ? `<p class="muted">Wordy fills in ${tags.map(t => `<code>${t}</code>`).join(', ')} when it sends the request.</p>` : ''}
      <div class="prompt-actions"><button class="btn" id="prompt-save">Save prompt</button>
      <button class="btn q" id="prompt-reset">Restore default</button><span class="muted" id="prompt-state">${draft !== saved ? 'Unsaved changes' : ''}</span></div>`;
  }
  function html({ expand, dataFile, connection, bulk }) {
    const s = settings;
    const swatches = (kind, label) => `<div class="sw" role="group" aria-label="${label}">${themeChoices[kind].map(name =>
      `<button type="button" data-${kind}="${name}" aria-pressed="${s[kind] === name}" title="${name}"></button>`).join('')}</div>`;
    return `<div class="top">${expand}<h2>Settings</h2></div>
    <div class="set glass">
      <label for="text-size">Text size</label><select class="pop" id="text-size">${textSizes.map(size =>
        `<option value="${size}" ${s.textSize === size ? 'selected' : ''}>${size}%</option>`).join('')}</select>
      <span>Theme color</span>${swatches('accent', 'Theme color')}
      <span>Need-work color</span>${swatches('hl', 'Need-work color')}
      <label for="review-count">Words per card set</label><input class="field" id="review-count" type="number" inputmode="numeric" min="1" max="${MAX_REVIEW_COUNT}" step="1" value="${s.reviewCount}">
      <span>Notebook file</span><p id="notebook-path" class="muted" title="New words and edits are saved here.">${esc(dataFile || 'Checking save location…')}</p>
      <span>Notebook files</span><div class="row-btns"><button class="btn q" data-x="md">Markdown</button><button class="btn q" data-x="csv">CSV</button><button class="btn q" data-x="json">Backup JSON</button><label class="btn q file-pick">Import backup<input type="file" id="loadjson" accept=".json" aria-label="Import backup"></label></div>
    </div>
    ${connection}
    <details class="glass prompt-editor" ${promptOpen ? 'open' : ''}><summary>AI prompts</summary>
      <label for="prompt-kind">Choose a prompt</label>
      <select class="pop" id="prompt-kind">${Object.entries(prompts).map(([key, prompt]) => `<option value="${key}" ${key === promptName ? 'selected' : ''}>${esc(prompt.label)}</option>`).join('')}</select>
      <div id="prompt-fields">${promptFields(promptName)}</div>
    </details>
    ${bulk}`;
  }

  main.addEventListener('click', event => {
    const b = event.target.closest('button');
    if (!b) return;
    if (b.dataset.accent) { settings.accent = b.dataset.accent; persist(settings); refreshAppearance(); return render(); }
    if (b.dataset.hl) { settings.hl = b.dataset.hl; persist(settings); refreshAppearance(); return render(); }
    if (b.id === 'prompt-reset') {
      const field = $('#prompt-text');
      field.value = prompts[promptName].template; field.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (b.id === 'prompt-save') {
      const field = $('#prompt-text'), template = prompts[promptName].template;
      const text = field.value.trim() ? field.value : template;
      const savedPrompts = { ...settings.prompts };
      if (text === template) delete savedPrompts[promptName]; else savedPrompts[promptName] = text;
      try { persist({ ...settings, prompts: savedPrompts }); }
      catch { return notify('Couldn’t save this prompt. Your edits are still here.'); }
      settings.prompts = savedPrompts; delete promptDrafts[promptName];
      field.value = text; $('#prompt-state').textContent = ''; notify('Prompt saved'); return;
    }
  });
  main.addEventListener('input', event => {
    const t = event.target;
    if (t.id === 'review-count' && t.valueAsNumber > MAX_REVIEW_COUNT) t.value = MAX_REVIEW_COUNT;
    if (t.id === 'prompt-text') {
      promptDrafts[promptName] = t.value;
      $('#prompt-state').textContent = t.value === (settings.prompts[promptName] || prompts[promptName].template) ? '' : 'Unsaved changes';
    }
  });
  main.addEventListener('change', event => {
    const t = event.target;
    if (t.id === 'text-size') {
      setTextSize(Number(t.value));
      t.value = settings.textSize;
    }
    if (t.id === 'prompt-kind') {
      promptName = t.value; $('#prompt-fields').innerHTML = promptFields(promptName);
    }
    if (t.id === 'review-count') {
      const n = Number.isSafeInteger(t.valueAsNumber) ? reviewCount(t.valueAsNumber) : settings.reviewCount;
      if (n !== settings.reviewCount) {
        settings.reviewCount = n; persist(settings);
        reviewChanged();
      }
      t.value = settings.reviewCount;
    }
  });
  return {
    html,
    refreshAppearance,
    adjustTextSize(step) {
      const index = textSizes.indexOf(settings.textSize);
      setTextSize(step ? textSizes[Math.max(0, Math.min(index + step, textSizes.length - 1))] : themeDefaults.textSize);
      const control = $('#text-size');
      if (control) control.value = settings.textSize;
    },
    get hasDraft() {
      return Object.entries(promptDrafts).some(([name, value]) => value !== (settings.prompts[name] || prompts[name].template));
    },
    rememberPanel() {
      const editor = $('.prompt-editor');
      if (editor) promptOpen = editor.open;
    },
    restored() {
      for (const name of Object.keys(promptDrafts)) delete promptDrafts[name];
      refreshAppearance();
    },
  };
}
