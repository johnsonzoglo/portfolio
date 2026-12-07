const path = require('path');
const readline = require('node:readline/promises');
const { seedOwner } = require('../owner-account');

const dataDirectory = path.join(__dirname, '..', 'data');
const usersFile = path.join(dataDirectory, 'users.json');

function readHidden(prompt) {
  if (process.env.ADMIN_PASSWORD) return Promise.resolve(process.env.ADMIN_PASSWORD);
  if (!process.stdin.isTTY || !process.stdin.setRawMode) {
    return Promise.reject(new Error('An interactive terminal is required.'));
  }

  return new Promise((resolve, reject) => {
    let value = '';
    process.stdout.write(prompt);
    process.stdin.setEncoding('utf8');
    process.stdin.setRawMode(true);
    process.stdin.resume();

    const finish = () => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener('data', onData);
      process.stdout.write('\n');
    };
    const onData = input => {
      for (const character of input) {
        if (character === '\u0003') {
          finish();
          reject(new Error('Password update cancelled.'));
          return;
        }
        if (character === '\r' || character === '\n') {
          finish();
          resolve(value);
          return;
        }
        if (character === '\u007f' || character === '\b') {
          if (value) {
            value = value.slice(0, -1);
            process.stdout.write('\b \b');
          }
          continue;
        }
        if (character >= ' ') {
          value += character;
          process.stdout.write('*');
        }
      }
    };
    process.stdin.on('data', onData);
  });
}

async function readEmail() {
  if (process.env.ADMIN_EMAIL) return process.env.ADMIN_EMAIL;
  if (!process.stdin.isTTY) throw new Error('Set ADMIN_EMAIL or run this command in an interactive terminal.');
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await prompt.question('Owner email: ');
  } finally {
    prompt.close();
  }
}

async function main() {
  const email = await readEmail();
  const password = await readHidden('New owner password: ');
  seedOwner(usersFile, { email, password, reset: true });
  console.log('Owner credentials saved.');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
