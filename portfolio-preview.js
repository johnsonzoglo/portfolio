function renderPortfolioPreview(container, media) {
  container.querySelector('video')?.pause();
  container.replaceChildren();

  function mediaUrl(value) {
    try {
      if (!value) return '';
      const url = new URL(value, location.href);
      if (url.username || url.password) return '';
      return url.protocol === 'https:' || (url.origin === location.origin && url.pathname.startsWith('/assets/')) ? url.href : '';
    } catch {
      return '';
    }
  }

  const sources = { Video: mediaUrl(media.video), Image: mediaUrl(media.image) };
  const types = Object.keys(sources).filter(type => sources[type]);
  if (!types.length) return false;

  const stage = document.createElement('div');
  stage.className = 'portfolio-media-stage';
  const controls = document.createElement('div');
  controls.className = 'portfolio-media-controls';
  controls.setAttribute('aria-label', 'Preview format');
  controls.setAttribute('role', 'group');

  function show(type) {
    stage.querySelector('video')?.pause();
    const element = document.createElement(type === 'Video' ? 'video' : 'img');
    if (type === 'Video') {
      element.controls = true;
      element.playsInline = true;
      element.preload = 'metadata';
      element.setAttribute('aria-label', `${media.title || 'Portfolio'} video`);
      if (sources.Image) element.poster = sources.Image;
    } else {
      element.alt = media.alt || `${media.title || 'Portfolio'} preview`;
    }
    element.addEventListener('error', () => {
      if (stage.firstElementChild !== element) return;
      const message = document.createElement('p');
      message.className = 'portfolio-media-empty';
      message.textContent = `${type} could not load.`;
      stage.replaceChildren(message);
    }, { once: true });
    element.src = sources[type];
    stage.replaceChildren(element);
    for (const button of controls.children) button.setAttribute('aria-pressed', String(button.textContent === type));
  }

  for (const type of types) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = type;
    button.addEventListener('click', () => show(type));
    controls.append(button);
  }
  if (types.length > 1) container.append(controls);
  container.append(stage);
  show(types[0]);
  return true;
}
