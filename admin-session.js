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
