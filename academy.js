import { clearProject, renderProject } from './academy-projects.js';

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
const workspaceTopic = document.querySelector('#workspaceTopic');
const curriculum = document.querySelector('#courseLessons');
const courseCount = document.querySelector('#academyCourseCount');
const projectPanel = document.querySelector('#academyProject');
const projectLink = document.querySelector('#academyProjectLink');
const lessonTitle = document.querySelector('#currentLesson');
const lessonPosition = document.querySelector('#lessonPosition');
const lessonAccess = document.querySelector('#lessonAccess');
const lessonDuration = document.querySelector('#lessonDuration');
const lessonContent = document.querySelector('#lessonContent');
const lessonOverview = document.querySelector('#lessonOverview');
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
const purchaseStatus = document.querySelector('#academyPurchaseStatus');
const cardCheckout = document.querySelector('#academyCardCheckout');
const recheckPayment = document.querySelector('#academyRecheckPayment');
const unlockForm = document.querySelector('#academyUnlockForm');
const accessStatus = document.querySelector('#academyAccessStatus');
const notesPanel = document.querySelector('#academyNotes');
const lessonResources = document.querySelector('.academy-lesson-resources');
const accountButton = document.querySelector('#academyAccountButton');
const accountDialog = document.querySelector('#academyAccountDialog');
const accountForm = document.querySelector('#academyAccountForm');
const accountMessage = document.querySelector('#academyAccountMessage');
const loginTab = document.querySelector('#academyLoginTab');
const registerTab = document.querySelector('#academyRegisterTab');
const accountSubmit = document.querySelector('#academyAccountSubmit');
const accountNameField = document.querySelector('#academyAccountNameField');
const syncStatus = document.querySelector('#academySyncStatus');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

let courses = [];
let catalogLoaded = false;
let activeCourse;
let lessonIndex = 0;
let learner = null;
let learning = {};
let legacyLearning = {};
let registrationMode = false;
let pendingProgress = new Map();
let progressTimer;
let saveQueue = Promise.resolve();
let profileVersion = 0;
const accessChecks = new Map();
const returningTo = new URLSearchParams(location.search).get('payment') === 'return' ? location.hash.split('?')[0] : '';

try {
  legacyLearning = JSON.parse(localStorage.getItem('jz-academy-learning') || '{}') || {};
} catch {
  // Ignore stale browser data.
}

function courseState(course) {
  if (!learning[course.id] || typeof learning[course.id] !== 'object' || Array.isArray(learning[course.id])) {
    learning[course.id] = { completed: [], notes: {} };
  }
  const state = learning[course.id];
  if (!Array.isArray(state.completed)) state.completed = [];
  if (!state.notes || typeof state.notes !== 'object') state.notes = {};
  return state;
}

function progressKey(id) { return 'jz-academy-unsaved:' + id; }

function cachePending(id, pending) {
  try {
    if (pending.size) localStorage.setItem(progressKey(id), JSON.stringify(Object.fromEntries(pending)));
    else localStorage.removeItem(progressKey(id));
  } catch {
    // Progress can still be sent to the account.
  }
}

function queueProgress(course, state) {
  if (!learner || !course.accessible) return;
  pendingProgress.set(course.id, structuredClone(state));
  cachePending(learner.id, pendingProgress);
  syncStatus.textContent = 'Saving progress…';
  clearTimeout(progressTimer);
  progressTimer = setTimeout(() => flushProgress(), 350);
}

function persist() {
  if (activeCourse) queueProgress(activeCourse, courseState(activeCourse));
}

