import { element, messageDraft, renderTranscript, time } from './support-ui.js';

const inboxPath = '/api/admin/support/conversations';
const updatesPath = '/api/admin/support/updates';

function listButton(entry, label, preview, badge, selected) {
  const button = element('button', 'support-list-item');
  button.type = 'button';
  button.setAttribute('aria-pressed', String(selected));
  const header = element('span', 'support-list-title');
  header.append(element('strong', '', label), element('span', 'support-badge', badge));
  const date = time(entry.updatedAt);
  button.append(header, element('span', 'support-list-preview', preview), date);
  return button;
}

export async function mountInbox(root, request) {
  const select = selector => root.querySelector(selector);
  const queue = select('[data-conversations]');
  const queueStatus = select('[data-queue-status]');
  const refresh = select('[data-refresh]');
  const search = select('[data-search]');
  const filter = select('[data-filter]');
  const thread = select('[data-thread]');
  const blank = select('[data-inbox-empty]');
  const transcript = select('.support-transcript');
  const status = select('[data-thread-status]');
  const toggle = select('[data-close-thread]');
  const form = select('form');
  const reply = form.elements.message;
  const send = form.querySelector('button');
  let entries = [];
  let signature;
  let selected = '';
  let current;
  let action = false;
  let refreshing = false;
  let threadVersion = 0;
  let draft;

  function renderQueue() {
    const query = search.value.trim().toLowerCase();
    const visible = entries.filter(entry => {
      const matchesStatus = filter.value === 'all' || (filter.value === 'waiting' ? entry.needsReply : entry.status === filter.value);
      return matchesStatus && [entry.name, entry.email, entry.preview].some(value => value.toLowerCase().includes(query));
    });
    const waiting = entries.filter(entry => entry.needsReply).length;
    const count = `${waiting} awaiting reply`;
    if (queueStatus.textContent !== count) queueStatus.textContent = count;
    const focused = queue.contains(document.activeElement) ? document.activeElement.dataset.id : '';
    const buttons = visible.map(entry => {
      const badge = entry.needsReply ? 'Needs reply' : entry.status === 'open' ? 'Open' : 'Closed';
      const button = listButton(entry, entry.name, entry.preview, badge, entry.id === selected);
      button.dataset.id = entry.id;
      button.dataset.waiting = String(entry.needsReply);
      return button;
    });
    queue.replaceChildren(...(buttons.length ? buttons : [element('p', 'support-empty', entries.length ? 'No conversations match.' : 'Customer messages will appear here.')]));
    buttons.find(button => button.dataset.id === focused)?.focus({ preventScroll: true });
  }

  function renderThread(conversation) {
    current = conversation;
    select('[data-customer]').textContent = conversation.name;
    const email = select('[data-customer-email]');
    email.textContent = conversation.channel ? 'Reply by email to ' + conversation.email : conversation.email;
    if (conversation.email) email.href = 'mailto:' + encodeURIComponent(conversation.email).replace('%40', '@');
    else email.removeAttribute('href');
    email.hidden = !conversation.email;
    const closed = conversation.status === 'closed';
    toggle.textContent = closed ? 'Reopen conversation' : 'Close conversation';
    form.hidden = closed || Boolean(conversation.channel);
    thread.hidden = false;
    blank.hidden = true;
    renderTranscript(transcript, conversation.messages, 'support', conversation.name);
  }

  async function loadThread(id) {
    const version = ++threadVersion;
    try {
      const conversation = await request(`${inboxPath}/${id}`);
      if (version === threadVersion && root.isConnected) renderThread(conversation);
    } catch (error) {
      if (version === threadVersion && root.isConnected) (thread.hidden ? blank : status).textContent = error.message;
    }
  }

  async function loadQueue() {
    if (refreshing) return;
    refreshing = true;
    try {
      const data = await request(inboxPath);
      const nextSignature = JSON.stringify(data);
      if (!root.isConnected) return;
      if (signature !== nextSignature || queueStatus.textContent === 'Inbox could not refresh.') {
        signature = nextSignature;
        entries = data;
        renderQueue();
      }
    } finally {
      refreshing = false;
    }
  }

  queue.addEventListener('click', async event => {
    const id = event.target.closest('[data-id]')?.dataset.id;
    if (!id || action || id === selected && current) return;
    selected = id;
    current = undefined;
    draft = undefined;
    reply.value = '';
    status.textContent = '';
    thread.hidden = true;
    blank.hidden = false;
    blank.textContent = 'Loading conversation…';
    transcript.replaceChildren();
    renderQueue();
    await loadThread(id);
    if (selected === id && !thread.hidden && matchMedia('(max-width: 920px)').matches) {
      thread.scrollIntoView({ block: 'nearest' });
    }
  });
  search.addEventListener('input', renderQueue);
  filter.addEventListener('change', renderQueue);

  async function refreshInbox() {
    if (action || refreshing) return;
    try {
      await Promise.all([loadQueue(), selected ? loadThread(selected) : undefined]);
    } catch {
      queueStatus.textContent = 'Inbox could not refresh.';
    }
  }

  refresh.addEventListener('click', refreshInbox);

  async function run(method, payload, success) {
    if (!current || action) return;
    action = true;
    threadVersion += 1;
    send.disabled = true;
    toggle.disabled = true;
    reply.readOnly = true;
    status.textContent = '';
    try {
      await request(`${inboxPath}/${selected}`, { method, body: JSON.stringify(payload) });
      if (method === 'POST') {
        reply.value = '';
        draft = undefined;
      }
      status.textContent = success;
      await Promise.allSettled([loadQueue(), loadThread(selected)]);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      action = false;
      send.disabled = false;
      toggle.disabled = false;
      reply.readOnly = false;
    }
  }

  toggle.addEventListener('click', () => {
    const next = current?.status === 'open' ? 'closed' : 'open';
    run('PATCH', { status: next }, next === 'closed' ? 'Conversation closed.' : 'Conversation reopened.');
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (action) return;
    draft = messageDraft(reply.value.trim(), draft);
    run('POST', draft, 'Reply sent.');
  });

  await loadQueue();
  async function poll() {
    if (!root.isConnected) return;
    if (root.parentElement.classList.contains('active') && !document.hidden) await refreshInbox();
    setTimeout(poll, 7000);
  }
  setTimeout(poll, 7000);
}

