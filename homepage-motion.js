const progress = document.querySelector('.home-scroll-progress');
const bar = progress.firstElementChild;
let scrollFrame = 0;

function updateProgress() {
  scrollFrame = 0;
  const root = document.scrollingElement;
  const range = root.scrollHeight - root.clientHeight;
  const fraction = range > 0 ? Math.min(1, Math.max(0, root.scrollTop / range)) : 0;
  bar.style.transform = 'scaleX(' + fraction + ')';
}

function scheduleProgress() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateProgress);
}

progress.hidden = false;
updateProgress();
window.addEventListener('scroll', scheduleProgress, { passive: true });
window.addEventListener('resize', scheduleProgress);
window.addEventListener('pageshow', scheduleProgress);
if ('ResizeObserver' in window) new ResizeObserver(scheduleProgress).observe(document.body);

if ('IntersectionObserver' in window) {
  const reveals = new IntersectionObserver(entries => {
    for (const entry of entries) entry.target.classList.toggle('home-in-view', entry.isIntersecting);
  }, { rootMargin: '0px 0px -38px 0px' });
  for (const item of document.querySelectorAll('[data-home-reveal]')) reveals.observe(item);
}

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
document.addEventListener('click', event => {
  if (reduceMotion.matches || event.button !== 0 || !(event.target instanceof Element) ||
      typeof Element.prototype.animate !== 'function') return;

  let x = event.clientX;
  let y = event.clientY;
  if (event.detail === 0) {
    const control = event.target.closest('a[href], button');
    if (!control) return;
    const rect = control.getBoundingClientRect();
    x = rect.left + rect.width / 2;
    y = rect.top + rect.height / 2;
  }

  const pulse = document.createElement('span');
  pulse.className = 'home-click-pulse';
  pulse.setAttribute('aria-hidden', 'true');
  pulse.style.left = x + 'px';
  pulse.style.top = y + 'px';
  const context = event.target.closest('dialog[open]') || document.body;
  context.append(pulse);
  const animation = pulse.animate([
    { transform: 'translate(-50%, -50%) scale(.22)', opacity: 1 },
    { transform: 'translate(-50%, -50%) scale(1.18)', opacity: 0 }
  ], { duration: 410, easing: 'cubic-bezier(.18,.64,.29,1)' });
  const removePulse = () => pulse.remove();
  animation.finished.then(removePulse, removePulse);
}, { capture: true });