function flushProgress(keepalive = false) {
  clearTimeout(progressTimer);
  if (!learner || !pendingProgress.size) return saveQueue;
  const owner = learner.id;
  const pending = pendingProgress;
  const snapshots = [...pending];
  saveQueue = saveQueue.then(async () => {
    for (const [courseId, state] of snapshots) {
      if (learner?.id !== owner || pendingProgress !== pending || pending.get(courseId) !== state) continue;
      try {
        const value = JSON.stringify(state);
        const response = await fetch(`/api/academy/courses/${encodeURIComponent(courseId)}/progress`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: value,
          keepalive: keepalive && value.length < 60000
        });
        if (!response.ok) throw new Error('Progress could not be saved.');
        if (pendingProgress !== pending) continue;
        if (pending.get(courseId) === state) pending.delete(courseId);
        cachePending(owner, pending);
        if (learner?.id === owner && !pending.size) syncStatus.textContent = 'Notes and progress are saved to your account.';
      } catch {
        if (learner?.id === owner) syncStatus.textContent = 'Progress is saved on this device and will sync when you reconnect.';
      }
    }
  });
  return saveQueue;
}

function renderCatalog() {
  if (!catalogLoaded) return;
  const myLearning = Boolean(learner) && location.hash === '#my-learning';
  const query = search.value.trim().toLowerCase();
  const started = courses.filter(course => course.accessible && (courseState(course).lastLesson || course.access === 'paid'));
  const available = myLearning ? started : courses;
  const matches = available.filter(course => {
    const text = [course.title, course.topic, course.description].join(' ').toLowerCase();
    return text.includes(query) && (!topic.value || course.topic === topic.value)
      && (!accessFilter.value || course.access === accessFilter.value);
  });
  const cards = matches.map(course => {
    const card = cardTemplate.content.firstElementChild.cloneNode(true);
    const state = courseState(course);
    const completed = course.lessons.filter(lesson => state.completed.includes(lesson.id)).length;
    card.href = `#course/${course.id}`;
    card.querySelector('.academy-course-cover').dataset.cover = course.id;
    const tags = card.querySelector('.academy-course-tags');
    const badge = document.createElement('span');
    badge.dataset.access = course.access;
    badge.textContent = course.access === 'paid' ? `${currency.format(course.price)} · Full course` : 'Free course';
    tags.append(badge);
    if (course.access === 'paid' && course.accessible) {
      const owned = document.createElement('span');
      owned.textContent = 'Unlocked';
      tags.append(owned);
    }
    card.querySelector('.academy-course-topic').textContent = course.topic;
    card.querySelector('h2').textContent = course.title;
    card.querySelector('.academy-course-description').textContent = course.description;
    card.querySelector('.academy-course-progress').textContent = state.lastLesson
      ? `${completed} of ${course.lessons.length} complete`
      : `${course.lessons.length} ${course.lessons.length === 1 ? 'lesson' : 'lessons'}`;
    const meter = card.querySelector('.academy-course-meter');
    meter.max = Math.max(1, course.lessons.length);
    meter.value = completed;
    card.querySelector('.academy-course-action').textContent = course.access === 'paid' && !course.accessible ? 'Unlock course →'
      : state.lastLesson ? 'Continue →' : 'Start course →';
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
    ? 'Open a course to start saving your learning progress to your account.'
    : filtering ? 'Try another search or clear the filters.' : 'Courses will appear here when they are published.';
  resetFilters.hidden = !filtering;
  browseCourses.hidden = !noStarts;
}

function lessonEndpoint(course, lesson, action) {
  return `/api/academy/courses/${encodeURIComponent(course.id)}/lessons/${encodeURIComponent(lesson.id)}/${action}`;
}

function courseEndpoint(course, action) { return `/api/academy/courses/${encodeURIComponent(course.id)}/${action}`; }

function resetPlayer() {
  const video = player.querySelector('video');
  player.replaceChildren();
  if (video) {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
}

function showVideoFallback(title, description, source, retry) {
  player.dataset.state = 'unavailable';
  const state = document.createElement('div');
  state.className = 'academy-video-state';
  state.innerHTML = '<span class="academy-video-state-icon" aria-hidden="true">▶</span><div role="status"><strong></strong><p></p></div>';
  state.querySelector('strong').textContent = title;
  state.querySelector('p').textContent = description;
  if (retry) {
    const actions = document.createElement('div');
    actions.className = 'academy-video-state-actions';
    const retryButton = document.createElement('button');
    retryButton.type = 'button';
    retryButton.className = 'academy-control academy-primary';
    retryButton.textContent = 'Retry video';
    retryButton.addEventListener('click', retry);
    const open = document.createElement('a');
    open.className = 'academy-control';
    open.href = source;
    open.target = '_blank';
    open.rel = 'noopener';
    open.textContent = 'Open video ↗';
    actions.append(retryButton, open);
    state.append(actions);
  }
  player.replaceChildren(state);
}

function renderLessonVideo(lesson, accessible) {
  if (!accessible) {
    resetPlayer();
    player.hidden = true;
    return;
  }
  if (!lesson.hasVideo) {
    resetPlayer();
    player.hidden = false;
    showVideoFallback('Video coming soon', 'Check back for the lesson video.');
    return;
  }
  const source = lessonEndpoint(activeCourse, lesson, 'video');
  player.hidden = false;

  function loadVideo(retried = false, resumeTime = 0, focusVideo = false) {
    resetPlayer();
    player.dataset.state = 'loading';
    const video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.setAttribute('aria-label', `${lesson.title} video`);
    const loading = document.createElement('div');
    loading.className = 'academy-video-loading';
    loading.setAttribute('role', 'status');
    loading.innerHTML = '<span class="academy-video-spinner" aria-hidden="true"></span><span>Loading lesson video…</span>';
    let metadataLoaded = false;
    video.addEventListener('loadedmetadata', () => {
      if (player.querySelector('video') !== video) return;
      metadataLoaded = true;
      player.dataset.state = 'ready';
      loading.remove();
      if (resumeTime > 0 && resumeTime < video.duration) video.currentTime = resumeTime;
    }, { once: true });
    video.addEventListener('error', () => {
      if (player.querySelector('video') !== video) return;
      const position = video.currentTime || resumeTime;
      if (!retried && !metadataLoaded) {
        loadVideo(true, position);
        return;
      }
      const returnFocus = document.activeElement === video;
      resetPlayer();
      showVideoFallback('Video could not load', 'Try the video again or continue with the available lesson materials.', source, () => loadVideo(true, position, true));
      if (returnFocus) player.querySelector('button')?.focus({ preventScroll: true });
    }, { once: true });
    player.append(video, loading);
    video.src = retried ? `${source}?retry=${Date.now()}` : source;
    if (focusVideo) video.focus({ preventScroll: true });
  }

  loadVideo();
}

function renderLesson() {
  const state = courseState(activeCourse);
  const lesson = activeCourse.lessons[lessonIndex];
  const total = activeCourse.lessons.length;
  const locked = !activeCourse.accessible;
  workspaceTitle.textContent = activeCourse.title;
  workspaceTopic.textContent = activeCourse.topic;
  lessonTitle.textContent = lesson.title;
  const accessLabel = activeCourse.access === 'paid' ? (locked ? 'Paid course' : 'Included') : 'Free course';
  lessonPosition.textContent = `Lesson ${lessonIndex + 1} of ${total}`;
  lessonAccess.textContent = accessLabel;
  lessonAccess.dataset.access = activeCourse.access;
  lessonDuration.textContent = lesson.duration;
  lessonDuration.hidden = !lesson.duration;
  lessonContent.textContent = locked ? '' : (lesson.content || '');
  lessonOverview.hidden = locked || !lessonContent.textContent.trim();
  accessPanel.hidden = !locked;
  cardCheckout.hidden = true;
  recheckPayment.hidden = !locked;
  accessStatus.textContent = '';
  unlockForm.reset();
  accessPrice.textContent = locked ? `${currency.format(activeCourse.price)} unlocks all ${total} ${total === 1 ? 'lesson' : 'lessons'} and the course project on your account.` : '';
  purchase.disabled = false;
  purchaseStatus.textContent = '';
  renderLessonVideo(lesson, !locked);
  notesPanel.hidden = locked;
  notes.value = state.notes[lesson.id] || '';
  complete.disabled = locked;
  previous.disabled = lessonIndex === 0;
  next.disabled = lessonIndex === total - 1;
  projectLink.href = '#course/' + activeCourse.id + '/project';
  projectLink.hidden = locked;
  projectPanel.hidden = locked || lessonIndex !== total - 1;
  lessonResources.hidden = notesPanel.hidden && projectPanel.hidden;
  if (!projectPanel.hidden) renderProject(projectPanel, activeCourse, state, persist);
  else clearProject(projectPanel);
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
  courseCount.textContent = `${total} ${total === 1 ? 'lesson' : 'lessons'}`;
  complete.textContent = isComplete ? '✓ Completed' : 'Mark complete';
  complete.setAttribute('aria-pressed', String(isComplete));
  curriculum.replaceChildren(...activeCourse.lessons.map((item, index) => {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = `#course/${activeCourse.id}/${item.id}`;
    const finished = state.completed.includes(item.id);
    const marker = document.createElement('span');
    marker.className = 'academy-lesson-marker';
    marker.setAttribute('aria-hidden', 'true');
    marker.textContent = finished ? '✓' : index + 1;
    const copy = document.createElement('span');
    copy.className = 'academy-curriculum-copy';
    const name = document.createElement('span');
    name.className = 'academy-curriculum-title';
    name.textContent = item.title;
    const meta = document.createElement('span');
    meta.className = 'academy-curriculum-meta';
    const badge = document.createElement('small');
    badge.textContent = activeCourse.access === 'paid' ? (activeCourse.accessible ? 'Included' : 'Locked') : 'Free';
    badge.dataset.access = activeCourse.access;
    meta.append(badge);
    if (item.duration) {
      const duration = document.createElement('span');
      duration.textContent = item.duration;
      meta.append(duration);
    }
    copy.append(name, meta);
    link.append(marker, copy);
    if (finished) link.dataset.completed = 'true';
    link.setAttribute('aria-label', [`Lesson ${index + 1}`, item.title, finished && 'Completed', badge.textContent, item.duration].filter(Boolean).join(', '));
    if (index === lessonIndex) link.setAttribute('aria-current', 'step');
    li.append(link);
    return li;
  }));
}

function showLibrary(myLearning, focusLibrary = false) {
  resetPlayer();
  player.hidden = true;
  clearProject(projectPanel);
  activeCourse = undefined;
  workspace.hidden = true;
  library.hidden = false;
  libraryTitle.textContent = myLearning ? 'My learning' : 'Explore courses';
  libraryDescription.textContent = myLearning
    ? 'Pick up where you left off on your Academy account.'
    : 'Practical video lessons in web design, photography, and content creation.';
  renderCatalog();
  if (focusLibrary) {
    libraryTitle.focus({ preventScroll: true });
    library.scrollIntoView({ block: 'start' });
  }
}

function openCourse(focusLibrary = false) {
  if (!catalogLoaded) return;
  const olderLessonLinks = { '#first-web-page': 'first-web-page', '#window-light': 'window-portrait', '#short-video': 'short-video' };
  if (olderLessonLinks[location.hash]) history.replaceState(null, '', `#course/${olderLessonLinks[location.hash]}`);
  const [courseHash, accessSearch] = location.hash.split('?');
  const [, courseId, lessonId] = courseHash.split('/');
  const course = location.hash.startsWith('#course/') ? courses.find(item => item.id === courseId) : null;
  const myLearning = location.hash === '#my-learning';
  const currentLink = myLearning && learner ? learningLink : exploreLink;
  const otherLink = currentLink === learningLink ? exploreLink : learningLink;
  currentLink.setAttribute('aria-current', 'page');
  otherLink.removeAttribute('aria-current');
  if (!learner && (course || myLearning)) {
    showLibrary(false);
    openAccount();
    return;
  }
  if (!course?.lessons.length) {
    showLibrary(myLearning, focusLibrary);
    return;
  }

  activeCourse = course;
  const state = courseState(course);
  const showProject = lessonId === 'project' && course.accessible;
  lessonIndex = showProject ? course.lessons.length - 1 : Math.max(0, course.lessons.findIndex(lesson => lesson.id === (lessonId || state.lastLesson)));
  if (course.accessible) {
    state.lastLesson = course.lessons[lessonIndex].id;
    persist();
  }
  library.hidden = true;
  workspace.hidden = false;
  renderLesson();
  const code = new URLSearchParams(accessSearch).get('access');
  const returning = returningTo === courseHash && new URLSearchParams(location.search).has('payment');
  if (code) history.replaceState(null, '', courseHash);
  if (!course.accessible) void loadCourseAccess(course, code ? 'unlock' : returning ? 'payment-return' : 'access', code && { code });
  else if (returning) history.replaceState(null, '', location.pathname + location.hash);
  if (showProject) {
    projectPanel.querySelector('h4').focus({ preventScroll: true });
    projectPanel.scrollIntoView({ block: 'start' });
  } else {
    (lessonId ? lessonTitle : workspaceTitle).focus({ preventScroll: true });
    workspace.scrollIntoView({ block: 'start' });
  }
}

function goToLesson(index) {
  if (!activeCourse?.lessons[index]) return;
  location.hash = `#course/${activeCourse.id}/${activeCourse.lessons[index].id}`;
}

previous.addEventListener('click', () => goToLesson(lessonIndex - 1));
next.addEventListener('click', () => goToLesson(lessonIndex + 1));
complete.addEventListener('click', () => {
  if (!activeCourse?.accessible) return;
  const state = courseState(activeCourse);
  const id = activeCourse.lessons[lessonIndex].id;
  state.completed = state.completed.includes(id) ? state.completed.filter(item => item !== id) : [...state.completed, id];
  persist();
  renderProgress();
});
notes.addEventListener('input', () => {
  if (!activeCourse?.accessible) return;
  courseState(activeCourse).notes[activeCourse.lessons[lessonIndex].id] = notes.value;
  persist();
});

async function apiRequest(url, method = 'GET', input = {}) {
  const response = await fetch(url, method === 'GET' ? {} : {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input)
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || 'The Academy request could not be completed.');
    error.status = response.status;
    throw error;
  }
  return result;
}

function currentCourse(course, learnerId) {
  return Boolean(learner) && learner.id === learnerId && !workspace.hidden && activeCourse?.id === course.id;
}

function applyCourseAccess(result) {
  if (!result.granted || !result.course) return;
  courses = courses.map(course => course.id === result.course.id ? result.course : course);
  if (activeCourse?.id !== result.course.id) return;
  activeCourse = result.course;
  const state = courseState(activeCourse);
  state.lastLesson = activeCourse.lessons[lessonIndex].id;
  persist();
  renderLesson();
}

function setPurchasePending(pending) {
  purchase.disabled = pending;
  purchase.textContent = pending ? 'Payment request sent' : 'Request payment details';
  purchaseStatus.textContent = pending ? 'Your request is awaiting payment confirmation. You can check access here after confirmation.' : '';
}

async function loadCourseAccess(course, action = 'access', input) {
  const learnerId = learner?.id;
  const check = Symbol(course.id);
  accessChecks.set(course.id, check);
  recheckPayment.disabled = true;
  if (action === 'payment-return') accessStatus.textContent = 'Checking your payment…';
  try {
    const result = await apiRequest(courseEndpoint(course, action), action === 'access' ? 'GET' : 'POST', input || {});
    if (accessChecks.get(course.id) !== check || !currentCourse(course, learnerId)) return;
    if (result.granted) {
      if (action === 'payment-return') history.replaceState(null, '', location.pathname + location.hash);
      applyCourseAccess(result);
      return;
    }
    cardCheckout.hidden = !result.checkout;
    setPurchasePending(Boolean(result.pending));
    accessStatus.textContent = action === 'payment-return' ? 'Your payment has not been confirmed yet. Check access again shortly.' : '';
  } catch (error) {
    if (!currentCourse(course, learnerId)) return;
    if (error.status === 401) return sessionExpired();
    accessStatus.textContent = error.message;
  } finally {
    if (currentCourse(course, learnerId)) recheckPayment.disabled = false;
  }
}

purchase.addEventListener('click', async () => {
  const course = activeCourse;
  const learnerId = learner?.id;
  if (!course || !learnerId) return;
  purchase.disabled = true;
  purchaseStatus.textContent = 'Sending request…';
  try {
    const result = await apiRequest(courseEndpoint(course, 'purchase-request'), 'POST');
    if (!currentCourse(course, learnerId)) return;
    if (result.granted) applyCourseAccess(result);
    else setPurchasePending(true);
  } catch (error) {
    if (!currentCourse(course, learnerId)) return;
    if (error.status === 401) return sessionExpired();
    purchaseStatus.textContent = error.message;
    purchase.disabled = false;
  }
});

unlockForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!activeCourse) return;
  const button = unlockForm.querySelector('button');
  button.disabled = true;
  accessStatus.textContent = 'Checking code…';
  await loadCourseAccess(activeCourse, 'unlock', { code: unlockForm.elements.code.value.trim() });
  button.disabled = false;
});

