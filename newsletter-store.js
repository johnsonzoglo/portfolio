const crypto = require('node:crypto');

const topics = ['market', 'academy', 'streams'];
const keyPattern = /^[a-f0-9]{64}$/;
const digest = key => crypto.createHash('sha256').update(key).digest('hex');
const publicTopics = value => topics.filter(topic => Array.isArray(value) && value.includes(topic));
const failure = (status, error) => ({ status, value: { error } });
const success = (value, status = 200) => ({ status, value });

module.exports = function newsletterStore({ read, write, validEmail }) {
  let changes = Promise.resolve();

  function update(operation) {
    const task = changes.then(async () => {
      const entries = read();
      const [response, changed] = operation(entries);
      if (changed) await write(entries);
      return response;
    });
    changes = task.catch(() => {});
    return task;
  }

  function subscribe(input) {
    const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
    const selected = publicTopics(input?.topics);
    const key = input?.key;
    if (!validEmail(email) || !selected.length || input?.consent !== true || typeof key !== 'string' || !keyPattern.test(key)) {
      return failure(400, 'Enter a valid email, choose at least one topic, and agree to receive updates.');
    }
    const keyHash = digest(key);
    return update(entries => {
      const existing = entries.find(entry => entry.email === email);
      if (existing) return [success({ manage: existing.keyHash === keyHash })];
      if (entries.some(entry => entry.keyHash === keyHash)) return [failure(400, 'Start a new signup and try again.')];
      const now = new Date().toISOString();
      entries.push({ email, topics: selected, keyHash, createdAt: now, updatedAt: now });
      return [success({ manage: true }, 201), true];
    });
  }

  function manage(input) {
    if (typeof input?.key !== 'string' || !keyPattern.test(input.key)) return failure(404, 'This signup link could not be found.');
    const keyHash = digest(input.key);
    if (input.action === 'read') {
      const entry = read().find(item => item.keyHash === keyHash);
      return entry ? success({ email: entry.email, topics: entry.topics }) : failure(404, 'This signup link could not be found.');
    }
    if (!['save', 'unsubscribe'].includes(input.action)) return failure(400, 'Choose a valid action.');
    const selected = publicTopics(input.topics);
    if (input.action === 'save' && !selected.length) return failure(400, 'Choose at least one topic or unsubscribe.');
    return update(entries => {
      const index = entries.findIndex(entry => entry.keyHash === keyHash);
      if (index === -1) return [failure(404, 'This signup link could not be found.')];
      if (input.action === 'unsubscribe') {
        entries.splice(index, 1);
        return [success({ unsubscribed: true }), true];
      }
      entries[index] = { ...entries[index], topics: selected, updatedAt: new Date().toISOString() };
      return [success({ email: entries[index].email, topics: selected }), true];
    });
  }

  function list() {
    return read().map(({ keyHash, ...entry }) => entry);
  }

  return { subscribe, manage, list };
};
