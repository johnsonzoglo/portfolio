export default async function mountTeam(root, request) {
  const form = root.querySelector('#teamForm');
  const list = root.querySelector('#teamList');
  const message = root.querySelector('#teamMessage');
  const roles = ['owner', 'manager', 'staff'];

  async function load() {
    const users = await request('/api/admin/users');
    list.replaceChildren(...users.map(user => {
      const row = document.createElement('div');
      row.className = 'list-row';
      const identity = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = user.name;
      const username = document.createElement('small');
      username.textContent = '@' + user.username;
      identity.append(name, document.createElement('br'), username);
      const role = document.createElement('select');
      role.dataset.role = user.id;
      role.setAttribute('aria-label', `Role for ${user.name}`);
      for (const value of roles) role.add(new Option(value, value, false, user.role === value));
      const status = document.createElement('span');
      status.textContent = user.active !== false ? 'Active' : 'Disabled';
      const password = document.createElement('button');
      password.type = 'button';
      password.dataset.password = user.id;
      password.textContent = 'Reset password';
      const activity = document.createElement('button');
      activity.type = 'button';
      activity.dataset.active = user.id;
      activity.dataset.value = String(user.active === false);
      activity.textContent = user.active !== false ? 'Disable' : 'Enable';
      row.append(identity, role, status, password, activity);
      return row;
    }));
  }

  async function update(id, changes) {
    await request('/api/admin/users/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(changes) });
  }

  async function run(action, success) {
    message.textContent = '';
    try {
      await action();
      await load();
      message.textContent = success;
    } catch (error) {
      message.textContent = error.message;
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      const data = Object.fromEntries(new FormData(form));
      await request('/api/admin/users', { method: 'POST', body: JSON.stringify(data) });
      form.reset();
    }, 'Account added.');
  });
  list.addEventListener('change', event => {
    const { role } = event.target.dataset;
    if (role) run(() => update(role, { role: event.target.value }), 'Role updated.');
  });
  list.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { password, active, value } = button.dataset;
    if (password) {
      const next = prompt('Enter a new password with at least 8 characters:');
      if (next) run(() => update(password, { password: next }), 'Password updated.');
    }
    if (active) run(() => update(active, { active: value === 'true' }), 'Account status updated.');
  });

  await load();
}
