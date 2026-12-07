const mediaToken = sessionStorage.getItem(adminSession.key);
const editor = document.querySelector('#portfolioEditor');
const list = document.querySelector('#portfolioCardList');
const form = document.querySelector('#portfolioMediaForm');
const fields = document.querySelector('#portfolioMediaFields');
const preview = document.querySelector('#portfolioLivePreview');
const pageStatus = document.querySelector('#portfolioAdminStatus');
const saveStatus = document.querySelector('#portfolioSaveStatus');
const mediaRoute = '/api/admin/portfolio/media';
let cards = [];
let selected;

async function mediaRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${mediaToken}`, ...options.headers }
  });
  if (response.status === 401) {
    adminSession.signIn({ expired: true });
    throw new Error('Sign in to edit previews.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The request failed.');
  return data;
}

function currentMedia() {
  return Object.fromEntries(['image', 'video', 'alt'].map(key => [key, form.elements[key].value.trim()]));
}

function refreshPreview() {
  if (renderPortfolioPreview(preview, { ...currentMedia(), title: selected.title })) return;
  const message = document.createElement('p');
  message.className = 'portfolio-media-empty';
  message.textContent = 'Add an image or video to see how it will look.';
  preview.append(message);
}

function selectCard(card) {
  selected = card;
  form.reset();
  document.querySelector('#selectedSection').textContent = card.section;
  document.querySelector('#selectedCard').textContent = card.title;
  for (const key of ['image', 'video', 'alt']) form.elements[key].value = card[key];
  for (const button of list.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.card === card.id));
  saveStatus.textContent = '';
  refreshPreview();
}

function renderCardList() {
  for (const section of new Set(cards.map(card => card.section))) {
    const group = document.createElement('div');
    const heading = document.createElement('h3');
    heading.textContent = section;
    group.append(heading);
    for (const card of cards.filter(item => item.section === section)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.card = card.id;
      button.textContent = card.title;
      group.append(button);
    }
    list.append(group);
  }
}

function setBusy(busy) {
  fields.disabled = busy;
  for (const button of list.querySelectorAll('button')) button.disabled = busy;
}

list.addEventListener('click', event => {
  const button = event.target.closest('button[data-card]');
  if (button) selectCard(cards.find(card => card.id === button.dataset.card));
});
document.querySelector('#refreshPreview').addEventListener('click', refreshPreview);

for (const kind of ['image', 'video']) {
  const input = form.elements[`${kind}File`];
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    const limit = kind === 'image' ? 5_000_000 : 100_000_000;
    if (file.size > limit) {
      saveStatus.textContent = `Choose a file no larger than ${limit / 1_000_000} MB.`;
      input.value = '';
      return;
    }
    setBusy(true);
    saveStatus.textContent = `Uploading ${kind}…`;
    try {
      const uploaded = await mediaRequest('/api/admin/portfolio/upload', {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file
      });
      form.elements[kind].value = uploaded.url;
      refreshPreview();
      saveStatus.textContent = 'Upload ready. Save preview to update the portfolio.';
    } catch (error) {
      saveStatus.textContent = error.message;
    } finally {
      input.value = '';
      setBusy(false);
    }
  });
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  setBusy(true);
  saveStatus.textContent = 'Saving…';
  try {
    const saved = await mediaRequest(`${mediaRoute}/${selected.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(currentMedia())
    });
    cards = cards.map(card => card.id === saved.id ? saved : card);
    selectCard(saved);
    saveStatus.textContent = 'Preview saved and visible on the portfolio.';
  } catch (error) {
    saveStatus.textContent = error.message;
  } finally {
    setBusy(false);
  }
});

if (!mediaToken) {
  adminSession.signIn();
} else {
  mediaRequest(mediaRoute).then(items => {
    cards = items;
    renderCardList();
    selectCard(cards[0]);
    editor.hidden = false;
    pageStatus.textContent = '';
  }).catch(error => { pageStatus.textContent = error.message; });
}
