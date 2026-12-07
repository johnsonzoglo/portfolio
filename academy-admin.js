const adminToken = sessionStorage.getItem(adminSession.key);
const editor = document.querySelector('#academyEditor');
const courseList = document.querySelector('#adminCourseList');
const form = document.querySelector('#academyCourseForm');
const fields = document.querySelector('#courseLessonFields');
const template = document.querySelector('#lessonFieldsTemplate');
const statusMessage = document.querySelector('#academyAdminStatus');
const saveStatus = document.querySelector('#courseSaveStatus');
const addLessonButton = document.querySelector('#addCourseLesson');
const route = '/api/admin/academy/courses';
let courses = [];
let selectedId = null;

async function request(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' }
  });
  if (response.status === 401) {
    adminSession.signIn({ expired: true });
    throw new Error('Sign in to manage courses.');
  }
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || 'The request failed.');
  return payload;
}

function updateLessonLabels() {
  [...fields.children].forEach((field, index) => { field.querySelector('legend').textContent = `Lesson ${index + 1}`; });
  addLessonButton.disabled = fields.children.length >= 40;
}

function appendLesson(lesson = {}) {
  const field = template.content.firstElementChild.cloneNode(true);
  field.dataset.id = lesson.id || '';
  field.querySelector('[name=lessonTitle]').value = lesson.title || '';
  field.querySelector('[name=lessonDuration]').value = lesson.duration || '';
  field.querySelector('[name=lessonContent]').value = lesson.content || '';
  fields.append(field);
  updateLessonLabels();
  return field;
}

function renderList() {
  courseList.replaceChildren(...courses.map(course => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'academy-control';
    button.dataset.course = course.id;
    button.textContent = `${course.title} · ${course.published ? 'Published' : 'Draft'}`;
    button.setAttribute('aria-pressed', String(course.id === selectedId));
    li.append(button);
    return li;
  }));
}

function selectCourse(course) {
  selectedId = course?.id || null;
  form.reset();
  document.querySelector('#formTitle').textContent = course ? `Edit ${course.title}` : 'New course';
  for (const key of ['title', 'topic', 'description']) form.elements[key].value = course?.[key] || '';
  form.elements.published.checked = course?.published || false;
  fields.replaceChildren();
  for (const lesson of course?.lessons || []) appendLesson(lesson);
  updateLessonLabels();
  saveStatus.textContent = '';
  renderList();
}

courseList.addEventListener('click', event => {
  const button = event.target.closest('button[data-course]');
  if (button) selectCourse(courses.find(course => course.id === button.dataset.course));
});
document.querySelector('#newCourse').addEventListener('click', () => {
  selectCourse();
  form.elements.title.focus();
});
addLessonButton.addEventListener('click', () => appendLesson().querySelector('input').focus());
fields.addEventListener('click', event => {
  if (!event.target.closest('[data-remove-lesson]')) return;
  event.target.closest('fieldset').remove();
  updateLessonLabels();
  addLessonButton.focus();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  saveStatus.textContent = 'Saving…';
  const values = new FormData(form);
  const course = {
    title: values.get('title'),
    topic: values.get('topic'),
    description: values.get('description'),
    published: values.has('published'),
    lessons: [...fields.children].map(field => ({
      id: field.dataset.id,
      title: field.querySelector('[name=lessonTitle]').value,
      duration: field.querySelector('[name=lessonDuration]').value,
      content: field.querySelector('[name=lessonContent]').value
    }))
  };
  try {
    const saved = await request(selectedId ? `${route}/${selectedId}` : route, {
      method: selectedId ? 'PUT' : 'POST',
      body: JSON.stringify(course)
    });
    courses = selectedId ? courses.map(item => item.id === saved.id ? saved : item) : [...courses, saved];
    selectCourse(saved);
    saveStatus.textContent = saved.published ? 'Course published.' : 'Draft saved.';
  } catch (error) {
    saveStatus.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

if (!adminToken) {
  adminSession.signIn();
} else {
  request(route).then(items => {
    courses = items;
    selectCourse(courses[0]);
    editor.hidden = false;
    statusMessage.textContent = '';
  }).catch(error => { statusMessage.textContent = error.message; });
}
