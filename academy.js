const catalog = document.querySelector('#academyCourses');
const statusMessage = document.querySelector('#academyStatus');
const cardTemplate = document.querySelector('#academyCard');
const workspace = document.querySelector('#learningSpace');
const workspaceTitle = document.querySelector('#workspace-title');
const curriculum = document.querySelector('#courseLessons');
const lessonTitle = document.querySelector('#currentLesson');
const lessonPosition = document.querySelector('#lessonPosition');
const lessonContent = document.querySelector('#lessonContent');
const complete = document.querySelector('#completeLesson');
const notes = document.querySelector('#lessonNotes');
const previous = document.querySelector('#previousLesson');
const next = document.querySelector('#nextLesson');
const progress = document.querySelector('#courseProgress');
const progressText = document.querySelector('#courseProgressText');
const player = document.querySelector('#academyPlayer');
const accessPanel = document.querySelector('#academyAccess');
const accessPrice = document.querySelector('#academyPrice');
const purchase = document.querySelector('#academyPurchase');
const unlockForm = document.querySelector('#academyUnlockForm');
const accessStatus = document.querySelector('#academyAccessStatus');
const notesPanel = document.querySelector('#academyNotes');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const storageKey = 'jz-academy-learning';

let courses = [];
let activeCourse;
let lessonIndex = 0;
let learning = {};
const grants = new Map();

try {
  learning = JSON.parse(localStorage.getItem(storageKey) || '{}') || {};
} catch {
  // Ignore stale browser data.
}

function courseState(course) {
  return learning[course.id] ??= { completed: [], notes: {} };
}

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(learning));
  } catch {
    // The current lesson remains usable without persistent storage.
  }
}

function renderCatalog() {
  const existing = new Map([...catalog.children].map(card => [card.dataset.course, card]));
  for (const [index, course] of courses.entries()) {
    const card = existing.get(course.id) || cardTemplate.content.firstElementChild.cloneNode(true);
    const state = courseState(course);
    card.dataset.course = course.id;
    card.href = `#course/${course.id}`;
    card.querySelector('.academy-course-icon').textContent = ['</>', '◉', '▶'][index % 3];
    const paid = course.lessons.filter(lesson => lesson.access === 'paid').length;
    const free = course.lessons.length - paid;
    const accessSummary = [free ? `${free} free` : '', paid ? `${paid} paid` : ''].filter(Boolean).join(' · ');
    card.querySelector('.overline').textContent = `${course.topic} · ${accessSummary}`;
    card.querySelector('h3').textContent = course.title;
    card.querySelector('.academy-course-description').textContent = course.description;
    card.querySelector('.academy-course-action').textContent = state.lastLesson ? 'Continue course ↗' : 'Start course ↗';
    if (!existing.has(course.id)) catalog.append(card);
  }
}

function lessonEndpoint(course, lesson, action) {
  return `/api/academy/courses/${encodeURIComponent(course.id)}/lessons/${encodeURIComponent(lesson.id)}/${action}`;
}

function lessonGrant(lesson) {
  if (grants.has(lesson.id)) return grants.get(lesson.id);
  try {
    return JSON.parse(sessionStorage.getItem(`jz-lesson-${lesson.id}`) || 'null');
  } catch {
    return null;
  }
}

