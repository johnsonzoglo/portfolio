import { animateCartAddition, connectCartNavigation, createProductThumbnail, readMarketCart, saveMarketCart } from './market-cart.js';

const grid = document.querySelector('#productGrid');
const filters = [...document.querySelectorAll('.filter')];
const search = document.querySelector('#marketSearch');
const sort = document.querySelector('#marketSort');
const resultCount = document.querySelector('#resultCount');
const drawer = document.querySelector('#cartDrawer');
const overlay = document.querySelector('#cartOverlay');
const cartTrigger = document.querySelector('#cartTrigger');
const floatingCart = document.querySelector('#floatingCart');
const cartNavigation = connectCartNavigation(cartTrigger, floatingCart);
const cartClose = document.querySelector('#cartClose');
const cartItems = document.querySelector('#cartItems');
const cartEmpty = document.querySelector('#cartEmpty');
const cartItemCount = document.querySelector('#cartItemCount');
const cartTotal = document.querySelector('#cartTotal');
const cartFooter = document.querySelector('#cartFooter');
const notice = document.querySelector('#marketNotice');
const noticeText = document.querySelector('#marketNoticeText');
const noticeMark = notice.querySelector('.market-notice-mark');
const cartStatus = document.querySelector('#cartStatus');
const details = document.querySelector('#marketProductDialog');
const detailAdd = details.querySelector('[data-product-add]');
const detailCart = details.querySelector('[data-product-cart]');
const detailLink = details.querySelector('[data-product-link]');
const detailStatus = details.querySelector('.market-product-status');
const pageRegions = document.querySelectorAll('.shop-header, .shop-page > main, #floatingCart');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', trailingZeroDisplay: 'stripIfInteger' });

let products = [];
let loaded = false;
let cart = readMarketCart();
let focusBeforeCart;
let noticeTimer;
let selectedProduct;
const requestedCategory = new URLSearchParams(location.search).get('category');
let currentFilter = filters.some(button => button.dataset.filter === requestedCategory) ? requestedCategory : 'all';

