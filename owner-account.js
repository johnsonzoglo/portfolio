const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

class OwnerSeedConfigurationError extends Error {}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}

function seedOwner(usersFile, { email, password, reset = false }) {
  let users;
  try {
    users = JSON.parse(fs.readFileSync(usersFile, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    users = [];
  }
  if (!Array.isArray(users)) throw new Error('The user database must contain a list of accounts.');

  const owner = users.find(user => user.role === 'owner' && user.username === 'owner');
  if (!reset && users.some(user => user.role === 'owner')) return false;
  const address = String(email || '').trim().toLowerCase();
  if (!address && !password && !reset) return false;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || address.length > 254) {
    throw new OwnerSeedConfigurationError('ADMIN_EMAIL must contain a valid email address.');
  }
  if (typeof password !== 'string' || password.length < 12 || password.length > 200) {
    throw new OwnerSeedConfigurationError('ADMIN_PASSWORD must contain 12 to 200 characters.');
  }
  if (users.some(user => user !== owner && [user.username, user.email].includes(address))) {
    throw new OwnerSeedConfigurationError('The owner email is already used by another account.');
  }
  if (!owner && users.some(user => user.username === 'owner')) {
    throw new OwnerSeedConfigurationError('The owner username is already used by another account.');
  }

  const account = owner || {
    id: crypto.randomUUID(),
    username: 'owner',
    name: 'Johnson Zoglo',
    role: 'owner',
    createdAt: new Date().toISOString()
  };
  Object.assign(account, { email: address, passwordHash: hashPassword(password), active: true });
  if (!owner) users.unshift(account);

  fs.mkdirSync(path.dirname(usersFile), { recursive: true });
  const temporary = `${usersFile}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(users, null, 2), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temporary, usersFile);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  return true;
}

module.exports = { hashPassword, seedOwner, OwnerSeedConfigurationError };