function renderLessonVideo(lesson, grant) {
  player.querySelector('video')?.pause();
  player.replaceChildren();
  if (lesson.access === 'paid' && !grant) {
    player.hidden = true;
    return;
  }
  if (!lesson.hasVideo) {
    player.textContent = 'A video has not been added to this lesson yet.';
    player.hidden = false;
    return;
  }
  const video = document.createElement('video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.setAttribute('aria-label', `${lesson.title} video`);
  const source = lessonEndpoint(activeCourse, lesson, 'video');
  video.src = grant ? `${source}?access=${encodeURIComponent(grant.token)}` : source;
  video.addEventListener('error', () => {
    if (player.firstElementChild !== video) return;
    if (grant) {
      grants.delete(lesson.id);
      try { sessionStorage.removeItem(`jz-lesson-${lesson.id}`); } catch {}
      renderLesson();
      accessStatus.textContent = 'Video access expired or could not load. Enter your lesson code to try again.';
    } else {
      player.textContent = 'This lesson video could not load.';
    }
  }, { once: true });
  player.append(video);
  player.hidden = false;
}

function renderLesson() {
  const state = courseState(activeCourse);
  const lesson = activeCourse.lessons[lessonIndex];
  const total = activeCourse.lessons.length;
  const grant = lesson.access === 'paid' ? lessonGrant(lesson) : null;
  const locked = lesson.access === 'paid' && !grant;
  workspaceTitle.textContent = activeCourse.title;
  lessonTitle.textContent = lesson.title;
  const accessLabel = lesson.access === 'paid' ? `Paid · ${currency.format(lesson.price)}` : 'Free';
  lessonPosition.textContent = [`Lesson ${lessonIndex + 1} of ${total}`, accessLabel, lesson.duration].filter(Boolean).join(' · ');
  lessonContent.textContent = locked ? '' : (grant?.content || lesson.content || '');
  accessPanel.hidden = !locked;
  accessStatus.textContent = '';
  unlockForm.reset();
  accessPrice.textContent = locked ? `${currency.format(lesson.price)} for this lesson. Request payment details or enter the code you already have.` : '';
  purchase.href = `mailto:hello@johnsonzoglo.com?subject=${encodeURIComponent(`JZ Academy lesson: ${lesson.title}`)}&body=${encodeURIComponent(`I would like payment details for “${lesson.title}” in “${activeCourse.title}” (${currency.format(lesson.price)}).`)}`;
  renderLessonVideo(lesson, grant);
  notesPanel.hidden = locked;
  notes.value = state.notes[lesson.id] || '';
  complete.disabled = locked;
  previous.disabled = lessonIndex === 0;
  next.disabled = lessonIndex === total - 1;
  renderProgress();
}

function renderProgress() {
  const state = courseState(activeCourse);
  const lesson = activeCourse.lessons[lessonIndex];
  const total = activeCourse.lessons.length;
  const completed = activeCourse.lessons.filter(item => state.completed.includes(item.id)).length;
  const isComplete = state.completed.includes(lesson.id);
  progress.max = total;
  progress.value = completed;
  progressText.textContent = `${completed} of ${total} complete`;
  complete.textContent = isComplete ? '✓ Completed' : 'Mark complete';
  complete.setAttribute('aria-pressed', String(isComplete));
  curriculum.replaceChildren(...activeCourse.lessons.map((item, index) => {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = `#course/${activeCourse.id}/${item.id}`;
    const name = document.createElement('span');
    const badge = document.createElement('small');
    name.textContent = `${index + 1}. ${item.title}${state.completed.includes(item.id) ? ' ✓' : ''}`;
    badge.textContent = item.access === 'paid' ? `Paid · ${currency.format(item.price)}` : 'Free';
    badge.dataset.access = item.access;
    link.append(name, badge);
    if (index === lessonIndex) link.setAttribute('aria-current', 'step');
    li.append(link);
    return li;
  }));
}

function openCourse() {
  const olderLessonLinks = {
    '#first-web-page': 'first-web-page',
    '#window-light': 'window-portrait',
    '#short-video': 'short-video'
  };
  if (olderLessonLinks[location.hash]) history.replaceState(null, '', `#course/${olderLessonLinks[location.hash]}`);
  const [, courseId, lessonId] = location.hash.split('/');
  if (!location.hash.startsWith('#course/')) {
    if (location.hash !== '#learningSpace') {
      player.querySelector('video')?.pause();
      workspace.hidden = true;
    }
    return;
  }
  const course = courses.find(item => item.id === courseId);
  if (!course?.lessons.length) return;
  activeCourse = course;
  const state = courseState(course);
  lessonIndex = Math.max(0, course.lessons.findIndex(lesson => lesson.id === (lessonId || state.lastLesson)));
  state.lastLesson = course.lessons[lessonIndex].id;
  persist();
  renderCatalog();
  workspace.hidden = false;
  renderLesson();
  (lessonId ? lessonTitle : workspaceTitle).focus({ preventScroll: true });
  workspace.scrollIntoView({ block: 'start' });
}

function goToLesson(index) {
  location.hash = `course/${activeCourse.id}/${activeCourse.lessons[index].id}`;
}

previous.addEventListener('click', () => goToLesson(lessonIndex - 1));
next.addEventListener('click', () => goToLesson(lessonIndex + 1));
complete.addEventListener('click', () => {
  const state = courseState(activeCourse);
  const id = activeCourse.lessons[lessonIndex].id;
  state.completed = state.completed.includes(id) ? state.completed.filter(item => item !== id) : [...state.completed, id];
  persist();
  renderProgress();
});
notes.addEventListener('input', () => {
  courseState(activeCourse).notes[activeCourse.lessons[lessonIndex].id] = notes.value;
  persist();
});
unlockForm.addEventListener('submit', async event => {
  event.preventDefault();
  const course = activeCourse;
  const lesson = course.lessons[lessonIndex];
  const button = unlockForm.querySelector('button');
  button.disabled = true;
  accessStatus.textContent = 'Checking code…';
  try {
    const response = await fetch(lessonEndpoint(course, lesson, 'unlock'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: unlockForm.elements.code.value.trim() })
    });
    const grant = await response.json();
    if (!response.ok) throw new Error(grant.error || 'Could not unlock the lesson.');
    grants.set(lesson.id, grant);
    try { sessionStorage.setItem(`jz-lesson-${lesson.id}`, JSON.stringify(grant)); } catch {}
    if (activeCourse?.lessons[lessonIndex]?.id === lesson.id) renderLesson();
  } catch (error) {
    if (activeCourse?.lessons[lessonIndex]?.id === lesson.id) accessStatus.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

window.addEventListener('hashchange', openCourse);

fetch('/api/academy/courses')
  .then(response => {
    if (!response.ok) throw new Error('Unable to load courses.');
    return response.json();
  })
  .then(items => {
    courses = items;
    statusMessage.textContent = courses.length ? '' : 'Courses will appear here when they are published.';
    renderCatalog();
    openCourse();
  })
  .catch(() => {
    statusMessage.textContent = 'Could not load the Academy. Refresh to try again.';
  });