function esc(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const money = value => currency.format(value);

function art(p){if(p.image)return `<div class="product-art product-image"><img loading="lazy" src="${esc(p.image)}" alt="${esc(p.name)}"></div>`;const a=p.art;if(a==='phone-apple'||a==='phone-galaxy')return `<div class="product-art phone-art ${a==='phone-apple'?'phone-apple':'phone-galaxy'}"><div class="market-device ${a==='phone-galaxy'?'square':''}"><i></i><b>${a==='phone-apple'?'PRO':'AI'}</b></div><span>${esc(p.condition)}</span></div>`;if(a==='laptop'||a==='thinkpad')return `<div class="product-art market-laptop-art ${a==='thinkpad'?'dark-laptop':''}"><div class="product-laptop"><b>${a==='thinkpad'?'WORK / PLAY':'CREATE.'}</b></div><span>${esc(p.condition)}</span></div>`;if(a==='game-fc'||a==='game-forza')return `<div class="product-art game-art ${a}"><div class="game-box"><small>JZ SELECT</small><b>${a==='game-fc'?'FC<br><i>26</i>':'FORZA<br><i>HORIZON 5</i>'}</b><span>READY TO PLAY</span></div></div>`;if(a==='car-sky'||a==='car-night')return `<div class="product-art market-car-art ${a}"><div class="product-car ${a==='car-night'?'luxury':''}"><i></i><b></b><b></b></div><span>${esc(p.condition)}</span></div>`;if(a==='camera')return `<div class="product-art camera-art"><div class="camera-shape"><i></i><b>4K</b></div><span>CREATE ANYWHERE</span></div>`;if(a==='mic')return `<div class="product-art mic-art"><div class="mic-shape"><i></i></div><span>SOUND LIKE A PRO</span></div>`;return `<div class="product-art generic-art"><b>${esc(p.category)}</b><span>JZ MARKET</span></div>`}

function descriptionText(value) {
  return String(value ?? '').replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1').replace(/^\s*#{1,6}\s+/gm, '').trim();
}

function descriptionBlocks(value) {
  const content = descriptionText(value).replace(/(\b(?:key features|features|specifications):)\s*-\s+/gi, '$1\n- ');
  const lines = content.includes('\n- ') ? content.replace(/\s+-\s+/g, '\n- ') : content;
  const blocks = [];
  let list;
  for (const line of lines.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const bullet = line.trim().match(/^[-*•]\s+(.+)$/);
    if (bullet) {
      if (!list) {
        list = document.createElement('ul');
        blocks.push(list);
      }
      const row = document.createElement('li');
      row.textContent = bullet[1];
      list.append(row);
    } else {
      list = undefined;
      const paragraph = document.createElement('p');
      paragraph.textContent = line.trim();
      blocks.push(paragraph);
    }
  }
  return blocks;
}

function stockState(product) {
  if (product.stock <= 0) return ['sold', 'Out of stock'];
  if (product.stock <= 3) return ['low', 'Only ' + product.stock + ' left'];
  return ['available', 'In stock'];
}

function productAction(product) {
  if (product.stock <= 0) return 'Sold out';
  return product.category === 'cars' ? 'Add to inquiry' : 'Add to cart';
}

function showProduct(product) {
  selectedProduct = product;
  detailLink.href = 'product.html?id=' + encodeURIComponent(product.id);
  detailLink.textContent = product.category === 'cars' && product.stock > 0 ? 'Request a viewing' : 'Open listing';
  if (product.category === 'cars' && product.stock > 0) detailLink.hash = 'viewing';
  const visual = details.querySelector('[data-product-visual]');
  visual.innerHTML = art(product);
  visual.querySelector('img')?.removeAttribute('loading');
  details.querySelector('[data-product-category]').textContent = [product.category, product.condition].filter(Boolean).join(' · ');
  details.querySelector('#marketProductTitle').textContent = product.name;
  details.querySelector('[data-product-price]').textContent = money(product.price);
  const [state, stock] = stockState(product);
  const availability = details.querySelector('[data-product-stock]');
  availability.dataset.stock = state;
  availability.textContent = state === 'available' ? product.stock + ' available' : stock;
  details.querySelector('[data-product-description]').replaceChildren(...descriptionBlocks(product.description));
  detailAdd.textContent = productAction(product);
  detailAdd.classList.remove('cart-added');
  detailAdd.disabled = product.stock <= 0;
  detailCart.hidden = !cart.some(item => item.id === product.id);
  detailStatus.textContent = '';
  notice.hidden = true;
  details.showModal();
  details.scrollTop = 0;
  document.body.classList.add('market-product-open');
}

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
    const [state, stock] = stockState(product);
    const summary = descriptionText(product.description).replace(/\s+/g, ' ');
    return `<article class="product" data-id="${esc(product.id)}">
      <div class="market-card-photo">${art(product)}${product.condition ? `<span class="market-condition">${esc(product.condition)}</span>` : ''}</div>
      <div class="product-info">
        <p class="market-product-category">${esc(product.category)}</p>
        <h3><a class="market-listing-link" href="product.html?id=${encodeURIComponent(product.id)}">${esc(product.name)}</a></h3>
        <p class="market-card-summary">${esc(summary)}</p>
        <div class="market-product-meta"><strong>${money(product.price)}</strong><span class="stock-note" data-stock="${state}">${stock}</span></div>
      </div>
      <div class="market-card-actions">
        <button class="market-card-details" type="button" data-details aria-label="Details for ${esc(product.name)}" aria-haspopup="dialog">Details</button>
        <button class="add-cart" type="button" ${state === 'sold' ? 'disabled' : ''}>${productAction(product)} <span aria-hidden="true">+</span></button>
      </div>
    </article>`;
  }).join('');
}

function renderCart() {
  const rows = cart.map(item => ({ ...item, product: products.find(product => product.id === item.id) }));
  cartItems.innerHTML = rows.map(({ product, quantity }) => `
    <div class="cart-item">
      <div class="cart-item-photo"></div>
      <div class="cart-item-details">
        <div class="cart-item-heading">
          <div><p class="cart-item-category">${esc(product.category)}</p><h3><a href="product.html?id=${encodeURIComponent(product.id)}">${esc(product.name)}</a></h3></div>
          <button class="cart-remove" type="button" data-remove="${esc(product.id)}" aria-label="Remove ${esc(product.name)} from cart">Remove</button>
        </div>
        <p class="cart-unit-price">${money(product.price)} each</p>
        <div class="cart-item-bottom">
          <div class="qty">
            <button type="button" aria-label="Decrease quantity of ${esc(product.name)}" data-qty="-1" data-id="${esc(product.id)}">−</button>
            <span>${quantity}</span>
            <button type="button" aria-label="Increase quantity of ${esc(product.name)}" data-qty="1" data-id="${esc(product.id)}" aria-disabled="${quantity >= product.stock}">+</button>
          </div>
          <strong class="cart-line-total">${money(product.price * quantity)}</strong>
        </div>
      </div>
    </div>`).join('');
  for (const [index, slot] of cartItems.querySelectorAll('.cart-item-photo').entries()) {
    slot.append(createProductThumbnail(rows[index].product));
  }
  const quantity = cart.reduce((sum, item) => sum + item.quantity, 0);
  cartNavigation.setCount(quantity);
  cartItemCount.textContent = `${quantity} ${quantity === 1 ? 'item' : 'items'}`;
  cartTotal.textContent = money(rows.reduce((sum, row) => sum + row.product.price * row.quantity, 0));
  cartItems.hidden = rows.length === 0;
  cartEmpty.hidden = rows.length > 0;
  cartFooter.hidden = rows.length === 0;
  try {
    saveMarketCart(cart);
  } catch {
    // The cart remains available during this visit.
  }
}

