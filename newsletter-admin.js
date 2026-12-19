const topicNames = { market: 'Market', academy: 'Academy', streams: 'Streams' };

export default async function mountNewsletter(root, request) {
  const list = root.querySelector('[data-newsletter-list]');
  const filter = root.querySelector('[data-newsletter-filter]');
  const status = root.querySelector('[data-newsletter-status]');
  const refresh = root.querySelector('[data-newsletter-refresh]');
  let entries = [];

  function render() {
    const visible = filter.value ? entries.filter(entry => entry.topics.includes(filter.value)) : entries;
    status.textContent = visible.length === 1 ? '1 subscriber' : visible.length + ' subscribers';
    list.replaceChildren(...visible.map(entry => {
      const item = document.createElement('li');
      const email = document.createElement('strong');
      email.textContent = entry.email;
      const topics = document.createElement('span');
      topics.textContent = entry.topics.map(topic => topicNames[topic]).join(', ');
      item.append(email, topics);
      return item;
    }));
  }

  async function load() {
    refresh.disabled = true;
    try {
      entries = await request('/api/admin/newsletter');
      render();
    } finally {
      refresh.disabled = false;
    }
  }

  filter.addEventListener('change', render);
  refresh.addEventListener('click', () => {
    load().catch(error => { status.textContent = error.message; });
  });
  await load();
}
