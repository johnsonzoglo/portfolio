const form = document.querySelector('#checkoutForm');
const submit = form.querySelector('[type=submit]');
const message = document.querySelector('#checkoutMessage');
const summaryItems = document.querySelector('#summaryItems');
const cartKey = 'jz-market-cart';
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
let cart = [];
const orderRequestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');

try {
  const stored = JSON.parse(localStorage.getItem(cartKey) || '[]');
  if (Array.isArray(stored)) cart = stored.filter(item => typeof item?.id === 'string' && Number.isInteger(item.quantity) && item.quantity > 0);
} catch {
  // An invalid browser cart is treated as empty.
}

async function readJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}.`);
  return response.json();
}

function renderOrder(products) {
  const rows = cart.flatMap(item => {
    const product = products.find(entry => entry.id === item?.id);
    return product ? [{ ...item, product }] : [];
  });
  cart = rows.map(({ id, quantity }) => ({ id, quantity }));
  summaryItems.replaceChildren(...rows.map(({ product, quantity }) => {
    const row = document.createElement('div');
    row.className = 'summary-item';
    const details = document.createElement('div');
    details.className = 'summary-product';
    const thumb = document.createElement('span');
    thumb.className = 'summary-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    thumb.textContent = product.name.slice(0, 2).toUpperCase();
    if (product.image) {
      const image = document.createElement('img');
      image.alt = '';
      image.addEventListener('error', () => image.remove(), { once: true });
      image.addEventListener('load', () => thumb.replaceChildren(image), { once: true });
      image.src = product.image;
    }
    const text = document.createElement('div');
    const name = document.createElement('h3');
    name.textContent = product.name;
    const quantityText = document.createElement('p');
    quantityText.textContent = `Quantity ${quantity}`;
    text.append(name, quantityText);
    details.append(thumb, text);
    const price = document.createElement('strong');
    price.textContent = currency.format(product.price * quantity);
    row.append(details, price);
    return row;
  }));

  const count = rows.reduce((sum, row) => sum + row.quantity, 0);
  document.querySelector('#summaryCount').textContent = `${count} ${count === 1 ? 'item' : 'items'}`;
  document.querySelector('#summaryTotal').textContent = currency.format(
    rows.reduce((sum, row) => sum + row.product.price * row.quantity, 0)
  );
  message.textContent = rows.length ? '' : 'Your cart is empty.';
  submit.disabled = rows.length === 0;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  message.textContent = '';
  submit.disabled = true;
  const data = new FormData(form);
  try {
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId: orderRequestId,
        customer: {
          name: data.get('name'),
          email: data.get('email'),
          phone: data.get('phone'),
          address: data.get('address'),
          note: data.get('note')
        },
        paymentMethod: data.get('paymentMethod'),
        deliveryZone: data.get('deliveryZone'),
        discountCode: data.get('discountCode'),
        items: cart.map(({ id, quantity }) => ({ id, quantity }))
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    form.hidden = true;
    document.querySelector('#orderNumber').textContent = result.orderNumber;
    document.querySelector('#orderTrackingLink').href = result.trackingPath;
    document.querySelector('#orderReceiptStatus').textContent = result.emailQueued
      ? 'Your confirmation email is on its way.'
      : 'Save your private tracking link so you can check the order later.';
    document.querySelector('#orderSuccess').classList.add('visible');
    try {
      localStorage.removeItem(cartKey);
      const key = 'jz-market-orders';
      const recent = JSON.parse(localStorage.getItem(key) || '[]');
      const entry = { number: result.orderNumber, path: result.trackingPath };
      localStorage.setItem(key, JSON.stringify([entry, ...(Array.isArray(recent) ? recent : [])].slice(0, 10)));
    } catch {}
  } catch (error) {
    message.textContent = error.message || 'Could not submit your order request.';
    submit.disabled = false;
  }
});

Promise.all([readJson('/api/products'), readJson('/api/store-settings')])
  .then(([products, settings]) => {
    document.querySelector('#deliveryZone').replaceChildren(...settings.deliveryZones.map(zone =>
      new Option(`${zone.name} — ${currency.format(zone.fee)}`, zone.id)
    ));
    renderOrder(products);
  })
  .catch(() => { message.textContent = 'Could not load your order. Please return to the shop.'; });