export async function mountUpdates(root, request) {
  const select = selector => root.querySelector(selector);
  const list = select('[data-update-list]');
  const heading = select('[data-update-heading]');
  const form = select('form');
  const status = select('[data-update-status]');
  const submit = form.querySelector('button[type="submit"]');
  let updates = [];
  let selected = '';

  function renderList() {
    const buttons = updates.map(update => {
      const button = listButton(update, update.title, update.message, update.published ? 'Published' : 'Draft', update.id === selected);
      button.dataset.id = update.id;
      return button;
    });
    list.replaceChildren(...(buttons.length ? buttons : [element('p', 'support-empty', 'Create an update to share news with your visitors.')]));
  }

  function edit(update) {
    selected = update?.id || '';
    heading.textContent = selected ? 'Edit update' : 'New update';
    form.elements.title.value = update?.title || '';
    form.elements.message.value = update?.message || '';
    form.elements.visibility.value = update?.published ? 'published' : 'draft';
    status.textContent = '';
    renderList();
    form.elements.title.focus();
  }

  select('[data-add-update]').addEventListener('click', () => {
    if (!submit.disabled) edit();
  });
  list.addEventListener('click', event => {
    const id = event.target.closest('[data-id]')?.dataset.id;
    if (id && !submit.disabled) edit(updates.find(update => update.id === id));
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const { title, message, visibility } = Object.fromEntries(new FormData(form));
    submit.disabled = true;
    status.textContent = '';
    try {
      const saved = await request(selected ? `${updatesPath}/${selected}` : updatesPath, {
        method: selected ? 'PUT' : 'POST',
        body: JSON.stringify({ title, message, published: visibility === 'published' })
      });
      selected = saved.id;
      updates = [saved, ...updates.filter(update => update.id !== selected)];
      heading.textContent = 'Edit update';
      renderList();
      status.textContent = saved.published ? 'Update published.' : 'Draft saved.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  updates = await request(updatesPath);
  renderList();
}
