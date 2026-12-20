const crypto = require('crypto');
const fs = require('fs/promises');

const emptyStore = () => ({ conversations: [], updates: [] });
const cookieName = 'jz-support';
const sessionAge = 30 * 24 * 60 * 60;
const tokenPattern = /^[a-f0-9]{64}$/;
const messageIdPattern = /^[a-f0-9]{36}$/;
const text = (value, limit) => typeof value === 'string' && value.trim().length <= limit ? value.trim() : '';
const timestamp = () => new Date().toISOString();
const digest = token => crypto.createHash('sha256').update(token).digest('hex');

const messageView = ({ id, sender, text, createdAt }) => ({ id, sender, text, createdAt });
const publicConversation = conversation => conversation ? {
  status: conversation.status,
  messages: conversation.messages.map(messageView)
} : null;

function inboxEntry(conversation) {
  const { id, name, email, status, updatedAt, messages, channel } = conversation;
  const last = messages.at(-1);
  return {
    id, name, email, status, updatedAt, channel,
    preview: last.text.slice(0, 140),
    needsReply: status === 'open' && last.sender === 'customer'
  };
}

module.exports = function supportStore(file, { json, body, onNewChat }) {
  let queue = Promise.resolve();
  const newChatLimits = new Map();

  async function read() {
    try {
      const saved = JSON.parse(await fs.readFile(file, 'utf8'));
      if (saved === null) return emptyStore();
      if (Array.isArray(saved)) return { conversations: saved, updates: [] };
      if (typeof saved !== 'object') throw new Error('Invalid support data format.');

      const conversations = saved.conversations ?? [];
      const updates = saved.updates ?? [];
      if (!Array.isArray(conversations) || !Array.isArray(updates)) {
        throw new Error('Support data must contain conversation and update lists.');
      }
      return { ...saved, conversations, updates };
    } catch (error) {
      if (error.code === 'ENOENT') return emptyStore();
      throw error;
    }
  }

  function change(operation) {
    const task = queue.then(async () => {
      const data = await read();
      const result = operation(data);
      if (result.changed) {
        const temporary = file + '.tmp';
        try {
          await fs.writeFile(temporary, JSON.stringify(data), { mode: 0o600 });
          await fs.rename(temporary, file);
        } finally {
          await fs.rm(temporary, { force: true });
        }
      }
      return result;
    });
    queue = task.catch(() => {});
    return task;
  }

  const fail = (status, error) => ({ status, value: { error } });
  const result = (status, value, changed = false) => ({ status, value, changed });
  const send = (res, response) => json(res, response.status, response.value);

  function keyFor(req, res, create = false) {
    const cookie = (req.headers.cookie || '').split(';').map(part => part.trim())
      .find(part => part.startsWith(cookieName + '='));
    const token = cookie?.slice(cookieName.length + 1);
    if (tokenPattern.test(token || '')) return digest(token);
    if (!create) return '';
    const newToken = crypto.randomBytes(32).toString('hex');
    const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('Set-Cookie', `${cookieName}=${newToken}; Path=/api/support/chat; Max-Age=${sessionAge}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`);
    return digest(newToken);
  }

  function allowNewChat(req) {
    const now = Date.now();
    const peer = req.socket.remoteAddress;
    for (const [address, rate] of newChatLimits) {
      if (rate.expires <= now) newChatLimits.delete(address);
    }
    const rate = newChatLimits.get(peer) || { count: 0, expires: now + 60_000 };
    if (rate.count >= 40) return false;
    rate.count += 1;
    newChatLimits.set(peer, rate);
    return true;
  }

  async function writeBody(req) {
    if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return null;
    try {
      return await body(req, 16_384);
    } catch (error) {
      if (error.message === 'Invalid JSON') return null;
      throw error;
    }
  }

  async function customerChat(req, res) {
    if (req.method === 'GET') {
      const key = keyFor(req, res, true);
      const data = await read();
      return json(res, 200, publicConversation(data.conversations.find(item => item.key === key)));
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
    const key = keyFor(req, res);
    if (!key) return json(res, 409, { error: 'Reopen chat to start a session.' });
    const data = await writeBody(req);
    const content = text(data?.message, 2000);
    const messageId = text(data?.messageId, 36);
    if (!content || !messageIdPattern.test(messageId)) return json(res, 400, { error: 'Enter a message of up to 2,000 characters.' });
    const response = await change(store => {
      let conversation = store.conversations.find(item => item.key === key);
      if (conversation?.messages.some(message => message.id === messageId && message.sender === 'customer')) {
        return result(200, publicConversation(conversation));
      }
      const isNew = !conversation;
      if (isNew) {
        const name = text(data.name, 80);
        const email = text(data.email, 254);
        if (!name || (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
          return fail(400, 'Enter your name and a valid email if you include one.');
        }
        if (!allowNewChat(req)) return fail(429, 'Too many new conversations. Try again in a minute.');
        conversation = { id: crypto.randomUUID(), key, name, email, status: 'open', messages: [] };
        store.conversations.push(conversation);
      }
      const cutoff = new Date(Date.now() - 60_000).toISOString();
      if (conversation.messages.filter(message => message.sender === 'customer' && message.createdAt > cutoff).length >= 12) {
        return fail(429, 'Too many messages. Try again in a minute.');
      }
      conversation.status = 'open';
      conversation.updatedAt = timestamp();
      conversation.messages.push({ id: messageId, sender: 'customer', text: content, createdAt: conversation.updatedAt });
      return { ...result(201, publicConversation(conversation), true), newChatId: isNew ? conversation.id : '' };
    });
    if (response.newChatId) await onNewChat(response.newChatId);
    return send(res, response);
  }

  async function createInquiry(req, { name, email, message, messageId, channel }) {
    if (!messageIdPattern.test(messageId)) return fail(400, 'Invalid request. Refresh and try again.');
    const response = await change(store => {
      if (store.conversations.some(item => item.inquiryId === messageId)) return result(200, { ok: true });
      if (!allowNewChat(req)) return fail(429, 'Too many requests. Try again in a minute.');
      const id = crypto.randomUUID();
      const createdAt = timestamp();
      store.conversations.push({
        id, inquiryId: messageId, channel, name, email, status: 'open', updatedAt: createdAt,
        messages: [{ id: messageId, sender: 'customer', text: message, createdAt }]
      });
      return { ...result(201, { ok: true }, true), newChatId: id };
    });
    if (response.newChatId) await onNewChat(response.newChatId);
    return response;
  }

  async function inbox(req, res, id, user) {
    if (req.method === 'GET') {
      const { conversations } = await read();
      if (!id) {
        const entries = conversations.map(inboxEntry).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        return json(res, 200, entries);
      }
      const conversation = conversations.find(item => item.id === id);
      if (!conversation) return json(res, 404, { error: 'Conversation not found.' });
      return json(res, 200, { ...inboxEntry(conversation), messages: conversation.messages });
    }
    if (!id || !['POST', 'PATCH'].includes(req.method)) return json(res, 405, { error: 'Method not allowed.' });
    const data = await writeBody(req);
    const response = await change(store => {
      const conversation = store.conversations.find(item => item.id === id);
      if (!conversation) return fail(404, 'Conversation not found.');
      if (req.method === 'PATCH') {
        if (!['open', 'closed'].includes(data?.status)) return fail(400, 'Choose an open or closed status.');
        if (conversation.status === data.status) return result(200, inboxEntry(conversation));
        conversation.status = data.status;
      } else {
        const content = text(data?.message, 2000);
        const messageId = text(data?.messageId, 36);
        if (!content || !messageIdPattern.test(messageId)) return fail(400, 'Enter a reply of up to 2,000 characters.');
        if (conversation.messages.some(message => message.id === messageId && message.sender === 'support')) {
          return result(200, inboxEntry(conversation));
        }
        if (conversation.status === 'closed') return fail(409, 'Reopen this conversation before replying.');
        conversation.messages.push({
          id: messageId, sender: 'support', text: content,
          createdAt: timestamp(), author: user.name || user.username
        });
      }
      conversation.updatedAt = timestamp();
      return result(200, inboxEntry(conversation), true);
    });
    return send(res, response);
  }

  async function updates(req, res, id, user) {
    if (req.method === 'GET' && !id) {
      const { updates } = await read();
      const entries = user ? updates : updates.filter(update => update.published)
        .map(({ id, title, message, publishedAt }) => ({ id, title, message, publishedAt }));
      const sortKey = user ? 'updatedAt' : 'publishedAt';
      return json(res, 200, entries.sort((a, b) => b[sortKey].localeCompare(a[sortKey])));
    }
    if (!user || (id ? req.method !== 'PUT' : req.method !== 'POST')) {
      return json(res, 405, { error: 'Method not allowed.' });
    }
    const data = await writeBody(req);
    const title = text(data?.title, 100);
    const message = text(data?.message, 2500);
    if (!title || !message || typeof data.published !== 'boolean') {
      return json(res, 400, { error: 'Enter a title and an update message.' });
    }
    const response = await change(store => {
      const previous = store.updates.find(item => item.id === id);
      if (id && !previous) return fail(404, 'Update not found.');
      const now = timestamp();
      const update = {
        id: previous?.id || crypto.randomUUID(), title, message, published: data.published, updatedAt: now,
        publishedAt: data.published ? previous?.publishedAt || now : null
      };
      if (previous) Object.assign(previous, update);
      else store.updates.push(update);
      return result(previous ? 200 : 201, update, true);
    });
    return send(res, response);
  }

  async function pendingCount() {
    const { conversations } = await read();
    return conversations.filter(conversation => conversation.status === 'open' &&
      conversation.messages.at(-1)?.sender === 'customer').length;
  }

  return { customerChat, createInquiry, inbox, updates, pendingCount };
};
