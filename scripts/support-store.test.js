const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const createSupportStore = require('../support-store');

async function fixture(t, saved) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'jz-support-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'support.json');
  if (saved !== undefined) await fs.writeFile(file, JSON.stringify(saved));
  const store = createSupportStore(file, {
    json: (res, status, value) => ({ status, value }),
    body: async req => req.body,
    onNewChat: async () => {}
  });
  return { store, file };
}

const get = { method: 'GET', headers: {}, socket: { remoteAddress: '127.0.0.1' } };
const user = { name: 'Owner', username: 'owner' };
const time = '2026-12-20T00:00:00.000Z';
const messageId = () => crypto.randomBytes(18).toString('hex');

test('empty and partially initialized support files load an empty inbox', async t => {
  for (const saved of [undefined, null, [], {}, { conversations: null, updates: [] }]) {
    const { store } = await fixture(t, saved);
    assert.deepEqual(await store.inbox(get, {}, undefined, user), { status: 200, value: [] });
    assert.deepEqual(await store.updates(get, {}, undefined), { status: 200, value: [] });
    assert.deepEqual(await store.customerChat(get, { setHeader() {} }), { status: 200, value: null });
    assert.equal(await store.pendingCount(), 0);
  }
});

test('an existing conversation list remains readable and survives adding an inquiry', async t => {
  const conversation = {
    id: crypto.randomUUID(), name: 'Customer', email: 'customer@example.com', status: 'open', updatedAt: time,
    messages: [{ id: messageId(), sender: 'customer', text: 'Existing message', createdAt: time }]
  };

  for (const saved of [[conversation], { conversations: [conversation] }]) {
    const { store, file } = await fixture(t, saved);
    const inbox = await store.inbox(get, {}, undefined, user);
    assert.equal(inbox.value[0].preview, 'Existing message');
    assert.equal(await store.pendingCount(), 1);
    const result = await store.createInquiry(get, {
      name: 'New customer', email: 'new@example.com', message: 'New inquiry',
      messageId: messageId(), channel: 'project'
    });
    assert.equal(result.status, 201);
    const written = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.deepEqual(written.conversations[0], conversation);
    assert.equal(written.conversations.length, 2);
    assert.deepEqual(written.updates, []);
  }
});

test('existing announcements and additional store fields survive a new chat', async t => {
  const update = {
    id: crypto.randomUUID(), title: 'Announcement', message: 'Existing update',
    published: true, publishedAt: time, updatedAt: time
  };
  const { store, file } = await fixture(t, { updates: [update], version: 1 });
  assert.deepEqual(await store.inbox(get, {}, undefined, user), { status: 200, value: [] });
  assert.equal((await store.updates(get, {}, undefined)).value[0].title, update.title);

  let cookie;
  await store.customerChat(get, { setHeader(name, value) { cookie = value.split(';')[0]; } });
  const req = {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' }, socket: get.socket,
    body: { name: 'Customer', email: 'test@example.com', message: 'Hello', messageId: messageId() }
  };
  assert.equal((await store.customerChat(req, {})).status, 201);
  const written = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.deepEqual(written.updates, [update]);
  assert.equal(written.version, 1);
  assert.equal(written.conversations[0].messages[0].text, 'Hello');

  const conversationId = written.conversations[0].id;
  const reply = { ...req, body: { message: 'Hello back', messageId: messageId() } };
  assert.equal((await store.inbox(reply, {}, conversationId, user)).status, 200);
  const chat = await store.customerChat({ ...get, headers: { cookie } }, {});
  assert.deepEqual(chat.value.messages.map(message => message.text), ['Hello', 'Hello back']);
});

test('invalid non-list data is retained and reported', async t => {
  const saved = { conversations: { unexpected: 'record' }, updates: [] };
  const { store, file } = await fixture(t, saved);
  await assert.rejects(store.inbox(get, {}, undefined, user), /conversation and update lists/);
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), saved);
});
