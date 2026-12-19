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
