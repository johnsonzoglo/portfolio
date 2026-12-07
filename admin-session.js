const adminSession = {
  key: 'jz-admin-token',
  destinations: new Set(['academy-admin.html', 'portfolio-admin.html', 'operations.html', 'team.html', 'invoice.html']),

  signIn({ expired = false } = {}) {
    if (expired) sessionStorage.removeItem(this.key);
    const params = new URLSearchParams();
    const page = location.pathname.split('/').pop();
    if (this.destinations.has(page)) params.set('next', page + location.search + location.hash);
    if (expired) params.set('expired', '1');
    const query = params.toString();
    location.replace(query ? `admin.html?${query}` : 'admin.html');
  },

  destination() {
    const next = new URLSearchParams(location.search).get('next');
    if (!next) return '';
    try {
      const url = new URL(next, location.href);
      const page = url.pathname.split('/').pop();
      return url.origin === location.origin && url.pathname === `/${page}` && this.destinations.has(page)
        ? url.pathname + url.search + url.hash
        : '';
    } catch {
      return '';
    }
  }
};

const adminToolNav = document.querySelector('body.ops-page > header > nav');
if (adminToolNav) {
  const switcher = document.createElement('details');
  switcher.className = 'admin-tool-switcher';
  switcher.innerHTML = `<summary>Admin menu</summary>
    <nav aria-label="Admin sections">
      <a href="admin.html#overview">Overview</a>
      <div><p>Market</p><a href="admin.html#products">Products</a><a href="admin.html#orders">Orders</a><a href="operations.html">Operations</a></div>
      <div><p>Content</p><a href="portfolio-admin.html">Portfolio previews</a><a href="academy-admin.html">Academy courses</a><a href="admin.html#streams">Streams</a></div>
      <div><p>Access</p><a href="team.html">Team access</a></div>
      <div><p>Public site</p><a href="index.html">Portfolio ↗</a><a href="shop.html">Market ↗</a><a href="learn.html">Academy ↗</a></div>
    </nav>`;
  for (const link of switcher.querySelectorAll('a')) {
    if (link.pathname === location.pathname && !link.hash) link.setAttribute('aria-current', 'page');
  }
  adminToolNav.prepend(switcher);
  document.addEventListener('pointerdown', event => {
    if (!switcher.contains(event.target)) switcher.open = false;
  });
  switcher.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !switcher.open) return;
    switcher.open = false;
    switcher.querySelector('summary').focus();
  });
}
