import { renderProject } from './academy-projects.js';

const catalog = document.querySelector('#academyCourses');
const library = document.querySelector('#lessons');
const libraryTitle = document.querySelector('#lesson-title');
const libraryDescription = document.querySelector('#libraryDescription');
const libraryEmpty = document.querySelector('#academyEmpty');
const search = document.querySelector('#academySearch');
const topic = document.querySelector('#academyTopic');
const accessFilter = document.querySelector('#academyFilter');
const exploreLink = document.querySelector('#academyExploreLink');
const learningLink = document.querySelector('#academyLearningLink');
const resetFilters = document.querySelector('#academyReset');
const browseCourses = document.querySelector('#academyBrowse');
const statusMessage = document.querySelector('#academyStatus');
const cardTemplate = document.querySelector('#academyCard');
const workspace = document.querySelector('#learningSpace');
const workspaceTitle = document.querySelector('#workspace-title');
const curriculum = document.querySelector('#courseLessons');
const projectPanel = document.querySelector('#academyProject');
const projectLink = document.querySelector('#academyProjectLink');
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
const purchaseForm = document.querySelector('#academyPurchaseForm');
const purchaseStatus = document.querySelector('#academyPurchaseStatus');
const cardCheckout = document.querySelector('#academyCardCheckout');
const recheckPayment = document.querySelector('#academyRecheckPayment');
const unlockForm = document.querySelector('#academyUnlockForm');
const accessStatus = document.querySelector('#academyAccessStatus');
const notesPanel = document.querySelector('#academyNotes');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const storageKey = 'jz-academy-learning';

let courses = [];
let catalogLoaded = false;
let activeCourse;
let lessonIndex = 0;
let learning = {};
const grants = new Map();
const accessChecks = new Map();
const returningTo = new URLSearchParams(location.search).get('payment') === 'return' ? location.hash.split('?')[0] : '';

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
  if (!catalogLoaded) return;
  const myLearning = location.hash === '#my-learning';
  const query = search.value.trim().toLowerCase();
  const started = courses.filter(course => courseState(course).lastLesson);
  const available = myLearning ? started : courses;
  const matches = available.filter(course => {
    const text = [course.title, course.topic, course.description].join(' ').toLowerCase();
    return text.includes(query) && (!topic.value || course.topic === topic.value)
      && (!accessFilter.value || course.lessons.some(lesson => lesson.access === accessFilter.value));
  });
  const cards = matches.map(course => {
    const card = cardTemplate.content.firstElementChild.cloneNode(true);
    const state = courseState(course);
    const completed = course.lessons.filter(lesson => state.completed.includes(lesson.id)).length;
    card.href = `#course/${course.id}`;
    card.querySelector('.academy-course-cover').dataset.cover = course.id;
    const paid = course.lessons.filter(lesson => lesson.access === 'paid').length;
    const free = course.lessons.length - paid;
    const tags = card.querySelector('.academy-course-tags');
    for (const [access, count] of [['free', free], ['paid', paid]]) {
      if (!count) continue;
      const badge = document.createElement('span');
      badge.dataset.access = access;
      badge.textContent = `${count} ${access}`;
      tags.append(badge);
    }
    card.querySelector('.academy-course-topic').textContent = course.topic;
    card.querySelector('h2').textContent = course.title;
    card.querySelector('.academy-course-description').textContent = course.description;
    card.querySelector('.academy-course-progress').textContent = state.lastLesson
      ? `${completed} of ${course.lessons.length} complete`
      : `${course.lessons.length} ${course.lessons.length === 1 ? 'lesson' : 'lessons'}`;
    card.querySelector('.academy-course-action').textContent = state.lastLesson ? 'Continue →' : 'View course →';
    return card;
  });
  catalog.replaceChildren(...cards);
  statusMessage.textContent = `${matches.length} ${matches.length === 1 ? 'course' : 'courses'}`;
  libraryEmpty.hidden = matches.length > 0;
  if (matches.length) return;
  const filtering = Boolean(query || topic.value || accessFilter.value);
  const noStarts = myLearning && !started.length;
  document.querySelector('#academyEmptyTitle').textContent = noStarts ? 'Your courses will appear here' : 'No courses found';
  document.querySelector('#academyEmptyText').textContent = noStarts
    ? 'Open a course to start tracking your progress on this device.'
    : filtering ? 'Try another search or clear the filters.' : 'Courses will appear here when they are published.';
  resetFilters.hidden = !filtering;
  browseCourses.hidden = !noStarts;
}

