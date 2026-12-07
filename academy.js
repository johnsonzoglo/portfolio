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
const storageKey = 'jz-academy-learning';

let courses = [];
let activeCourse;
let lessonIndex = 0;
let learning = {};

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
    card.querySelector('.overline').textContent = `${course.topic} · ${course.lessons.length} lessons`;
    card.querySelector('h3').textContent = course.title;
    card.querySelector('.academy-course-description').textContent = course.description;
    card.querySelector('.academy-course-action').textContent = state.lastLesson ? 'Continue course ↗' : 'Start course ↗';
    if (!existing.has(course.id)) catalog.append(card);
  }
}

function renderLesson() {
  const state = courseState(activeCourse);
  const lesson = activeCourse.lessons[lessonIndex];
  const total = activeCourse.lessons.length;
  const completed = activeCourse.lessons.filter(item => state.completed.includes(item.id)).length;
  const isComplete = state.completed.includes(lesson.id);
  workspaceTitle.textContent = activeCourse.title;
  lessonTitle.textContent = lesson.title;
  lessonPosition.textContent = [`Lesson ${lessonIndex + 1} of ${total}`, lesson.duration].filter(Boolean).join(' · ');
  lessonContent.textContent = lesson.content;
  notes.value = state.notes[lesson.id] || '';
  progress.max = total;
  progress.value = completed;
  progressText.textContent = `${completed} of ${total} complete`;
  complete.textContent = isComplete ? '✓ Completed' : 'Mark complete';
  complete.setAttribute('aria-pressed', String(isComplete));
  previous.disabled = lessonIndex === 0;
  next.disabled = lessonIndex === total - 1;
  curriculum.replaceChildren(...activeCourse.lessons.map((item, index) => {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = `#course/${activeCourse.id}/${item.id}`;
    link.textContent = `${index + 1}. ${item.title}${state.completed.includes(item.id) ? ' ✓' : ''}`;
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
    if (location.hash !== '#learningSpace') workspace.hidden = true;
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
  renderLesson();
});
notes.addEventListener('input', () => {
  courseState(activeCourse).notes[activeCourse.lessons[lessonIndex].id] = notes.value;
  persist();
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