recheckPayment.addEventListener('click', () => {
  if (!activeCourse) return;
  void loadCourseAccess(activeCourse, new URLSearchParams(location.search).has('payment') ? 'payment-return' : 'access');
});

cardCheckout.addEventListener('click', async () => {
  const course = activeCourse;
  const learnerId = learner?.id;
  if (!course || !learnerId) return;
  cardCheckout.disabled = true;
  accessStatus.textContent = 'Opening secure checkout…';
  try {
    const result = await apiRequest(courseEndpoint(course, 'checkout'), 'POST');
    if (!currentCourse(course, learnerId)) return;
    if (result.granted) applyCourseAccess(result);
    else if (result.alreadyPaid) await loadCourseAccess(course);
    else location.assign(result.url);
  } catch (error) {
    if (!currentCourse(course, learnerId)) return;
    if (error.status === 401) return sessionExpired();
    accessStatus.textContent = error.message;
  } finally {
    cardCheckout.disabled = false;
  }
});

function setAccountMode(register) {
  registrationMode = register;
  accountNameField.hidden = !register;
  accountForm.elements.name.required = register;
  accountForm.elements.password.autocomplete = register ? 'new-password' : 'current-password';
  accountSubmit.textContent = register ? 'Create account' : 'Sign in';
  loginTab.setAttribute('aria-pressed', String(!register));
  registerTab.setAttribute('aria-pressed', String(register));
  accountMessage.textContent = '';
}

