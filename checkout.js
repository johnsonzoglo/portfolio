import { createProductThumbnail } from './market-cart.js';

const form = document.querySelector('#checkoutForm');
const submit = form.querySelector('[type=submit]');
const submitLabel = document.querySelector('#checkoutSubmitLabel');
const message = document.querySelector('#checkoutMessage');
const summaryItems = document.querySelector('#summaryItems');
const summary = document.querySelector('.checkout-summary');
const summaryPricing = document.querySelector('#summaryPricing');
const summaryLoading = document.querySelector('#summaryLoading');
const deliverySelect = document.querySelector('#deliveryZone');
const emptyState = document.querySelector('#checkoutEmpty');
const successState = document.querySelector('#orderSuccess');
const details = form.closest('.checkout-details');
const cartKey = 'jz-market-cart';
let currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', trailingZeroDisplay: 'stripIfInteger' });
let cart = [];
let catalog;
let storeSettings;
let subtotal = 0;
let canSubmit = false;
let loadingOrder = false;
let submitting = false;
let orderSubmitted = false;
const orderRequestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');

function readCart() {
  try {
    const stored = JSON.parse(localStorage.getItem(cartKey) || '[]');
    if (Array.isArray(stored)) return stored.filter(item => typeof item?.id === 'string' && Number.isInteger(item.quantity) && item.quantity > 0);
  } catch {
    // An invalid browser cart is treated as empty.
  }
  return [];
}