function showNotice({ message, added }) {
  noticeText.textContent = message;
  cartStatus.textContent = message;
  notice.dataset.result = added ? 'added' : 'unavailable';
  noticeMark.textContent = added ? '✓' : '!';
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    if (!notice.contains(document.activeElement)) notice.hidden = true;
  }, 5200);
}

function openCart() {
  if (!drawer.inert) return;
  focusBeforeCart = document.activeElement;
  for (const region of pageRegions) region.inert = true;
  drawer.inert = false;
  drawer.classList.add('open');
  overlay.classList.add('open');
  cartTrigger.setAttribute('aria-expanded', 'true');
  floatingCart.setAttribute('aria-expanded', 'true');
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
  floatingCart.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('market-cart-open');
  const returnTo = focusBeforeCart?.isConnected && focusBeforeCart.getClientRects().length && !notice.contains(focusBeforeCart)
    ? focusBeforeCart : cartNavigation.target();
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

function addProduct(product) {
  const cartItem = cart.find(item => item.id === product.id);
  if ((cartItem?.quantity || 0) >= product.stock) {
    return { added: false, message: `All available units of ${product.name} are already in your cart.` };
  }
  if (cartItem) cartItem.quantity++;
  else cart.push({ id: product.id, quantity: 1 });
  renderCart();
  return { added: true, message: `${product.name} added to your cart.` };
}

grid.addEventListener('click', event => {
  if (event.target.closest('[data-reset]')) {
    currentFilter = 'all';
    search.value = '';
    renderProducts();
    search.focus();
    return;
  }
  const button = event.target.closest('.add-cart, [data-details]');
  if (!button || button.disabled) return;
  const card = button.closest('.product');
  const product = products.find(item => item.id === card.dataset.id);
  if (button.hasAttribute('data-details')) showProduct(product);
  else {
    const result = addProduct(product);
    showNotice(result);
    if (result.added) animateCartAddition(product, button, card.querySelector('.market-card-photo'), cartNavigation.target());
    else button.classList.remove('cart-added');
  }
});

details.querySelector('.market-product-close').addEventListener('click', () => details.close());
details.addEventListener('click', event => {
  if (event.target === details) details.close();
});
details.addEventListener('close', () => {
  document.body.classList.remove('market-product-open');
});
detailAdd.addEventListener('click', () => {
  const result = addProduct(selectedProduct);
  detailStatus.textContent = result.message;
  detailCart.hidden = false;
  if (result.added) animateCartAddition(selectedProduct, detailAdd, details.querySelector('.market-product-visual'), detailCart);
  else detailAdd.classList.remove('cart-added');
});
detailCart.addEventListener('click', () => {
  details.close();
  openCart();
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
floatingCart.addEventListener('click', openCart);
document.querySelector('#viewCart').addEventListener('click', openCart);
document.querySelector('#continueBrowsing').addEventListener('click', closeCart);
drawer.querySelector('[data-close-cart]').addEventListener('click', closeCart);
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

function normalizeCart(savedCart) {
  const currentCart = new Map();
  for (const { id, quantity } of savedCart) {
    const product = products.find(item => item.id === id);
    if (product?.stock > 0) currentCart.set(id, Math.min(product.stock, (currentCart.get(id) || 0) + quantity));
  }
  return [...currentCart].map(([id, quantity]) => ({ id, quantity }));
}

function refreshSavedCart() {
  if (!loaded) return;
  cart = normalizeCart(readMarketCart());
  renderCart();
}

window.addEventListener('pageshow', event => {
  if (event.persisted) refreshSavedCart();
});
window.addEventListener('storage', event => {
  if (event.key === 'jz-market-cart' || event.key === null) refreshSavedCart();
});

renderProducts();
fetch('/api/products').then(response => {
  if (!response.ok) throw new Error('Product catalog unavailable.');
  return response.json();
}).then(data => {
  products = data;
  cart = normalizeCart(cart);
  loaded = true;
  renderProducts();
  renderCart();
  if (new URLSearchParams(location.search).get('cart') === 'open') openCart();
}).catch(() => {
  grid.innerHTML = '<p class="load-error" role="status">The market could not load. Please refresh the page.</p>';
}).finally(() => {
  grid.setAttribute('aria-busy', 'false');
});