function openAccount() {
  if (accountDialog.open) return;
  if (!learner) {
    accountForm.reset();
    setAccountMode(false);
  }
  accountDialog.showModal();
  if (!learner) accountForm.elements.email.focus();
}

function applyProfile(profile) {
  profileVersion++;
  clearTimeout(progressTimer);
  catalogLoaded = false;
  resetPlayer();
  player.hidden = true;
  clearProject(projectPanel);
  lessonContent.textContent = '';
  notes.value = '';
  workspace.hidden = true;
  library.hidden = false;
  activeCourse = undefined;
  learner = profile.learner;
  learning = profile.learning || {};
  courses = [];
  pendingProgress = new Map();
  if (learner) {
    try {
      const unsaved = JSON.parse(localStorage.getItem(progressKey(learner.id)) || '{}');
      for (const [courseId, state] of Object.entries(unsaved || {})) {
        pendingProgress.set(courseId, state);
        learning[courseId] = state;
      }
    } catch { /* The account progress remains available. */ }
  }
  accountButton.textContent = learner ? 'My account' : 'Sign in';
  document.querySelector('#academyGuestAccount').hidden = Boolean(learner);
  document.querySelector('#academySignedInAccount').hidden = !learner;
  document.querySelector('#academyAccountTitle').textContent = learner ? 'Your Academy account' : 'Welcome to JZ Academy';
  document.querySelector('#academyAccountSubtitle').textContent = learner ? 'Your courses and progress are linked to this account.' : 'Sign in or create an account to start learning.';
  document.querySelector('#academyLearnerName').textContent = learner?.name || '';
  document.querySelector('#academyLearnerEmail').textContent = learner?.email || '';
  document.querySelector('#academyImportField').hidden = !Object.keys(legacyLearning).length;
  catalog.replaceChildren();
  statusMessage.textContent = 'Loading courses…';
}

