const grid = document.querySelector('#productGrid');
const filters = [...document.querySelectorAll('.filter')];
const search = document.querySelector('#marketSearch');
const sort = document.querySelector('#marketSort');
const resultCount = document.querySelector('#resultCount');
const drawer = document.querySelector('#cartDrawer');
const overlay = document.querySelector('#cartOverlay');
const cartTrigger = document.querySelector('#cartTrigger');
const cartClose = document.querySelector('#cartClose');
const cartItems = document.querySelector('#cartItems');
const cartEmpty = document.querySelector('#cartEmpty');
const cartCount = document.querySelector('#cartCount');
const cartTotal = document.querySelector('#cartTotal');
const cartFooter = document.querySelector('#cartFooter');
const notice = document.querySelector('#marketNotice');
const noticeText = document.querySelector('#marketNoticeText');
const cartStatus = document.querySelector('#cartStatus');
const pageRegions = document.querySelectorAll('.shop-header, .shop-page > .social-rail, .shop-page > main');
const cartKey = 'jz-market-cart';
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

let products = [];
let loaded = false;
let cart = readCart();
let focusBeforeCart;
let noticeTimer;
const requestedCategory = new URLSearchParams(location.search).get('category');
let currentFilter = filters.some(button => button.dataset.filter === requestedCategory) ? requestedCategory : 'all';

function readCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(cartKey) || '[]');
    if (!Array.isArray(saved)) return [];
    return saved.filter(item => item && typeof item.id === 'string').map(item => ({
      id: item.id,
      quantity: Math.max(1, Math.floor(Number(item.quantity) || 1))
    }));
  } catch {
    return [];
  }
}

function esc(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const money = value => currency.format(value);

function art(p){if(p.image)return `<div class="product-art product-image"><img loading="lazy" src="${esc(p.image)}" alt="${esc(p.name)}"></div>`;const a=p.art;if(a==='phone-apple'||a==='phone-galaxy')return `<div class="product-art phone-art ${a==='phone-apple'?'phone-apple':'phone-galaxy'}"><div class="market-device ${a==='phone-galaxy'?'square':''}"><i></i><b>${a==='phone-apple'?'PRO':'AI'}</b></div><span>${esc(p.condition)}</span></div>`;if(a==='laptop'||a==='thinkpad')return `<div class="product-art market-laptop-art ${a==='thinkpad'?'dark-laptop':''}"><div class="product-laptop"><b>${a==='thinkpad'?'WORK / PLAY':'CREATE.'}</b></div><span>${esc(p.condition)}</span></div>`;if(a==='game-fc'||a==='game-forza')return `<div class="product-art game-art ${a}"><div class="game-box"><small>JZ SELECT</small><b>${a==='game-fc'?'FC<br><i>26</i>':'FORZA<br><i>HORIZON 5</i>'}</b><span>READY TO PLAY</span></div></div>`;if(a==='car-sky'||a==='car-night')return `<div class="product-art market-car-art ${a}"><div class="product-car ${a==='car-night'?'luxury':''}"><i></i><b></b><b></b></div><span>${esc(p.condition)}</span></div>`;if(a==='camera')return `<div class="product-art camera-art"><div class="camera-shape"><i></i><b>4K</b></div><span>CREATE ANYWHERE</span></div>`;if(a==='mic')return `<div class="product-art mic-art"><div class="mic-shape"><i></i></div><span>SOUND LIKE A PRO</span></div>`;return `<div class="product-art generic-art"><b>${esc(p.category)}</b><span>JZ MARKET</span></div>`}

function renderProducts() {
  for (const button of filters) {
    const selected = button.dataset.filter === currentFilter;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  if (!loaded) return;

  const terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const visible = products.filter(product => {
    const text = [product.name, product.category, product.condition, product.description].join(' ').toLowerCase();
    return (currentFilter === 'all' || product.category === currentFilter) && terms.every(term => text.includes(term));
  });
  if (sort.value === 'price-asc') visible.sort((a, b) => a.price - b.price);
  if (sort.value === 'price-desc') visible.sort((a, b) => b.price - a.price);
  if (sort.value === 'name') visible.sort((a, b) => a.name.localeCompare(b.name));

  resultCount.textContent = `${visible.length} ${visible.length === 1 ? 'product' : 'products'}`;
  if (!visible.length) {
    grid.innerHTML = products.length
      ? '<div class="catalog-message"><h3>No matches</h3><p>Try another search or category.</p><button type="button" data-reset>Show all products</button></div>'
      : '<div class="catalog-message"><h3>The shelves are quiet</h3><p>There are no products listed yet. Check back for new arrivals.</p></div>';
    return;
  }
  grid.innerHTML = visible.map(product => {
    const available = product.stock > 0;
    const action = available ? (product.category === 'cars' ? 'Add to inquiry' : 'Add to cart') : 'Sold out';
    return `<article class="product" data-id="${esc(product.id)}">
      ${art(product)}
      <div class="product-info">
        <div><p>${esc(product.category)} · ${esc(product.condition)}</p><h3>${esc(product.name)}</h3><small>${esc(product.description)}</small></div>
        <strong>${money(product.price)}</strong>
      </div>
      <p class="stock-note" data-low-stock="${available && product.stock <= 3}">${available ? `${Number(product.stock)} available` : 'Out of stock'}</p>
      <button class="add-cart" type="button" ${available ? '' : 'disabled'}>${action} <span aria-hidden="true">+</span></button>
    </article>`;
  }).join('');
}

function renderCart() {
  const rows = cart.map(item => ({ ...item, product: products.find(product => product.id === item.id) }));
  cartItems.innerHTML = rows.map(({ product, quantity }) => `
    <div class="cart-item">
      <div><h3>${esc(product.name)}</h3><p>${money(product.price)} each</p>
        <div class="qty">
          <button type="button" aria-label="Decrease quantity" data-qty="-1" data-id="${esc(product.id)}">−</button>
          <span>${quantity}</span>
          <button type="button" aria-label="Increase quantity" data-qty="1" data-id="${esc(product.id)}" aria-disabled="${quantity >= product.stock}">+</button>
        </div>
      </div>
      <button type="button" data-remove="${esc(product.id)}">Remove</button>
    </div>`).join('');
  cartCount.textContent = cart.reduce((sum, item) => sum + item.quantity, 0);
  cartTotal.textContent = money(rows.reduce((sum, row) => sum + row.product.price * row.quantity, 0));
  cartEmpty.hidden = rows.length > 0;
  cartFooter.hidden = rows.length === 0;
  try {
    localStorage.setItem(cartKey, JSON.stringify(cart));
  } catch {
    // The cart remains available during this visit.
  }
}

function showNotice(message) {
  noticeText.textContent = message;
  cartStatus.textContent = message;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    if (!notice.contains(document.activeElement)) notice.hidden = true;
  }, 5200);
}

