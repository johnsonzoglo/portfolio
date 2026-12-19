const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { jsonStore } = require('./customer-workflows');

const scrypt = promisify(crypto.scrypt);
const passwordOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const sessionAge = 7 * 24 * 60 * 60;
const tokenHash = token => crypto.createHash('sha256').update(token).digest('hex');
const validToken = token => /^[A-Za-z0-9_-]{43}$/.test(token || '');

async function passwordDigest(password, salt) {
  return scrypt(password, salt, 64, passwordOptions);
}

function newSession(data, account, previousToken) {
  const now = Date.now();
  for (const [hash, session] of Object.entries(data.sessions)) {
    if (session.expires <= now) delete data.sessions[hash];
  }
  if (validToken(previousToken)) delete data.sessions[tokenHash(previousToken)];
  const token = crypto.randomBytes(32).toString('base64url');
  data.sessions[tokenHash(token)] = { learnerId: account.id, expires: now + sessionAge * 1000 };
  return { token, account };
}

function cleanProgress(course, value) {
  const lessonIds = new Set(course.lessons.map(lesson => lesson.id));
  const completed = Array.isArray(value?.completed) ? [...new Set(value.completed.filter(id => lessonIds.has(id)))] : [];
  const notes = {};
  for (const id of lessonIds) {
    if (typeof value?.notes?.[id] === 'string') notes[id] = value.notes[id].slice(0, 4000);
  }
  const lastLesson = lessonIds.has(value?.lastLesson) ? value.lastLesson : undefined;
  const project = Array.isArray(value?.project) ? [...new Set(value.project.filter(index => Number.isInteger(index) && index >= 0 && index < 40))] : [];
  return { completed, notes, ...(lastLesson && { lastLesson }), project };
}

function learnerProfile(account) {
  return account ? { learner: { id: account.id, name: account.name, email: account.email }, learning: account.learning || {} } : { learner: null, learning: {} };
}

module.exports = function createLearnerStore(file) {
  const store = jsonStore(file, { accounts: [], sessions: {}, redeemed: {} });

  async function register({ name, email, password }, previousToken) {
    const salt = crypto.randomBytes(16).toString('hex');
    const digest = await passwordDigest(password, salt);
    return store.change(data => {
      if (data.accounts.some(account => account.email === email)) return { duplicate: true };
      const account = {
        id: crypto.randomUUID(), name, email, passwordHash: `${salt}:${digest.toString('hex')}`, learning: {}, legacyCourses: [],
        createdAt: new Date().toISOString()
      };
      data.accounts.push(account);
      return newSession(data, account, previousToken);
    });
  }

  async function login(email, password, previousToken) {
    const account = (await store.read()).accounts.find(item => item.email === email);
    const [salt, stored] = (account?.passwordHash || `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
    const actual = await passwordDigest(password, salt);
    const expected = Buffer.from(stored, 'hex');
    if (!account || expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
    return store.change(data => newSession(data, data.accounts.find(item => item.id === account.id), previousToken));
  }

  async function accountFor(token) {
    if (!validToken(token)) return null;
    const data = await store.read();
    const session = data.sessions[tokenHash(token)];
    if (!session || session.expires <= Date.now()) return null;
    return data.accounts.find(account => account.id === session.learnerId) || null;
  }

  async function logout(token) {
    if (validToken(token)) await store.change(data => {
      delete data.sessions[tokenHash(token)];
      return true;
    });
  }

  function saveProgress(learnerId, course, progress) {
    const clean = cleanProgress(course, progress);
    return store.change(data => {
      const account = data.accounts.find(item => item.id === learnerId);
      if (!account) return;
      account.learning[course.id] = clean;
      return clean;
    });
  }

  function redeem(learnerId, courseId, code) {
    const hash = tokenHash(code);
    return store.change(data => {
      if (data.redeemed[hash] && data.redeemed[hash] !== learnerId) return false;
      const account = data.accounts.find(item => item.id === learnerId);
      if (!account) return false;
      data.redeemed[hash] = learnerId;
      if (!account.legacyCourses.includes(courseId)) account.legacyCourses.push(courseId);
      return true;
    });
  }

  async function listForAdmin() {
    const { accounts } = await store.read();
    return accounts.map(account => ({
      id: account.id,
      name: account.name,
      email: account.email,
      createdAt: account.createdAt,
      legacyCourses: account.legacyCourses || [],
      learning: Object.fromEntries(Object.entries(account.learning || {}).map(([courseId, state]) => [courseId, {
        completed: Array.isArray(state?.completed) ? state.completed : [],
        lastLesson: state.lastLesson
      }]))
    }));
  }

  return { register, login, accountFor, logout, saveProgress, redeem, listForAdmin };
};

module.exports.profile = learnerProfile;
module.exports.sessionAge = sessionAge;