async function refreshCatalog(importProgress = false) {
  const version = profileVersion;
  const items = await apiRequest('/api/academy/courses');
  if (version !== profileVersion) return;
  courses = items;
  catalogLoaded = true;
  const previousTopic = topic.value;
  topic.replaceChildren(new Option('All topics', ''), ...[...new Set(courses.map(course => course.topic).filter(Boolean))].sort().map(value => new Option(value, value)));
  if ([...topic.options].some(option => option.value === previousTopic)) topic.value = previousTopic;
  if (importProgress && learner) {
    for (const course of courses) {
      const previous = legacyLearning[course.id];
      if (course.accessible && previous && typeof previous === 'object' && !learning[course.id]?.lastLesson) {
        learning[course.id] = previous;
        queueProgress(course, courseState(course));
      }
    }
  }
  void flushProgress();
  openCourse();
}

async function sessionExpired() {
  applyProfile({ learner: null, learning: {} });
  await refreshCatalog().catch(() => { statusMessage.textContent = 'Could not load the Academy. Refresh to try again.'; });
  openAccount();
  accountMessage.textContent = 'Your session expired. Please sign in again.';
}

async function loadAccount() {
  const version = profileVersion;
  try {
    const profile = await apiRequest('/api/academy/account');
    if (version !== profileVersion) return;
    applyProfile(profile);
    await refreshCatalog();
  } catch {
    statusMessage.textContent = 'Could not load the Academy. Refresh to try again.';
  }
}

