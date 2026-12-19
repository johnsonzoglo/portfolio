const replayGrid = document.querySelector('#replayGrid');
const highlightGrid = document.querySelector('#highlightGrid');
const highlights = document.querySelector('#highlights');
const emptyVault = document.querySelector('#emptyVault');
const streamCount = document.querySelector('#streamCount');

function formatDate(value) {
  return new Intl.DateTimeFormat('en', { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(`${value}T12:00:00`));
}

function replayCard(stream, clip) {
  const card = document.createElement('article');
  card.className = 'replay-card';
  if (!clip) {
    card.id = 'replay-' + stream.id;
    card.classList.toggle('featured', Boolean(stream.featured));
  }
  const frame = document.createElement('div');
  frame.className = 'replay-video';
  const player = document.createElement('video');
  player.controls = true;
  player.playsInline = true;
  player.preload = clip ? 'none' : 'metadata';
  player.src = stream.src + (clip ? '#t=' + clip.start + ',' + clip.end : '');
  player.setAttribute('aria-label', clip ? clip.title : stream.title);
  frame.append(player);
  if (clip) {
    player.addEventListener('timeupdate', () => {
      if (player.currentTime >= clip.end && !player.paused) player.pause();
    });
    player.addEventListener('play', () => {
      if (player.currentTime < clip.start || player.currentTime >= clip.end) player.currentTime = clip.start;
    });
  } else if (stream.featured) {
    const badge = document.createElement('span');
    badge.textContent = 'Featured replay';
    frame.append(badge);
  }
  const info = document.createElement('div');
  info.className = 'replay-info';
  const copy = document.createElement('div');
  const meta = document.createElement('small');
  meta.textContent = stream.game + ' / ' + (clip ? (clip.end - clip.start) + ' sec' : formatDate(stream.date));
  const title = document.createElement('h3');
  title.textContent = clip ? clip.title : stream.title;
  copy.append(meta, title);
  if (clip) {
    const link = document.createElement('a');
    link.className = 'replay-link';
    link.textContent = 'Watch full replay';
    link.href = '#replay-' + encodeURIComponent(stream.id);
    copy.append(link);
  }
  info.append(copy);
  card.append(frame, info);
  return card;
}

async function renderStreams() {
  const response = await fetch('/api/streams');
  if (!response.ok) throw new Error('Stream library unavailable');
  const streams = await response.json();
  replayGrid.replaceChildren(...streams.map(stream => replayCard(stream)));
  const clips = streams.filter(stream => stream.highlight?.title);
  highlightGrid.replaceChildren(...clips.map(stream => replayCard(stream, stream.highlight)));
  highlights.hidden = !clips.length;
  streamCount.textContent = streams.length;
  emptyVault.classList.toggle('hidden', streams.length > 0);
  if (location.hash.startsWith('#replay-')) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

renderStreams().catch(() => {
  emptyVault.classList.remove('hidden');
  emptyVault.querySelector('h3').textContent = 'The vault is unavailable';
  emptyVault.querySelector('p').textContent = 'Please check back shortly.';
});