async function readJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}.`);
  return response.json();
}

function updateEstimate() {
  if (!storeSettings || !cart.length) return;
  const zone = storeSettings.deliveryZones.find(item => item.id === deliverySelect.value);
  if (!zone) {
    document.querySelector('#summaryDelivery').textContent = 'Unavailable';
    document.querySelector('#summaryTaxRow').hidden = true;
    document.querySelector('#summaryEstimate').textContent = '—';
    return;
  }
  const deliveryFee = Number(zone.fee);
  const taxRate = Number(storeSettings.taxRate) || 0;
  const tax = Math.round(subtotal * taxRate) / 100;
  const total = Math.round((subtotal + deliveryFee + tax) * 100) / 100;
  document.querySelector('#summaryDelivery').textContent = deliveryFee === 0 ? 'Free' : currency.format(deliveryFee);
  document.querySelector('#summaryTaxRow').hidden = taxRate === 0;
  document.querySelector('#summaryTax').textContent = currency.format(tax);
  document.querySelector('#summaryEstimate').textContent = currency.format(total);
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
    const text = document.createElement('div');
    const name = document.createElement('h3');
    name.textContent = product.name;
    const quantityText = document.createElement('p');
    quantityText.textContent = `Qty ${quantity} · ${currency.format(product.price)} each`;
    text.append(name, quantityText);
    details.append(createProductThumbnail(product), text);
    const price = document.createElement('strong');
    price.textContent = currency.format(product.price * quantity);
    row.append(details, price);
    return row;
  }));

  const count = rows.reduce((sum, row) => sum + row.quantity, 0);
  document.querySelector('#summaryCount').textContent = `${count} ${count === 1 ? 'item' : 'items'}`;
  subtotal = rows.reduce((sum, row) => sum + Math.round(row.product.price * row.quantity * 100) / 100, 0);
  document.querySelector('#summaryTotal').textContent = currency.format(subtotal);
  summaryPricing.hidden = rows.length === 0;
  summaryLoading.hidden = rows.length > 0;
  summaryLoading.textContent = 'There are no items in your cart.';
  form.hidden = rows.length === 0;
  emptyState.hidden = rows.length > 0;
  summary.hidden = rows.length === 0;
  details.classList.toggle('checkout-details-empty', rows.length === 0);

  const unavailable = rows.find(row => row.quantity > Math.min(row.product.stock, 10));
  canSubmit = rows.length > 0 && !unavailable && deliverySelect.options.length > 0;
  message.textContent = unavailable
    ? `${unavailable.product.name} has only ${Math.min(unavailable.product.stock, 10)} units available per order. Edit your cart to continue.`
    : !deliverySelect.options.length ? 'Delivery options are unavailable. Please try again later.' : '';
  submit.disabled = !canSubmit;
  updateEstimate();
}

deliverySelect.addEventListener('change', updateEstimate);

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  message.textContent = '';
  submitting = true;
  submit.disabled = true;
  submit.setAttribute('aria-busy', 'true');
  submitLabel.textContent = 'Sending order…';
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
    orderSubmitted = true;
    form.hidden = true;
    document.querySelector('#orderNumber').textContent = result.orderNumber;
    document.querySelector('#orderTrackingLink').href = result.trackingPath;
    document.querySelector('#orderReceiptStatus').textContent = result.emailQueued
      ? 'Your confirmation email is on its way.'
      : 'Save your private tracking link so you can check the order later.';
    successState.classList.add('visible');
    document.body.classList.add('checkout-complete');
    document.querySelector('#checkoutTitle').textContent = 'Order confirmation';
    document.querySelector('#checkoutIntroText').hidden = true;
    const backLink = document.querySelector('#checkoutBack');
    backLink.href = 'shop.html';
    backLink.textContent = '← Back to Market';
    document.querySelector('#orderTitle').textContent = 'Your order';
    document.querySelector('#editCart').hidden = true;
    document.querySelector('#summaryEstimateCosts').hidden = true;
    document.querySelector('#summaryEstimateLabel').textContent = 'Order total';
    document.querySelector('#summaryEstimate').textContent = currency.format(result.total);
    document.querySelector('#summaryNote').textContent = 'Includes delivery, any applicable discount and tax.';
    successState.focus({ preventScroll: true });
    successState.scrollIntoView({ block: 'start' });
    try {
      localStorage.removeItem(cartKey);
      const key = 'jz-market-orders';
      const recent = JSON.parse(localStorage.getItem(key) || '[]');
      const entry = { number: result.orderNumber, path: result.trackingPath };
      localStorage.setItem(key, JSON.stringify([entry, ...(Array.isArray(recent) ? recent : [])].slice(0, 10)));
    } catch {}
  } catch (error) {
    message.textContent = error.message || 'Could not submit your order request.';
  } finally {
    submitting = false;
    if (!orderSubmitted) submit.disabled = !canSubmit;
    submit.removeAttribute('aria-busy');
    submitLabel.textContent = 'Place order request';
  }
});

async function loadOrder() {
  if (loadingOrder) return;
  loadingOrder = true;
  submit.disabled = true;
  try {
    [catalog, storeSettings] = await Promise.all([readJson('/api/products'), readJson('/api/store-settings')]);
    currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: storeSettings.currency || 'USD', trailingZeroDisplay: 'stripIfInteger' });
    const previousZone = deliverySelect.value;
    deliverySelect.replaceChildren(...storeSettings.deliveryZones.map(zone =>
      new Option(`${zone.name} — ${Number(zone.fee) === 0 ? 'Free' : currency.format(zone.fee)}`, zone.id)
    ));
    if (storeSettings.deliveryZones.some(zone => zone.id === previousZone)) deliverySelect.value = previousZone;
    cart = readCart();
    renderOrder(catalog);
  } catch {
    canSubmit = false;
    summaryPricing.hidden = true;
    summary.hidden = false;
    emptyState.hidden = true;
    form.hidden = false;
    details.classList.remove('checkout-details-empty');
    summaryLoading.hidden = false;
    summaryLoading.textContent = 'Could not load your order.';
    document.querySelector('#summaryCount').textContent = 'Order unavailable';
    message.textContent = 'Could not load your order. Please return to your cart and try again.';
  } finally {
    loadingOrder = false;
  }
}

window.addEventListener('pageshow', event => {
  if (event.persisted && !submitting && !orderSubmitted) loadOrder();
});
window.addEventListener('storage', event => {
  if ((event.key === cartKey || event.key === null) && catalog && !loadingOrder && !submitting && !orderSubmitted) {
    cart = readCart();
    renderOrder(catalog);
  }
});

loadOrder();