function openCart() {
  focusBeforeCart = document.activeElement;
  for (const region of pageRegions) region.inert = true;
  drawer.inert = false;
  drawer.classList.add('open');
  overlay.classList.add('open');
  cartTrigger.setAttribute('aria-expanded', 'true');
  document.body.classList.add('market-cart-open');
  cartClose.focus();
  notice.hidden = true;
}

function closeCart() {
  if (drawer.inert) return;
  drawer.inert = true;
  drawer.classList.remove('open');
  overlay.classList.remove('open');
  for (const region of pageRegions) region.inert = false;
  cartTrigger.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('market-cart-open');
  const returnTo = focusBeforeCart?.isConnected && !notice.contains(focusBeforeCart) ? focusBeforeCart : cartTrigger;
  returnTo.focus();
}

for (const button of filters) {
  button.addEventListener('click', () => {
    currentFilter = button.dataset.filter;
    renderProducts();
  });
}
search.addEventListener('input', renderProducts);
sort.addEventListener('change', renderProducts);

grid.addEventListener('click', event => {
  if (event.target.closest('[data-reset]')) {
    currentFilter = 'all';
    search.value = '';
    renderProducts();
    search.focus();
    return;
  }
  const button = event.target.closest('.add-cart');
  if (!button || button.disabled) return;
  const product = products.find(item => item.id === button.closest('.product').dataset.id);
  const cartItem = cart.find(item => item.id === product.id);
  if (cartItem?.quantity >= product.stock) {
    showNotice(`All available units of ${product.name} are already in your cart.`);
    return;
  }
  if (cartItem) cartItem.quantity++;
  else cart.push({ id: product.id, quantity: 1 });
  renderCart();
  showNotice(`${product.name} added to your cart.`);
});

cartItems.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || button.getAttribute('aria-disabled') === 'true') return;
  const { remove, id, qty } = button.dataset;
  if (remove) {
    cart = cart.filter(item => item.id !== remove);
  } else {
    const item = cart.find(row => row.id === id);
    item.quantity += Number(qty);
    if (item.quantity === 0) cart = cart.filter(row => row !== item);
  }
  renderCart();
  const replacement = [...cartItems.querySelectorAll('[data-qty]')]
    .find(control => control.dataset.id === id && control.dataset.qty === qty);
  (replacement || (cart.length ? cartClose : document.querySelector('#continueBrowsing'))).focus();
});

cartTrigger.addEventListener('click', openCart);
document.querySelector('#viewCart').addEventListener('click', openCart);
document.querySelector('#continueBrowsing').addEventListener('click', closeCart);
cartClose.addEventListener('click', closeCart);
overlay.addEventListener('click', closeCart);
document.addEventListener('keydown', event => {
  if (drawer.inert) return;
  if (event.key === 'Escape') closeCart();
  if (event.key !== 'Tab') return;
  const controls = [...drawer.querySelectorAll('button, a[href]')].filter(control => !control.closest('[hidden]'));
  const first = controls[0];
  const last = controls.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

renderProducts();
fetch('/api/products').then(response => {
  if (!response.ok) throw new Error('Product catalog unavailable.');
  return response.json();
}).then(data => {
  products = data;
  const currentCart = new Map();
  for (const { id, quantity } of cart) {
    const product = products.find(item => item.id === id);
    if (product?.stock > 0) currentCart.set(id, Math.min(product.stock, (currentCart.get(id) || 0) + quantity));
  }
  cart = [...currentCart].map(([id, quantity]) => ({ id, quantity }));
  loaded = true;
  renderProducts();
  renderCart();
}).catch(() => {
  grid.innerHTML = '<p class="load-error" role="status">The market could not load. Please refresh the page.</p>';
}).finally(() => {
  grid.setAttribute('aria-busy', 'false');
});
