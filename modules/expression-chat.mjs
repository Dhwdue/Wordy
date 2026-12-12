import { esc } from './ui.mjs';

const chatIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.9 8.9 0 0 1-4-.9L3 21l1.9-4.9A8.4 8.4 0 0 1 12 3.1a8.4 8.4 0 0 1 9 8.4z"/></svg>';

// The notebook supplies the selected expression and its settings.
// This feature owns the live transcript, outstanding reply, and pointer interaction.
export function createExpressionChat({ lookup, configured, respond, suggestions, position, persistPosition }) {
  const panel = document.querySelector('#chat'), button = document.querySelector('#fab');
  let current = null, target = null, drag = null;

  function place(el, pos) {
    const x = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, pos.x));
    const y = Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, pos.y));
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }
  function home(key) {
    return position(key, key === 'fabPos'
      ? { x: innerWidth - 74, y: innerHeight - 78 }
      : { x: Math.max(20, innerWidth - 410), y: 90 });
  }

  function render() {
    const { entry, messages, busy } = current;
    panel.hidden = false;
    panel.innerHTML = `<div class="ch"><div><b>${esc(entry.phrase)}</b><div class="m">${esc(entry.meaning)}</div></div><button class="ic" id="chatx" title="Close (Esc)">✕</button></div>
      <div class="msgs">${messages.length ? messages.map(m => `<div class="${m.role === 'user' ? 'u' : 'a'}">${esc(m.text)}</div>`).join('')
        : '<div class="muted chat-hint">Ask how to use this expression, or choose a question below.</div>'}${busy ? '<div class="a muted">…</div>' : ''}</div>
      <div class="foot"><div class="sug">${suggestions().map(q => `<button data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
        <div class="in"><textarea class="field" rows="1" aria-label="Question about this expression" placeholder="Ask a question…" ${busy ? 'disabled' : ''}></textarea><button class="btn" id="chatsend" ${busy ? 'disabled' : ''}>Send</button></div></div>`;
    place(panel, home('chatPos'));
    const scroll = panel.querySelector('.msgs');
    scroll.scrollTop = scroll.scrollHeight;
  }

  function open(id) {
    if (!configured()) return;
    const entry = lookup(id);
    if (!entry) return;
    if (!current || current.entry !== entry) {
      current = { entry, messages: [], busy: false };
      render();
    }
    panel.querySelector('textarea').focus();
  }
  function close() {
    panel.hidden = true;
    current = null;
  }
  async function send(value) {
    const conversation = current, text = (value || '').trim();
    if (!conversation || conversation.busy || !text) return;
    conversation.messages.push({ role: 'user', text });
    conversation.busy = true;
    render();
    let answer;
    try { answer = (await respond(conversation.entry, conversation.messages)).trim(); }
    catch (err) { answer = 'Error: ' + err.message; }
    // Closing or switching the conversation also releases its claim on focus and the new draft.
    if (current !== conversation) return;
    conversation.messages.push({ role: 'assistant', text: answer });
    conversation.busy = false;
    render(); panel.querySelector('textarea').focus();
  }

  panel.addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (b?.id === 'chatx') close();
    else if (b?.id === 'chatsend') void send(panel.querySelector('textarea').value);
    else if (b?.dataset.q) void send(b.dataset.q);
  });
  panel.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && !ev.shiftKey && ev.target.matches('textarea')) {
      ev.preventDefault(); void send(ev.target.value);
    }
    if (ev.key === 'Escape') close();
    ev.stopPropagation();
  });
  document.querySelector('#main').addEventListener('contextmenu', ev => {
    const row = ev.target.closest('tr[data-ask]'), review = ev.target.closest('#review');
    const id = row ? +row.dataset.ask : review ? +review.dataset.id : 0;
    if (id) { ev.preventDefault(); open(id); }
  });

  button.innerHTML = chatIcon;
  button.addEventListener('click', ev => {
    // A pointer click is handled on release so a drag never opens the chat.
    if (ev.detail === 0 && target) open(target.id);
  });
  document.addEventListener('pointerdown', ev => {
    const fab = ev.target.closest('#fab'), head = ev.target.closest('#chat .ch');
    if (!fab && (!head || ev.target.closest('button'))) return;
    const key = fab ? 'fabPos' : 'chatPos', pos = home(key);
    drag = { el: fab || panel, pos, key, x0: ev.clientX, y0: ev.clientY, ox: pos.x, oy: pos.y, moved: false };
    if (!fab) panel.classList.add('drag');
  });
  document.addEventListener('pointermove', ev => {
    if (!drag) return;
    const dx = ev.clientX - drag.x0, dy = ev.clientY - drag.y0;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    drag.moved = true;
    drag.pos.x = drag.ox + dx; drag.pos.y = drag.oy + dy;
    place(drag.el, drag.pos);
  });
  document.addEventListener('pointerup', () => {
    if (!drag) return;
    const { el, pos, key, moved } = drag;
    drag = null; panel.classList.remove('drag');
    if (moved) persistPosition(key, pos);
    else if (el === button && target) open(target.id);
  });
  document.addEventListener('pointercancel', () => { drag = null; panel.classList.remove('drag'); });
  window.addEventListener('resize', () => {
    if (current) place(panel, home('chatPos'));
    if (!button.hidden) place(button, home('fabPos'));
  });

  return {
    open, close,
    closeFor(id) { if (current?.entry.id === id) close(); },
    setTarget(entry, showShortcut) {
      target = entry;
      button.hidden = !entry || !showShortcut || !configured();
      if (!button.hidden) place(button, home('fabPos'));
    },
    handleKey(ev) {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'i') {
        if (target) { ev.preventDefault(); open(target.id); }
        return true;
      }
      if (ev.key === 'Escape' && current) { close(); return true; }
      return false;
    },
  };
}
