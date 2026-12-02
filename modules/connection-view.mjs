import { esc, segHTML } from './ui.mjs';

function feedback(settings, config, status) {
  const { ready, error, testing, busy, configured, codexAvailable } = status;
  const codex = settings.provider === 'bridge';
  const modelLabel = codex
    ? config.codexModels.find(([id]) => id === (status.effectiveModel || settings.bridgeModel))?.[1] || ''
    : config.vendors.find(([id]) => id === settings.provider)?.[1] || '';
  let indicator;
  if (busy) indicator = '<span class="dot busy"></span>Working…';
  else if (ready === false) indicator = '<span class="dot bad"></span>Connection failed';
  else indicator = `<span class="dot ${ready ? 'on' : 'off'}"></span>${ready ? 'connected' : configured ? 'untested' : 'Set up AI'}<span class="mdl">${esc(modelLabel)}</span>`;

  let hint = 'Wordy uses the Codex sign-in on your Mac.';
  if (codexAvailable === false) hint = 'Install Codex on this Mac, then click Connect. The setup guide shows how.';
  else if (codexAvailable) hint = 'Wordy found Codex on this Mac. Connect uses your existing sign-in or opens a sign-in page.';
  if (ready || testing) hint = '';
  let message = error || (ready ? (codex ? 'Connected using your Codex account on this Mac.' : 'Connected') : '');
  if (ready && status.effectiveModel) message = 'Connected with Automatic because 6.1 Terra is unavailable.';
  if (testing) message = codex ? 'Finish sign-in in your browser if prompted.' : 'Sending a test request…';
  return { indicator, hint, message, button: testing ? 'Connecting…' : ready ? 'Test again' : 'Connect',
    finish: ready ? 'Open my notebook' : 'Set up later' };
}

// Polls and requests can repaint feedback without replacing a focused credential field.
export function paintConnection(settings, config, status) {
  const { indicator, hint, message, button, finish } = feedback(settings, config, status);
  const sidebar = document.querySelector('#conn');
  if (sidebar) { sidebar.innerHTML = indicator; sidebar.title = status.error; }
  const codexHint = document.querySelector('#codex-hint');
  if (codexHint) {
    codexHint.textContent = hint;
    codexHint.parentElement.hidden = !hint;
    document.querySelector('#codex-install').hidden = status.codexAvailable !== false;
  }
  const detail = document.querySelector('#ai-connection-status');
  if (detail) {
    detail.textContent = message;
    detail.className = status.error ? 'err' : 'muted';
    document.querySelector('#reconnect').textContent = button;
    const continueButton = document.querySelector('#finish-setup');
    if (continueButton) continueButton.textContent = finish;
  }
}

export function connectionHTML(settings, config, status, onboarding = false) {
  const codex = settings.provider === 'bridge', openai = config.isOpenAI(settings.provider);
  const { hint, message, button, finish } = feedback(settings, config, status);
  const form = `<fieldset aria-label="AI connection" class="set glass connection-fields" ${status.testing ? 'disabled' : ''}>
    <span>AI provider</span>${segHTML('vendor', config.vendors, openai ? 'openai' : settings.provider)}
    ${openai ? `<span>Connect using</span>${segHTML('method', config.methods, settings.provider)}` : ''}
    ${codex ? `${onboarding && !status.error && settings.bridgeModel === config.codex.defaultModel ? '' : `<span>Model</span><div>${segHTML('bmodel', config.codexModels, settings.bridgeModel)}
      <p class="hint">Wordy starts with ${esc(config.codex.defaultLabel)} and uses Automatic if it’s unavailable.</p></div>`}` : `
    ${settings.provider === 'custom' ? `<label for="s-base">Base URL</label><input class="field" id="s-base" value="${esc(settings.base)}" placeholder="http://localhost:11434/v1">` : ''}
    <label for="s-key">API key</label><div><input class="field" id="s-key" type="password" autocomplete="off" value="${esc(config.profile(settings).key)}" placeholder="${settings.provider === 'custom' ? 'Optional' : 'Paste your API key'}">
    ${settings.provider !== 'custom' ? `<p class="hint"><a href="${openai ? 'https://platform.openai.com/api-keys' : 'https://platform.claude.com/settings/keys'}" target="_blank" rel="noreferrer">Get a key from ${openai ? 'OpenAI' : 'Anthropic'}</a>. API usage is billed to that account.</p>` : ''}</div>
    <label for="s-model">Model</label><input class="field" id="s-model" value="${esc(config.profile(settings).model)}" placeholder="Your installed model name">`}
    <span>Connection</span><div class="connection-detail">
      <div class="connection-actions"><button class="btn" id="reconnect">${button}</button>
      <a href="docs/ai-setup.${location.protocol === 'file:' ? 'html' : 'md'}" target="_blank" rel="noopener">Setup guide</a></div>
      <p id="ai-connection-status" role="status" class="${status.error ? 'err' : 'muted'}">${esc(message)}</p>
      ${codex ? `<p class="connection-note" ${hint ? '' : 'hidden'}><span id="codex-hint">${esc(hint)}</span> <a id="codex-install" href="https://developers.openai.com/codex/cli/" target="_blank" rel="noreferrer" ${status.codexAvailable === false ? '' : 'hidden'}>Install Codex</a></p>` : ''}
    </div>
  </fieldset>`;
  if (!onboarding) return form;
  return `<section class="first-connection"><h1>Connect AI to Wordy</h1>
    <p>For definitions, examples, and stories, start with your ChatGPT account or choose another provider.</p>
    ${form}
    <button class="btn ${status.ready ? '' : 't'}" id="finish-setup" ${status.testing ? 'disabled' : ''}>${finish}</button></section>`;
}
