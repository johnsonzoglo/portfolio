import { wireInquiry } from './site-forms.js';

const form = document.querySelector('#project-form');
wireInquiry(form, { kind: 'project' }, 'Inquiry sent. Johnson can reply to the email you provided.');
for (const choice of document.querySelectorAll('[data-service]')) {
  choice.addEventListener('click', () => {
    form.elements.service.value = choice.dataset.service;
    form.elements.name.focus({ preventScroll: true });
  });
}

async function showPrices() {
  const response = await fetch('/api/services');
  if (!response.ok) return;
  const { servicePrices } = await response.json();
  const format = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', trailingZeroDisplay: 'stripIfInteger' });
  for (const label of document.querySelectorAll('[data-price]')) {
    const price = servicePrices?.[label.dataset.price];
    if (!Number.isFinite(price) || price <= 0) continue;
    label.textContent = 'Starting at ' + format.format(price);
    label.hidden = false;
  }
}

showPrices().catch(() => {});
