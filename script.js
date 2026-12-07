const reveals = document.querySelectorAll('.reveal');

const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.12 }
);

reveals.forEach((element, index) => {
  element.style.transitionDelay = `${Math.min(index % 3, 2) * 80}ms`;
  observer.observe(element);
});

const year = document.querySelector('#year');
if (year) year.textContent = new Date().getFullYear();

const detailDialog = document.querySelector('#portfolioDetail');
if (detailDialog) {
  const title = detailDialog.querySelector('#detailTitle');
  const category = detailDialog.querySelector('#detailCategory');
  const preview = detailDialog.querySelector('#detailMedia');
  const body = detailDialog.querySelector('#detailBody');
  const contactTitle = document.querySelector('#contactTitle');
  const contactTopic = document.querySelector('#contactTopic');
  const contactEmail = document.querySelector('#contactEmail');
  const emailAddress = contactEmail.getAttribute('href');
  let returnFocus;
  let mediaRequest;

  document.querySelectorAll('.detail-trigger').forEach(button => {
    button.addEventListener('click', () => {
      const card = button.closest('article');
      returnFocus = button;
      title.textContent = card.querySelector('h3').textContent;
      category.textContent = card.querySelector('.work-info > p')?.textContent || 'What I do';
      body.replaceChildren(card.querySelector('template').content.cloneNode(true));
      detailDialog.showModal();
      mediaRequest?.abort();
      mediaRequest = new AbortController();
      fetch('/api/portfolio/media', { signal: mediaRequest.signal })
        .then(response => response.ok ? response.json() : [])
        .then(cards => {
          const media = cards.find(item => item.id === card.dataset.portfolioCard);
          if (detailDialog.open && returnFocus === button && media) {
            preview.hidden = !renderPortfolioPreview(preview, media);
          }
        })
        .catch(() => {});
    });
  });

  detailDialog.addEventListener('click', event => {
    if (event.target === detailDialog) detailDialog.close();
  });
  body.addEventListener('click', event => {
    const inquiry = event.target.closest('a[data-inquiry]');
    if (!inquiry || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const topic = inquiry.dataset.inquiry;
    contactTopic.textContent = topic;
    contactTopic.hidden = false;
    contactEmail.href = `${emailAddress}?subject=${encodeURIComponent(topic)}`;
    returnFocus = contactTitle;
    detailDialog.close();
  });
  detailDialog.addEventListener('close', () => {
    mediaRequest?.abort();
    preview.querySelector('video')?.pause();
    preview.replaceChildren();
    preview.hidden = true;
    returnFocus?.focus({ preventScroll: true });
  });
}

// Give project visuals a subtle, tactile response to the pointer.
document.querySelectorAll('.project-visual').forEach((card) => {
  card.addEventListener('pointermove', (event) => {
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--x', `${event.clientX - rect.left}px`);
    card.style.setProperty('--y', `${event.clientY - rect.top}px`);
  });
});
