export default async function mountAcademyAdmin(root, request) {
  const editor = root.querySelector('#academyEditor');
  const courseList = root.querySelector('#adminCourseList');
  const form = root.querySelector('#academyCourseForm');
  const fields = root.querySelector('#courseLessonFields');
  const template = root.querySelector('#lessonFieldsTemplate');
  const statusMessage = root.querySelector('#academyAdminStatus');
  const saveStatus = root.querySelector('#courseSaveStatus');
  const addLessonButton = root.querySelector('#addCourseLesson');
  const route = '/api/admin/academy/courses';
  const requestRoute = '/api/admin/academy/purchase-requests';
  const requestList = root.querySelector('#academyRequestList');
  const requestStatus = root.querySelector('#academyRequestsStatus');
  const refreshRequests = root.querySelector('#refreshAcademyRequests');
  const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  let courses = [];
  let selectedId = null;

  function renderRequests(requests) {
    const pending = requests.filter(item => item.status === 'pending').length;
    requestStatus.textContent = requests.length ? `${pending} pending` : 'No purchase requests yet.';
    const sorted = [...requests].sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'));
    requestList.replaceChildren(...sorted.map(item => {
      const row = document.createElement('li');
      const details = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = item.lessonTitle;
      const context = document.createElement('small');
      context.textContent = `${item.courseTitle} · ${currency.format(item.price)} · ${item.id.slice(0, 8).toUpperCase()}`;
      const buyer = document.createElement('small');
      buyer.textContent = item.source === 'stripe' ? item.email : `${item.name} · ${item.email}`;
      const date = document.createElement('time');
      date.dateTime = item.createdAt;
      date.textContent = new Date(item.createdAt).toLocaleDateString();
      details.append(title, context, buyer, date);

      const actions = document.createElement('div');
      actions.className = 'academy-request-actions';
      const reply = document.createElement('a');
      reply.className = 'academy-control';
      reply.textContent = 'Reply by email';
      reply.href = `mailto:${encodeURIComponent(item.email).replace('%40', '@')}?subject=${encodeURIComponent(`JZ Academy — ${item.lessonTitle}`)}`;
      actions.append(reply);
      const course = courses.find(entry => entry.id === item.courseId);
      if (course?.lessons.some(lesson => lesson.id === item.lessonId)) {
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'academy-control';
        edit.textContent = 'Open lesson';
        edit.addEventListener('click', () => {
          if (selectedId !== course.id) selectCourse(course);
          const lesson = [...fields.children].find(field => field.dataset.id === item.lessonId);
          lesson?.scrollIntoView({ block: 'center' });
          lesson?.querySelector('input')?.focus({ preventScroll: true });
        });
        actions.append(edit);
      }
      if (item.source !== 'stripe' && course?.published && course.lessons.some(lesson => lesson.id === item.lessonId && lesson.access === 'paid')) {
        const confirmPayment = document.createElement('button');
        confirmPayment.type = 'button';
        confirmPayment.className = 'academy-control';
        confirmPayment.textContent = item.status === 'paid' ? 'Show access link' : 'Confirm payment';
        confirmPayment.addEventListener('click', async () => {
          if (item.status !== 'paid' && !confirm('Confirm that you received payment from ' + item.email + '?')) return;
          confirmPayment.disabled = true;
          try {
            const { path, emailQueued } = await request(requestRoute + '/' + item.id + '/confirm-payment', { method: 'POST' });
            await loadRequests();
            const access = document.createElement('input');
            access.type = 'text';
            access.readOnly = true;
            access.value = new URL(path, location.origin).href;
            access.setAttribute('aria-label', 'Private lesson access link');
            const notice = document.createElement('span');
            notice.textContent = emailQueued ? 'Payment confirmed. Access email is queued.' : 'Payment confirmed. Copy and share this private access link with the learner.';
            requestStatus.replaceChildren(notice, access);
            access.focus();
            access.select();
          } catch (error) {
            requestStatus.textContent = error.message;
            confirmPayment.disabled = false;
          }
        });
        actions.append(confirmPayment);
      }
      if (item.status === 'pending') {
        const handled = document.createElement('button');
        handled.type = 'button';
        handled.className = 'academy-control';
        handled.textContent = 'Mark handled';
        handled.addEventListener('click', async () => {
          handled.disabled = true;
          try {
            await request(`${requestRoute}/${item.id}`, { method: 'PATCH' });
            await loadRequests();
          } catch (error) {
            requestStatus.textContent = error.message;
            handled.disabled = false;
          }
        });
        actions.append(handled);
      } else {
        const status = document.createElement('span');
        status.className = 'academy-request-handled';
        status.textContent = item.source === 'stripe' ? 'Paid by card' : item.status === 'paid' ? 'Paid' : 'Handled';
        actions.append(status);
      }
      row.append(details, actions);
      return row;
    }));
  }

  async function loadRequests() {
    refreshRequests.disabled = true;
    try {
      renderRequests(await request(requestRoute));
    } catch (error) {
      requestStatus.textContent = error.message;
    } finally {
      refreshRequests.disabled = false;
    }
  }

  refreshRequests.addEventListener('click', loadRequests);

  function updateLessonLabels() {
    [...fields.children].forEach((field, index) => { field.querySelector('legend').textContent = `Lesson ${index + 1}`; });
    addLessonButton.disabled = fields.children.length >= 40;
  }

  function appendLesson(lesson = {}) {
    const field = template.content.firstElementChild.cloneNode(true);
    field.dataset.id = lesson.id || '';
    field.dataset.video = lesson.video || '';
    field.dataset.savedAccess = lesson.access || 'free';
    field.querySelector('[name=lessonTitle]').value = lesson.title || '';
    field.querySelector('[name=lessonDuration]').value = lesson.duration || '';
    field.querySelector('[name=lessonContent]').value = lesson.content || '';
    field.querySelector('[name=lessonAccess]').value = lesson.access || 'free';
    field.querySelector('[name=lessonPrice]').value = lesson.price || '';
    field.querySelector('[data-video-status]').textContent = lesson.video ? 'Video ready' : 'Upload an MP4 or WebM (up to 100 MB).';
    updateAccessControls(field);
    fields.append(field);
    updateLessonLabels();
    return field;
  }

  function updateAccessControls(field) {
    const paid = field.querySelector('[name=lessonAccess]').value === 'paid';
    field.querySelector('[data-lesson-price]').hidden = !paid;
    field.querySelector('[name=lessonPrice]').required = paid;
    field.querySelector('[data-issue-code]').hidden = !paid || field.dataset.savedAccess !== 'paid' || !field.dataset.id;
    if (!paid) field.querySelector('.academy-issued-code').hidden = true;
  }

  function setEditingBusy(busy) {
    for (const control of form.querySelectorAll('input, select, textarea, button')) control.disabled = busy;
    for (const button of courseList.querySelectorAll('button')) button.disabled = busy;
    root.querySelector('#newCourse').disabled = busy;
    if (!busy) updateLessonLabels();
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
    root.querySelector('#formTitle').textContent = course ? `Edit ${course.title}` : 'New course';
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
  root.querySelector('#newCourse').addEventListener('click', () => {
    selectCourse();
    form.elements.title.focus();
  });
  addLessonButton.addEventListener('click', () => appendLesson().querySelector('input').focus());
  fields.addEventListener('click', async event => {
    const field = event.target.closest('fieldset');
    if (!field) return;
    if (event.target.closest('[data-remove-lesson]')) {
      field.remove();
      updateLessonLabels();
      addLessonButton.focus();
    } else if (event.target.closest('[data-issue-code]')) {
      setEditingBusy(true);
      saveStatus.textContent = 'Creating access code…';
      try {
        const { code } = await request(`${route}/${selectedId}/lessons/${field.dataset.id}/access-code`, { method: 'POST' });
        field.querySelector('.academy-issued-code').hidden = false;
        const output = field.querySelector('[name=issuedCode]');
        output.value = code;
        saveStatus.textContent = 'Access code ready. Copy it before leaving this page.';
        output.disabled = false;
        output.focus();
        output.select();
      } catch (error) {
        saveStatus.textContent = error.message;
      } finally {
        setEditingBusy(false);
      }
    }
  });

  fields.addEventListener('change', async event => {
    const field = event.target.closest('fieldset');
    if (!field) return;
    if (event.target.name === 'lessonAccess') updateAccessControls(field);
    if (event.target.name !== 'lessonVideoFile') return;
    const file = event.target.files[0];
    if (!file) return;
    const status = field.querySelector('[data-video-status]');
    if (file.size > 100_000_000) {
      status.textContent = 'Choose a video smaller than 100 MB.';
      event.target.value = '';
      return;
    }
    setEditingBusy(true);
    status.textContent = 'Uploading video…';
    try {
      const { video } = await request('/api/admin/academy/videos', {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file
      });
      field.dataset.video = video;
      status.textContent = 'Video uploaded. Save the course to publish it.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      event.target.value = '';
      setEditingBusy(false);
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const values = new FormData(form);
    setEditingBusy(true);
    saveStatus.textContent = 'Saving…';
    const course = {
      title: values.get('title'),
      topic: values.get('topic'),
      description: values.get('description'),
      published: values.has('published'),
      lessons: [...fields.children].map(field => ({
        id: field.dataset.id,
        video: field.dataset.video,
        title: field.querySelector('[name=lessonTitle]').value,
        duration: field.querySelector('[name=lessonDuration]').value,
        content: field.querySelector('[name=lessonContent]').value,
        access: field.querySelector('[name=lessonAccess]').value,
        price: field.querySelector('[name=lessonPrice]').value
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
      setEditingBusy(false);
    }
  });

  courses = await request(route);
  selectCourse(courses[0]);
  editor.hidden = false;
  statusMessage.hidden = true;
  await loadRequests();
}
