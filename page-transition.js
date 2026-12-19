(() => {
  const loader = document.createElement('div');
  loader.className = 'page-transition';
  loader.setAttribute('role', 'status');
  loader.setAttribute('aria-hidden', 'true');
  loader.innerHTML = `
    <div class="page-transition-content">
      <div class="page-transition-mark" aria-hidden="true"><img class="page-transition-logo" src="assets/jz-logo.png" alt="" width="54" height="54"></div>
      <span class="page-transition-label">Loading…</span>
    </div>`;
  document.body.append(loader);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let loadingStarted = 0;
  let hideTimer;

  function hideLoader() {
    clearTimeout(hideTimer);
    loader.classList.remove('is-loading');
    loader.setAttribute('aria-hidden', 'true');
  }

  function showLoader() {
    clearTimeout(hideTimer);
    loadingStarted = performance.now();
    loader.classList.add('is-loading');
    loader.setAttribute('aria-hidden', 'false');
    // Recover if a navigation is cancelled or a document takes too long to load.
    hideTimer = setTimeout(hideLoader, 8000);
  }

  function finishLoading() {
    clearTimeout(hideTimer);
    const minimumDuration = reducedMotion.matches ? 0 : 300;
    hideTimer = setTimeout(hideLoader, Math.max(0, minimumDuration - (performance.now() - loadingStarted)));
  }

  showLoader();
  document.addEventListener('DOMContentLoaded', finishLoading, { once: true });

  window.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey || !(event.target instanceof Element)) return;

    const link = event.target.closest('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target.toLowerCase() !== '_self')) return;

    const destination = new URL(link.href, location.href);
    if (destination.origin !== location.origin ||
        (destination.pathname !== '/' && !destination.pathname.endsWith('.html'))) return;
    if (destination.pathname === location.pathname && destination.search === location.search &&
        destination.href.includes('#')) return;

    showLoader();
  });

  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      showLoader();
      finishLoading();
    }
  });
})();