accountButton.addEventListener('click', openAccount);
document.querySelector('#academyAccountClose').addEventListener('click', () => accountDialog.close());
accountDialog.addEventListener('close', () => {
  if (!learner && (location.hash.startsWith('#course/') || location.hash === '#my-learning')) location.hash = '#lessons';
});
loginTab.addEventListener('click', () => setAccountMode(false));
registerTab.addEventListener('click', () => setAccountMode(true));
accountForm.addEventListener('submit', async event => {
  event.preventDefault();
  accountSubmit.disabled = true;
  accountMessage.textContent = registrationMode ? 'Creating your account…' : 'Signing in…';
  const values = Object.fromEntries(new FormData(accountForm));
  delete values.importProgress;
  try {
    const profile = await apiRequest('/api/academy/' + (registrationMode ? 'register' : 'login'), 'POST', values);
    const importProgress = accountForm.elements.importProgress.checked;
    applyProfile(profile);
    accountForm.reset();
    accountDialog.close();
    await refreshCatalog(importProgress);
  } catch (error) {
    if (learner) statusMessage.textContent = 'Signed in, but the courses could not load. Refresh to try again.';
    else accountMessage.textContent = error.message;
  } finally {
    accountSubmit.disabled = false;
  }
});
const signOut = document.querySelector('#academySignOut');
signOut.addEventListener('click', async () => {
  signOut.disabled = true;
  const status = document.querySelector('#academySignOutStatus');
  status.textContent = 'Signing out…';
  try {
    await flushProgress();
    await apiRequest('/api/academy/logout', 'POST');
    applyProfile({ learner: null, learning: {} });
    accountDialog.close();
    location.hash = '#lessons';
    await refreshCatalog();
    status.textContent = '';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    signOut.disabled = false;
  }
});

window.addEventListener('hashchange', () => openCourse(true));
window.addEventListener('online', () => { void flushProgress(); });
window.addEventListener('pagehide', () => { void flushProgress(true); });
window.addEventListener('pageshow', event => { if (event.persisted) void loadAccount(); });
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

void loadAccount();
