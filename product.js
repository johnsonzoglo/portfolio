import { animateCartAddition, connectCartNavigation, readMarketCart, saveMarketCart } from './market-cart.js';
import { wireInquiry } from './site-forms.js';

const select = selector => document.querySelector(selector);
const status = select('#listing-status');
const actionStatus = select('#listing-action-status');
const add = select('#listing-add');
const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', trailingZeroDisplay: 'stripIfInteger' });
const photo = select('#listing-photo');
const gallery = select('#listing-gallery');
const id = new URLSearchParams(location.search).get('id');
const cartNavigation = connectCartNavigation(select('#listingCart'), select('#listingFloatingCart'));

function refreshCartCount() {
  cartNavigation.setCount(readMarketCart().reduce((total, item) => total + item.quantity, 0));
}

refreshCartCount();
window.addEventListener('pageshow', refreshCartCount);
window.addEventListener('storage', event => {
  if (event.key === 'jz-market-cart' || event.key === null) refreshCartCount();
});

function imageAddress(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value, location.href);
    return url.origin === location.origin || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function renderGallery(product) {
  const extra = Array.isArray(product.images) ? product.images : [];
  const images = [...new Set([product.image, ...extra].map(imageAddress).filter(Boolean))];
  if (!images.length) return;
  const empty = select('#listing-photo-label');
  function show(index) {
    photo.alt = product.name + (images.length > 1 ? ' — photo ' + (index + 1) : '');
    photo.src = images[index];
    photo.hidden = false;
    empty.hidden = true;
    for (const [number, button] of Array.from(gallery.children).entries()) {
      button.setAttribute('aria-pressed', String(number === index));
    }
  }
  photo.addEventListener('error', () => {
    photo.hidden = true;
    empty.hidden = false;
  });
  if (images.length > 1) {
    images.forEach((image, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', 'Show photo ' + (index + 1));
      const thumb = document.createElement('img');
      thumb.src = image;
      thumb.alt = '';
      button.append(thumb);
      button.addEventListener('click', () => show(index));
      gallery.append(button);
    });
    gallery.hidden = false;
  }
  show(0);
}

function addToCart(product) {
  const cart = readMarketCart();
  const quantity = cart.filter(item => item.id === product.id).reduce((total, item) => total + item.quantity, 0);
  if (quantity >= product.stock) {
    add.classList.remove('cart-added');
    actionStatus.textContent = 'All available units are already in your cart.';
    return;
  }
  const next = cart.filter(item => item.id !== product.id);
  next.push({ id: product.id, quantity: quantity + 1 });
  try {
    saveMarketCart(next);
  } catch {
    actionStatus.textContent = 'Cart storage is unavailable in this browser.';
    return;
  }
  actionStatus.textContent = 'Added to your cart.';
  refreshCartCount();
  animateCartAddition(product, add, select('.jz-product-visual'), cartNavigation.target());
}

function renderVehicle(product) {
  const details = product.vehicle || {};
  const fields = [['Model year', details.year], ['Mileage', details.mileage], ['Location', details.location]];
  const specs = select('#vehicle-specs');
  for (const [label, value] of fields) {
    if (!value) continue;
    const item = document.createElement('div');
    const name = document.createElement('dt');
    const content = document.createElement('dd');
    name.textContent = label;
    content.textContent = value;
    item.append(name, content);
    specs.append(item);
  }
  specs.hidden = !specs.childElementCount;
  if (product.stock <= 0) return;
  select('#viewing-link').hidden = false;
  const viewing = select('#viewing');
  viewing.hidden = false;
  wireInquiry(select('#viewing-form'), { kind: 'vehicle', productId: product.id },
    'Viewing request sent. Johnson can confirm the details by email.');
  if (location.hash === '#viewing') viewing.scrollIntoView();
}

async function renderListing() {
  if (!id) throw new Error('This listing is unavailable.');
  const response = await fetch('/api/product?' + new URLSearchParams({ id }));
  if (!response.ok) throw new Error('This listing is unavailable.');
  const product = await response.json();
  select('#listing-name').textContent = product.name;
  select('#listing-category').textContent = [product.category, product.condition].filter(Boolean).join(' · ');
  select('#listing-price').textContent = price.format(product.price);
  select('#listing-stock').textContent = product.stock <= 0 ? 'Out of stock' : product.stock <= 3 ? 'Only ' + product.stock + ' left' : 'In stock';
  select('#listing-description').textContent = String(product.description || '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/^#+\s+/gm, '');
  renderGallery(product);
  status.hidden = true;
  select('#listing').hidden = false;
  if (product.category === 'cars') renderVehicle(product);
  else if (product.stock > 0) {
    add.hidden = false;
    add.addEventListener('click', () => addToCart(product));
  }
}

select('#listing-share').addEventListener('click', async () => {
  const link = new URL(location.pathname + location.search, location.origin).href;
  try {
    await navigator.clipboard.writeText(link);
    actionStatus.textContent = 'Listing link copied.';
  } catch {
    actionStatus.textContent = link;
  }
});

renderListing().catch(error => { status.textContent = error.message; });
