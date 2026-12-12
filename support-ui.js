const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function time(value) {
  const node = element('time', '', dateTime.format(new Date(value)));
  node.dateTime = value;
  return node;
}

export function messageDraft(message, previous) {
  if (previous?.message === message) return previous;
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const messageId = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return { message, messageId };
}

export function renderTranscript(container, messages, ownSide, customer = 'You') {
  const existing = Array.from(container.children, node => node.dataset.messageId);
  if (messages.length && existing.length === messages.length &&
      existing.every((id, index) => id === messages[index].id)) return;
  const nearEnd = container.scrollHeight - container.scrollTop - container.clientHeight < 70;
  const append = messages.length && existing.every((id, index) => id === messages[index]?.id);
  if (!append) container.replaceChildren();
  if (!messages.length) {
    container.append(element('p', 'support-empty', 'Send a message and we’ll reply here.'));
    return;
  }
  for (const message of messages.slice(append ? existing.length : 0)) {
    const bubble = element('article', message.sender === ownSide ? 'support-bubble own-message' : 'support-bubble');
    bubble.dataset.messageId = message.id;
    const meta = element('div', 'support-bubble-meta');
    meta.append(element('strong', '', message.sender === 'customer' ? customer : message.author || 'JZ Support'), time(message.createdAt));
    bubble.append(meta, element('p', '', message.text));
    container.append(bubble);
  }
  if (nearEnd || !append || messages.at(-1).sender === ownSide) container.scrollTop = container.scrollHeight;
}