function lessonEndpoint(course, lesson, action) {
  return `/api/academy/courses/${encodeURIComponent(course.id)}/lessons/${encodeURIComponent(lesson.id)}/${action}`;
}

function lessonGrant(lesson) {
  return grants.get(activeCourse.id + '/' + lesson.id);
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
  video.src = lessonEndpoint(activeCourse, lesson, 'video');
  video.addEventListener('error', () => {
    if (player.firstElementChild !== video) return;
    player.textContent = 'This lesson video could not load. Refresh to try again.';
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
  cardCheckout.hidden = true;
  recheckPayment.hidden = true;
  accessStatus.textContent = '';
  unlockForm.reset();
  accessPrice.textContent = locked ? `${currency.format(lesson.price)} for this lesson. Request payment details or enter the code you already have.` : '';
  purchaseForm.hidden = true;
  purchaseForm.reset();
  purchaseStatus.textContent = '';
  purchase.setAttribute('aria-expanded', 'false');
  renderLessonVideo(lesson, grant);
  notesPanel.hidden = locked;
  notes.value = state.notes[lesson.id] || '';
  complete.disabled = locked;
  previous.disabled = lessonIndex === 0;
  next.disabled = lessonIndex === total - 1;
  projectLink.href = '#course/' + activeCourse.id + '/project';
  projectPanel.hidden = lessonIndex !== total - 1;
  if (!projectPanel.hidden) renderProject(projectPanel, activeCourse, state, persist);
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

function openCourse(focusLibrary = false) {
  const olderLessonLinks = {
    '#first-web-page': 'first-web-page',
    '#window-light': 'window-portrait',
    '#short-video': 'short-video'
  };
  if (olderLessonLinks[location.hash]) history.replaceState(null, '', `#course/${olderLessonLinks[location.hash]}`);
  const [courseHash, accessSearch] = location.hash.split('?');
  const [, courseId, lessonId] = courseHash.split('/');
  const course = location.hash.startsWith('#course/') ? courses.find(item => item.id === courseId) : null;
  const myLearning = location.hash === '#my-learning';
  const currentLink = myLearning ? learningLink : exploreLink;
  const otherLink = myLearning ? exploreLink : learningLink;
  currentLink.setAttribute('aria-current', 'page');
  otherLink.removeAttribute('aria-current');
  if (!course?.lessons.length) {
    player.querySelector('video')?.pause();
    workspace.hidden = true;
    library.hidden = false;
    libraryTitle.textContent = myLearning ? 'My learning' : 'Explore courses';
    libraryDescription.textContent = myLearning
      ? 'Pick up where you left off on this device.'
      : 'Practical video lessons in web design, photography, and content creation.';
    renderCatalog();
    if (focusLibrary) {
      libraryTitle.focus({ preventScroll: true });
      library.scrollIntoView({ block: 'start' });
    }
    return;
  }
  activeCourse = course;
  const state = courseState(course);
  const showProject = lessonId === 'project';
  lessonIndex = showProject ? course.lessons.length - 1 : Math.max(0, course.lessons.findIndex(lesson => lesson.id === (lessonId || state.lastLesson)));
  state.lastLesson = course.lessons[lessonIndex].id;
  persist();
  library.hidden = true;
  workspace.hidden = false;
  renderLesson();
  const lesson = course.lessons[lessonIndex];
  if (lesson.access === 'paid') {
    const code = new URLSearchParams(accessSearch).get('access');
    if (code) history.replaceState(null, '', courseHash);
    const returning = returningTo === courseHash && new URLSearchParams(location.search).has('payment');
    void loadPaidAccess(course, lesson, code ? 'unlock' : returning ? 'payment-return' : 'access', code && { code });
  }
  if (showProject) {
    projectPanel.querySelector('h4').focus({ preventScroll: true });
    projectPanel.scrollIntoView({ block: 'start' });
  } else {
    (lessonId ? lessonTitle : workspaceTitle).focus({ preventScroll: true });
    workspace.scrollIntoView({ block: 'start' });
  }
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

purchase.addEventListener('click', () => {
  purchaseForm.hidden = !purchaseForm.hidden;
  purchase.setAttribute('aria-expanded', String(!purchaseForm.hidden));
  if (!purchaseForm.hidden) purchaseForm.elements.name.focus();
});

purchaseForm.addEventListener('submit', async event => {
  event.preventDefault();
  const course = activeCourse;
  const lesson = course.lessons[lessonIndex];
  const isCurrent = () => activeCourse?.id === course.id && activeCourse.lessons[lessonIndex]?.id === lesson.id;
  const button = purchaseForm.querySelector('[type=submit]');
  button.disabled = true;
  purchaseStatus.textContent = 'Sending request…';
  try {
    const response = await fetch(lessonEndpoint(course, lesson, 'purchase-request'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(purchaseForm)))
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not submit your request.');
    if (isCurrent()) {
      purchaseForm.reset();
      purchaseForm.hidden = true;
      purchase.setAttribute('aria-expanded', 'false');
      purchase.focus();
      purchaseStatus.textContent = 'Request received. The Academy team can follow up using your email.';
    }
  } catch (error) {
    if (isCurrent()) purchaseStatus.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
unlockForm.addEventListener('submit', async event => {
  event.preventDefault();
  const course = activeCourse;
  const lesson = course.lessons[lessonIndex];
  const button = unlockForm.querySelector('button');
  button.disabled = true;
  accessStatus.textContent = 'Checking code…';
  await loadPaidAccess(course, lesson, 'unlock', { code: unlockForm.elements.code.value.trim() });
  button.disabled = false;
});

function isCurrentLesson(course, lesson) {
  return !workspace.hidden && activeCourse?.id === course.id && activeCourse.lessons[lessonIndex]?.id === lesson.id;
}

async function lessonRequest(course, lesson, action, input) {
  const options = action === 'access' ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input || {})
  };
  const response = await fetch(lessonEndpoint(course, lesson, action), options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not check lesson access.');
  return result;
}

async function loadPaidAccess(course, lesson, action, input) {
  const checkingPayment = action === 'payment-return';
  const key = course.id + '/' + lesson.id;
  const check = Symbol(key);
  accessChecks.set(key, check);
  if (checkingPayment) {
    recheckPayment.hidden = true;
    accessStatus.textContent = 'Checking your payment…';
  }
  try {
    const result = await lessonRequest(course, lesson, action, input);
    if (accessChecks.get(key) !== check) return;
    if (result.granted) {
      const alreadyUnlocked = grants.has(key);
      grants.set(key, result);
      if (isCurrentLesson(course, lesson)) {
        if (checkingPayment) history.replaceState(null, '', location.pathname + location.hash);
        if (!alreadyUnlocked) renderLesson();
      }
      return;
    }
    if (!isCurrentLesson(course, lesson)) return;
    grants.delete(key);
    if (checkingPayment) {
      accessStatus.textContent = 'Payment is still unconfirmed. Check again, or open the access link from your receipt.';
      recheckPayment.hidden = false;
      return;
    }
    if (accessPanel.hidden) renderLesson();
    cardCheckout.hidden = !result.checkout;
  } catch (error) {
    if (accessChecks.get(key) !== check || !isCurrentLesson(course, lesson)) return;
    recheckPayment.hidden = !checkingPayment;
    accessStatus.textContent = error.message;
  }
}

recheckPayment.addEventListener('click', () => {
  void loadPaidAccess(activeCourse, activeCourse.lessons[lessonIndex], 'payment-return');
});

cardCheckout.addEventListener('submit', async event => {
  event.preventDefault();
  const course = activeCourse;
  const lesson = course.lessons[lessonIndex];
  const button = cardCheckout.querySelector('button');
  button.disabled = true;
  accessStatus.textContent = 'Opening secure checkout…';
  try {
    const result = await lessonRequest(course, lesson, 'checkout', { email: cardCheckout.elements.email.value.trim() });
    if (!isCurrentLesson(course, lesson)) return;
    if (result.alreadyPaid) await loadPaidAccess(course, lesson, 'access');
    else location.assign(result.url);
  } catch (error) {
    if (isCurrentLesson(course, lesson)) accessStatus.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

window.addEventListener('hashchange', () => openCourse(true));
search.addEventListener('input', renderCatalog);
topic.addEventListener('change', renderCatalog);
accessFilter.addEventListener('change', renderCatalog);
resetFilters.addEventListener('click', () => {
  search.value = '';
  topic.value = '';
  accessFilter.value = '';
  renderCatalog();
  search.focus();
});

fetch('/api/academy/courses')
  .then(response => {
    if (!response.ok) throw new Error('Unable to load courses.');
    return response.json();
  })
  .then(items => {
    courses = items;
    catalogLoaded = true;
    for (const value of [...new Set(courses.map(course => course.topic).filter(Boolean))].sort()) {
      topic.add(new Option(value, value));
    }
    openCourse();
  })
  .catch(() => {
    statusMessage.textContent = 'Could not load the Academy. Refresh to try again.';
  });
