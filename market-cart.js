const cartKey = 'jz-market-cart';

export function readMarketCart() {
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

export function saveMarketCart(cart) {
  localStorage.setItem(cartKey, JSON.stringify(cart));
}

export function connectCartNavigation(header, floating) {
  let quantity = 0;

  function updateFloating() {
    const rect = header.getBoundingClientRect();
    floating.hidden = quantity === 0 || (rect.top >= 0 && rect.bottom <= innerHeight);
  }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(updateFloating, { threshold: 1 }).observe(header);
  } else {
    window.addEventListener('scroll', updateFloating, { passive: true });
  }
  window.addEventListener('resize', updateFloating);

  return {
    setCount(count) {
      quantity = count;
      for (const control of [header, floating]) {
        control.querySelector('[data-cart-count]').textContent = count;
        control.setAttribute('aria-label', `My cart, ${count} ${count === 1 ? 'item' : 'items'}`);
      }
      updateFloating();
    },
    target() {
      updateFloating();
      return floating.hidden ? header : floating;
    }
  };
}

const feedbackTimers = new WeakMap();

export function animateCartAddition(product, button, source, target) {
  clearTimeout(feedbackTimers.get(button));
  button.classList.add('cart-added');
  feedbackTimers.set(button, setTimeout(() => button.classList.remove('cart-added'), 1250));

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      typeof Element.prototype.animate !== 'function') return;

  const start = source?.getBoundingClientRect();
  const sourceVisible = start && start.top + start.height / 2 > 0 && start.top + start.height / 2 < innerHeight;
  const from = sourceVisible ? start : button.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  if (!to.width || !to.height) return;

  const flyer = document.createElement('div');
  flyer.className = 'cart-flight';
  flyer.setAttribute('aria-hidden', 'true');
  flyer.append(createProductThumbnail(product));
  const startX = from.left + from.width / 2;
  const startY = from.top + from.height / 2;
  const deltaX = to.left + to.width / 2 - startX;
  const deltaY = to.top + to.height / 2 - startY;
  flyer.style.left = `${startX - 37}px`;
  flyer.style.top = `${startY - 37}px`;
  (button.closest('dialog[open]') || document.body).append(flyer);

  const flight = flyer.animate([
    { transform: 'translate(0, 0) scale(.7)', opacity: .9, offset: 0 },
    { transform: `translate(${deltaX * .35}px, ${deltaY * .35 - 45}px) scale(1)`, opacity: 1, offset: .35 },
    { transform: `translate(${deltaX}px, ${deltaY}px) scale(.18)`, opacity: .15, offset: 1 }
  ], { duration: 650, easing: 'cubic-bezier(.17,.65,.32,1)' });

  flight.finished.then(() => {
    flyer.remove();
    if (target.isConnected && !target.hidden) {
      target.animate([{ scale: 1 }, { scale: 1.13 }, { scale: 1 }], { duration: 300, easing: 'ease-out' });
    }
  }, () => flyer.remove());
}

export function createProductThumbnail(product) {
  const thumb = document.createElement('span');
  thumb.className = 'market-thumbnail';
  thumb.setAttribute('aria-hidden', 'true');
  thumb.textContent = String(product.name || 'JZ').trim().slice(0, 2).toUpperCase();

  const gallery = Array.isArray(product.images) ? product.images : [];
  const sources = [...new Set([product.image, ...gallery].filter(source => typeof source === 'string' && source.trim()))];
  if (!sources.length) return thumb;

  const image = document.createElement('img');
  image.alt = '';
  image.decoding = 'async';
  let index = 0;
  image.addEventListener('load', () => thumb.replaceChildren(image), { once: true });
  image.addEventListener('error', () => {
    index += 1;
    if (index < sources.length) image.src = sources[index];
  });
  image.src = sources[index];
  return thumb;
}
