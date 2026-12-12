import { element, messageDraft, renderTranscript, time } from './support-ui.js';

const widget = element('div', 'support-widget');
widget.innerHTML = `
  <button class="support-launcher" type="button" aria-controls="support-panel" aria-expanded="false">
    <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.5-3.5A7.5 7.5 0 1 1 20 11.5Z"/><path d="M9 11.5h7"/></svg>
    <span>Help &amp; updates</span>
  </button>
  <section class="support-panel" id="support-panel" hidden aria-label="Help and updates">
    <header class="support-header">
      <div><h2>JZ Support</h2><p>Market, Academy &amp; portfolio help</p></div>
      <button class="support-close" type="button" aria-label="Close help">&#215;</button>
    </header>
    <nav class="support-tabs" aria-label="Support sections">
      <button type="button" aria-pressed="true" aria-controls="support-chat">Chat</button>
      <button type="button" aria-pressed="false" aria-controls="support-updates">Site updates</button>
    </nav>
    <div class="support-chat" id="support-chat">
      <div class="support-transcript" role="log" aria-label="Chat messages" tabindex="0"></div>
      <form class="support-form">
        <div class="support-contact">
          <label>Name<input name="name" autocomplete="name" maxlength="80" required></label>
          <label>Email <small>(optional)</small><input name="email" type="email" autocomplete="email" maxlength="254"></label>
        </div>
        <label>Message<textarea name="message" maxlength="2000" rows="2" placeholder="How can we help?" required></textarea></label>
        <button type="submit" class="support-send" disabled>Send message</button>
      </form>
      <p class="support-widget-status" role="status"></p>
    </div>
    <section class="support-updates" id="support-updates" aria-label="Site updates" hidden></section>
  </section>
`;
document.body.append(widget);

const launcher = widget.querySelector('.support-launcher');
const panel = widget.querySelector('.support-panel');
const close = widget.querySelector('.support-close');
const [chatTab, updateTab] = widget.querySelectorAll('.support-tabs button');
const chatPanel = widget.querySelector('.support-chat');
const updatesPanel = widget.querySelector('.support-updates');
const transcript = widget.querySelector('.support-transcript');
const form = widget.querySelector('form');
const contact = widget.querySelector('.support-contact');
const send = form.querySelector('button');
const status = widget.querySelector('.support-widget-status');
let conversation = null;
let ready = false;
let refreshing = false;
let sending = false;
let chatVersion = 0;
let draft;

async function request(section, options) {
  const response = await fetch('/api/support/' + section, { signal: AbortSignal.timeout(15_000), ...options });
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({}));
    throw new Error(error || 'Could not reach support. Try again in a moment.');
  }
  return response.json();
}

function showChat(next) {
  conversation = next;
  contact.hidden = Boolean(conversation);
  form.elements.name.required = !conversation;
  for (const input of contact.querySelectorAll('input')) input.disabled = Boolean(conversation);
  send.disabled = sending;
  renderTranscript(transcript, conversation?.messages || [], 'customer');
  status.textContent = conversation?.status === 'closed'
    ? 'Conversation closed. Send a message to reopen it.'
    : 'Replies appear here when the team responds.';
}

async function refreshChat() {
  if (refreshing || sending) return;
  refreshing = true;
  const version = chatVersion;
  if (!ready) status.textContent = 'Connecting to support…';
  try {
    const next = await request('chat');
    if (chatVersion !== version) return;
    ready = true;
    showChat(next);
  } catch {
    if (!ready) status.textContent = 'Chat couldn’t connect. Reconnecting…';
  } finally {
    refreshing = false;
  }
}

async function refreshUpdates() {
  updatesPanel.replaceChildren(element('p', 'support-empty', 'Loading updates…'));
  try {
    const updates = await request('updates');
    const cards = updates.map(update => {
      const card = element('article', 'support-update-card');
      card.append(time(update.publishedAt), element('h3', '', update.title), element('p', '', update.message));
      return card;
    });
    updatesPanel.replaceChildren(...(cards.length ? cards : [element('p', 'support-empty', 'No updates have been published yet.')]));
  } catch {
    updatesPanel.replaceChildren(element('p', 'support-empty', 'Updates couldn’t load. Open this tab again to retry.'));
  }
}

function setTab(showUpdates) {
  chatTab.setAttribute('aria-pressed', String(!showUpdates));
  updateTab.setAttribute('aria-pressed', String(showUpdates));
  chatPanel.hidden = showUpdates;
  updatesPanel.hidden = !showUpdates;
  if (showUpdates) refreshUpdates();
  else refreshChat();
}

function setOpen(open) {
  launcher.setAttribute('aria-expanded', String(open));
  panel.hidden = !open;
  if (open) {
    setTab(!updatesPanel.hidden);
    close.focus();
  } else {
    launcher.focus();
  }
}

launcher.addEventListener('click', () => setOpen(panel.hidden));
close.addEventListener('click', () => setOpen(false));
panel.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.stopPropagation();
    setOpen(false);
  }
});
chatTab.addEventListener('click', () => setTab(false));
updateTab.addEventListener('click', () => setTab(true));
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (sending || !ready) return;
  const values = Object.fromEntries(new FormData(form));
  draft = messageDraft(values.message.trim(), draft);
  sending = true;
  chatVersion += 1;
  send.disabled = true;
  const input = form.elements.message;
  input.readOnly = true;
  try {
    const next = await request('chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...values, ...draft })
    });
    input.value = '';
    draft = undefined;
    showChat(next);
  } catch (error) {
    status.textContent = error.message || 'Message couldn’t be sent. Try again.';
  } finally {
    sending = false;
    send.disabled = false;
    input.readOnly = false;
  }
});

function poll() {
  if (!panel.hidden && !chatPanel.hidden && !document.hidden) refreshChat();
}

setInterval(poll, 7000);
document.addEventListener('visibilitychange', poll);
