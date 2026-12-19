export default async function mountAcademyAdmin(root, request) {
  const select = selector => root.querySelector(selector);
  const editor = select('#academyEditor');
  const courseList = select('#adminCourseList');
  const form = select('#academyCourseForm');
  const fields = select('#courseLessonFields');
  const template = select('#lessonFieldsTemplate');
  const statusMessage = select('#academyAdminStatus');
  const saveStatus = select('#courseSaveStatus');
  const addLessonButton = select('#addCourseLesson');
  const courseSearch = select('#academyCourseSearch');
  const courseFilter = select('#academyCourseFilter');
  const learnerSearch = select('#academyLearnerSearch');
  const learnerFilter = select('#academyLearnerFilter');
  const learnerList = select('#academyLearnerList');
  const learnerDetail = select('#academyLearnerDetail');
  const paymentSearch = select('#academyPaymentSearch');
  const paymentFilter = select('#academyPaymentFilter');
  const requestList = select('#academyRequestList');
  const requestStatus = select('#academyRequestsStatus');
  const refresh = select('#refreshAcademyRequests');
  const paymentDialog = select('#academyPaymentDialog');
  const route = '/api/admin/academy/courses';
  const requestRoute = '/api/admin/academy/purchase-requests';
  const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const date = value => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  let courses = [];
  let learners = [];
  let payments = [];
  let selectedId = null;
  let selectedLearnerId = null;
  let editingBusy = false;
  let loadVersion = 0;
  let pendingConfirmation;
  const busyPayments = new Set();

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function badge(text, tone) {
    const node = element('span', 'academy-admin-badge', text);
    node.dataset.tone = tone;
    return node;
  }

  function emptyList(title, description) {
    const row = element('li', 'academy-admin-empty');
    row.append(element('strong', '', title), element('p', '', description));
    return row;
  }

  function control(text, action, primary = false) {
    const button = element('button', 'academy-control' + (primary ? ' academy-primary' : ''), text);
    button.type = 'button';
    button.addEventListener('click', action);
    return button;
  }

  function setTab(tab) {
    for (const button of root.querySelectorAll('[data-academy-tab]')) {
      button.setAttribute('aria-pressed', String(button.dataset.academyTab === tab));
    }
    for (const panel of root.querySelectorAll('[data-academy-panel]')) panel.hidden = panel.dataset.academyPanel !== tab;
  }
  for (const button of root.querySelectorAll('[data-academy-tab]')) {
    button.addEventListener('click', () => setTab(button.dataset.academyTab));
  }

  function learnerStats(learner) {
    const started = learner.courses.filter(course => course.started).length;
    const paid = learner.courses.filter(course => course.access === 'paid' && course.accessible).length;
    const finished = learner.courses.filter(course => course.lessonCount > 0 && course.completed === course.lessonCount).length;
    return { started, paid, finished };
  }

  function renderMetrics() {
    const published = courses.filter(course => course.published);
    const paidCourses = published.filter(course => course.access === 'paid').length;
    const pending = payments.filter(item => item.status === 'pending').length;
    const sales = payments.filter(item => item.scope === 'course' && item.status === 'paid');
    select('#academyMetricCourses').textContent = published.length;
    select('#academyMetricCourseMix').textContent = `${published.length - paidCourses} free · ${paidCourses} paid`;
    select('#academyMetricLearners').textContent = learners.length;
    select('#academyMetricLearning').textContent = `${learners.filter(learner => learnerStats(learner).started > 0).length} started learning`;
    select('#academyMetricPending').textContent = pending;
    select('#academyMetricSales').textContent = currency.format(sales.reduce((total, item) => total + (Number(item.price) || 0), 0));
    select('#academyMetricSalesCount').textContent = `${sales.length} confirmed full-course ${sales.length === 1 ? 'payment' : 'payments'}`;
    select('#academyLearnerTabCount').textContent = learners.length;
    select('#academyPaymentTabCount').textContent = pending;
    select('#academyPaymentTabCount').hidden = pending === 0;
  }

  function updateLessonLabels() {
    [...fields.children].forEach((field, index) => { field.querySelector('legend').textContent = `Lesson ${index + 1}`; });
    select('#academyLessonCount').textContent = `${fields.children.length} ${fields.children.length === 1 ? 'lesson' : 'lessons'}`;
    addLessonButton.disabled = editingBusy || fields.children.length >= 40;
  }

  function appendLesson(lesson = {}) {
    const field = template.content.firstElementChild.cloneNode(true);
    field.dataset.id = lesson.id || '';
    field.dataset.video = lesson.video || '';
    field.querySelector('[name=lessonTitle]').value = lesson.title || '';
    field.querySelector('[name=lessonDuration]').value = lesson.duration || '';
    field.querySelector('[name=lessonContent]').value = lesson.content || '';
    field.querySelector('[data-video-status]').textContent = lesson.video ? 'Video ready' : 'Upload an MP4 or WebM (up to 100 MB).';
    fields.append(field);
    updateLessonLabels();
    return field;
  }

  function updateCourseAccessControls() {
    const paid = form.elements.access.value === 'paid';
    form.querySelector('[data-course-price]').hidden = !paid;
    form.elements.price.required = paid;
  }

  function setEditingBusy(busy) {
    editingBusy = busy;
    for (const control of form.querySelectorAll('input, select, textarea, button')) control.disabled = busy;
    for (const button of courseList.querySelectorAll('button')) button.disabled = busy;
    select('#newCourse').disabled = busy;
    courseSearch.disabled = busy;
    courseFilter.disabled = busy;
    if (!busy) {
      updateLessonLabels();
      updateCourseAccessControls();
    }
  }

  function renderList() {
    const query = courseSearch.value.trim().toLowerCase();
    const filter = courseFilter.value;
    const matches = courses.filter(course => `${course.title} ${course.topic}`.toLowerCase().includes(query) &&
      (filter === 'all' || filter === course.access || (filter === 'published' && course.published) || (filter === 'draft' && !course.published)));
    select('#academyCourseResult').textContent = `${matches.length} of ${courses.length} courses`;
    courseList.replaceChildren(...matches.map(course => {
      const li = element('li');
      const button = element('button', 'academy-course-select');
      button.type = 'button';
      button.dataset.course = course.id;
      button.disabled = editingBusy;
      button.setAttribute('aria-pressed', String(course.id === selectedId));
      const info = element('span', 'academy-course-select-meta');
      info.append(badge(course.access === 'paid' ? currency.format(course.price) : 'Free', course.access === 'paid' ? 'price' : 'free'),
        badge(course.published ? 'Published' : 'Draft', course.published ? 'success' : 'neutral'), element('span', '', `${course.lessons.length} ${course.lessons.length === 1 ? 'lesson' : 'lessons'}`));
      button.append(element('strong', '', course.title), info);
      li.append(button);
      return li;
    }));
    if (!matches.length) courseList.append(emptyList('No courses found', courses.length ? 'Try a different search or filter.' : 'Create a course to get started.'));
  }

  function selectCourse(course) {
    selectedId = course?.id || null;
    form.reset();
    select('#formTitle').textContent = course ? `Edit ${course.title}` : 'New course';
    const state = select('#academyEditorState');
    state.textContent = course?.published ? 'Published' : 'Draft';
    state.dataset.tone = course?.published ? 'success' : 'neutral';
    for (const key of ['title', 'topic', 'description']) form.elements[key].value = course?.[key] || '';
    form.elements.access.value = course?.access || 'free';
    form.elements.price.value = course?.access === 'paid' ? course.price : '';
    updateCourseAccessControls();
    form.elements.published.checked = course?.published || false;
    fields.replaceChildren();
    for (const lesson of course?.lessons || []) appendLesson(lesson);
    updateLessonLabels();
    saveStatus.textContent = '';
    renderList();
  }

  function openCourseEditor(course) {
    if (editingBusy) return;
    setTab('courses');
    courseSearch.value = '';
    courseFilter.value = 'all';
    selectCourse(course);
    form.elements.title.focus();
  }

  courseList.addEventListener('click', event => {
    const button = event.target.closest('button[data-course]');
    if (button && !editingBusy) selectCourse(courses.find(course => course.id === button.dataset.course));
  });
  select('#newCourse').addEventListener('click', () => openCourseEditor());
  courseSearch.addEventListener('input', renderList);
  courseFilter.addEventListener('change', renderList);
  addLessonButton.addEventListener('click', () => appendLesson().querySelector('input').focus());
  form.elements.access.addEventListener('change', updateCourseAccessControls);
  fields.addEventListener('click', event => {
    const field = event.target.closest('fieldset');
    if (!field || editingBusy) return;
    if (event.target.closest('[data-remove-lesson]')) {
      field.remove();
      updateLessonLabels();
      addLessonButton.focus();
    }
  });
  fields.addEventListener('change', async event => {
    const field = event.target.closest('fieldset');
    if (!field || event.target.name !== 'lessonVideoFile') return;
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
        method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file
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
      title: values.get('title'), topic: values.get('topic'), description: values.get('description'),
      access: values.get('access'), price: values.get('price'), published: values.has('published'),
      lessons: [...fields.children].map(field => ({
        id: field.dataset.id, video: field.dataset.video, title: field.querySelector('[name=lessonTitle]').value,
        duration: field.querySelector('[name=lessonDuration]').value, content: field.querySelector('[name=lessonContent]').value
      }))
    };
    try {
      const saved = await request(selectedId ? `${route}/${selectedId}` : route, {
        method: selectedId ? 'PUT' : 'POST', body: JSON.stringify(course)
      });
      courses = selectedId ? courses.map(item => item.id === saved.id ? saved : item) : [...courses, saved];
      selectCourse(saved);
      saveStatus.textContent = saved.published ? 'Course published.' : 'Draft saved.';
      renderMetrics();
      await loadAll();
    } catch (error) {
      saveStatus.textContent = error.message;
    } finally {
      setEditingBusy(false);
    }
  });

  function initials(name) {
    return String(name || 'Learner').trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase();
  }

  function openLearner(id) {
    setTab('learners');
    learnerSearch.value = '';
    learnerFilter.value = 'all';
    selectedLearnerId = id;
    renderLearners();
    learnerDetail.querySelector('button')?.focus({ preventScroll: true });
    if (matchMedia('(max-width: 960px)').matches) learnerDetail.scrollIntoView({ block: 'start' });
  }

  function renderLearnerDetail(learner) {
    const placeholder = select('#academyLearnerPlaceholder');
    placeholder.hidden = Boolean(learner);
    learnerDetail.hidden = !learner;
    learnerDetail.replaceChildren();
    if (!learner) return;
    const stats = learnerStats(learner);
    const profile = element('div', 'academy-learner-profile');
    const info = element('div');
    info.append(element('strong', '', learner.name), element('p', '', learner.email), element('p', '', `Joined ${date(learner.createdAt)}`));
    const viewPayments = control('View payments', () => {
      paymentSearch.value = learner.email;
      paymentFilter.value = 'all';
      setTab('payments');
      renderRequests();
      paymentSearch.focus();
    });
    profile.append(element('span', 'academy-learner-avatar', initials(learner.name)), info, viewPayments);
    const statistics = element('div', 'academy-learner-detail-stats');
    for (const [value, label] of [[stats.started, 'Started courses'], [stats.paid, 'Paid access'], [stats.finished, 'Completed courses']]) {
      const card = element('div');
      card.append(element('strong', '', String(value)), element('small', '', label));
      statistics.append(card);
    }
    const list = element('ul', 'academy-learner-courses');
    for (const course of learner.courses) {
      const row = element('li');
      const heading = element('div', 'academy-learner-course-heading');
      const meta = element('div', 'academy-learner-course-meta');
      meta.append(badge(course.access === 'free' ? 'Free course' : course.accessible ? 'Unlocked' : 'Locked', course.access === 'free' ? 'free' : course.accessible ? 'success' : 'locked'));
      if (!course.published) meta.append(badge('Draft', 'neutral'));
      heading.append(element('strong', '', course.title), meta);
      const progress = element('progress');
      progress.max = Math.max(1, course.lessonCount);
      progress.value = course.completed;
      progress.setAttribute('aria-label', `${course.title} progress`);
      const footer = element('div', 'academy-learner-course-footer');
      const paymentNote = { stripe: 'Card payment', manual: 'Manual payment', legacy: 'Previous access' }[course.paymentSource];
      footer.append(element('small', '', `${course.completed} of ${course.lessonCount} complete${paymentNote ? ' · ' + paymentNote : ''}`));
      const sourceCourse = courses.find(item => item.id === course.id);
      if (sourceCourse) {
        const edit = element('button', '', 'Edit course →');
        edit.type = 'button';
        edit.addEventListener('click', () => openCourseEditor(sourceCourse));
        footer.append(edit);
      }
      row.append(heading, progress, footer);
      list.append(row);
    }
    if (!learner.courses.length) list.append(emptyList('No courses yet', 'Courses will appear here when they are added.'));
    learnerDetail.append(profile, statistics, element('h3', 'academy-learner-detail-subheading', 'Course access and progress'), list);
  }

  function renderLearners() {
    const query = learnerSearch.value.trim().toLowerCase();
    const filter = learnerFilter.value;
    const matches = learners.filter(learner => {
      const stats = learnerStats(learner);
      return `${learner.name} ${learner.email}`.toLowerCase().includes(query) &&
        (filter === 'all' || (filter === 'started' && stats.started > 0) || (filter === 'paid' && stats.paid > 0) || (filter === 'new' && stats.started === 0));
    });
    select('#academyLearnerResult').textContent = `${matches.length} of ${learners.length} learners`;
    const selected = matches.find(learner => learner.id === selectedLearnerId) || matches[0];
    selectedLearnerId = selected?.id || null;
    learnerList.replaceChildren(...matches.map(learner => {
      const row = element('li');
      const button = element('button');
      button.type = 'button';
      button.setAttribute('aria-pressed', String(learner.id === selectedLearnerId));
      const stats = learnerStats(learner);
      const info = element('span', 'academy-learner-row-info');
      info.append(element('strong', '', learner.name), element('small', '', learner.email), element('small', '', `${stats.started} started · ${stats.paid} paid ${stats.paid === 1 ? 'course' : 'courses'}`));
      button.append(element('span', 'academy-learner-avatar', initials(learner.name)), info);
      button.addEventListener('click', () => {
        selectedLearnerId = learner.id;
        for (const other of learnerList.querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === button));
        renderLearnerDetail(learner);
        if (matchMedia('(max-width: 960px)').matches) learnerDetail.scrollIntoView({ block: 'start' });
      });
      row.append(button);
      return row;
    }));
    if (!matches.length) learnerList.append(emptyList(learners.length ? 'No learners found' : 'No learner accounts yet', learners.length ? 'Try a different search or filter.' : 'New Academy registrations will appear here.'));
    renderLearnerDetail(selected);
  }
  learnerSearch.addEventListener('input', renderLearners);
  learnerFilter.addEventListener('change', renderLearners);

  function setPaymentStatus(message, error = false) {
    requestStatus.textContent = message;
    requestStatus.dataset.error = String(error);
  }

  async function confirmPayment(item) {
    if (busyPayments.has(item.id)) return;
    busyPayments.add(item.id);
    renderRequests();
    setPaymentStatus('Confirming course payment…');
    try {
      const { path, emailQueued } = await request(requestRoute + '/' + item.id + '/confirm-payment', { method: 'POST' });
      await loadAll();
      const access = element('input');
      access.type = 'text';
      access.readOnly = true;
      access.value = new URL(path, location.origin).href;
      access.setAttribute('aria-label', item.scope === 'course' ? 'Course link' : 'Private access link');
      setPaymentStatus(item.scope === 'course'
        ? emailQueued ? 'Payment confirmed. The course is unlocked and the confirmation email is queued.' : 'Payment confirmed. The course is unlocked for this learner’s account.'
        : 'Payment confirmed. Copy and share the access link with the learner.');
      requestStatus.append(access);
      access.focus();
      access.select();
    } catch (error) {
      setPaymentStatus(error.message, true);
    } finally {
      busyPayments.delete(item.id);
      renderRequests();
    }
  }

  function showPaymentConfirmation(item) {
    if (item.status === 'paid') {
      void confirmPayment(item);
      return;
    }
    pendingConfirmation = item;
    paymentDialog.returnValue = 'cancel';
    select('#academyPaymentDialogDetails').replaceChildren(element('strong', '', currency.format(item.price)),
      element('span', '', item.scope === 'course' ? item.courseTitle : item.lessonTitle), element('span', '', `${item.name || ''} · ${item.email}`));
    paymentDialog.showModal();
  }
  paymentDialog.addEventListener('close', () => {
    const item = pendingConfirmation;
    pendingConfirmation = undefined;
    if (paymentDialog.returnValue === 'confirm' && item) void confirmPayment(item);
  });

  async function markHandled(item) {
    busyPayments.add(item.id);
    renderRequests();
    try {
      await request(`${requestRoute}/${item.id}`, { method: 'PATCH' });
      await loadAll();
      setPaymentStatus('Purchase request marked as handled.');
    } catch (error) {
      setPaymentStatus(error.message, true);
    } finally {
      busyPayments.delete(item.id);
      renderRequests();
    }
  }

  function renderRequests() {
    const query = paymentSearch.value.trim().toLowerCase();
    const filter = paymentFilter.value;
    const matches = payments.filter(item => `${item.courseTitle || ''} ${item.lessonTitle || ''} ${item.name || ''} ${item.email || ''}`.toLowerCase().includes(query) && (filter === 'all' || item.status === filter));
    matches.sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || String(b.createdAt).localeCompare(String(a.createdAt)));
    select('#academyPaymentResult').textContent = `${matches.length} of ${payments.length} payment records`;
    requestList.replaceChildren(...matches.map(item => {
      const row = element('li', 'academy-payment-row');
      const info = element('div', 'academy-payment-info');
      const title = item.scope === 'course' ? item.courseTitle : item.lessonTitle || item.courseTitle;
      info.append(element('strong', '', title), element('small', '', `${item.name || item.email} · ${item.email}`),
        element('small', '', `${item.scope === 'course' ? 'Full course' : 'Previous lesson purchase'} · ${date(item.createdAt)} · ${item.id.slice(0, 8).toUpperCase()}`));
      const value = element('div', 'academy-payment-value');
      const label = item.status === 'paid' ? item.source === 'stripe' ? 'Paid by card' : 'Confirmed' : item.status === 'pending' ? 'Awaiting payment' : 'Handled';
      value.append(element('strong', '', currency.format(item.price)), badge(label, item.status === 'paid' ? 'success' : item.status === 'pending' ? 'pending' : 'neutral'));
      const actions = element('div', 'academy-request-actions');
      const reply = element('a', 'academy-control', 'Reply by email');
      reply.href = `mailto:${encodeURIComponent(item.email).replace('%40', '@')}?subject=${encodeURIComponent(`JZ Academy — ${title}`)}`;
      actions.append(reply);
      const learner = learners.find(entry => entry.id === item.learnerId);
      if (learner) actions.append(control('View learner', () => openLearner(learner.id)));
      const course = courses.find(entry => entry.id === item.courseId);
      if (course) actions.append(control('Edit course', () => openCourseEditor(course)));
      if (item.source !== 'stripe' && course?.published && course.access === 'paid' && (item.scope === 'course' || course.lessons.some(lesson => lesson.id === item.lessonId))) {
        const confirm = control(item.status === 'paid' ? 'Show access link' : 'Confirm payment', () => showPaymentConfirmation(item), item.status !== 'paid');
        confirm.disabled = busyPayments.has(item.id);
        actions.append(confirm);
      }
      if (item.status === 'pending') {
        const handled = control('Mark handled', () => markHandled(item));
        handled.disabled = busyPayments.has(item.id);
        actions.append(handled);
      }
      row.append(info, value, actions);
      return row;
    }));
    if (!matches.length) requestList.append(emptyList(payments.length ? 'No matching payments' : 'No course payments yet', payments.length ? 'Try a different search or filter.' : 'New purchase requests and confirmed card payments will appear here.'));
  }
  paymentSearch.addEventListener('input', renderRequests);
  paymentFilter.addEventListener('change', renderRequests);

  async function loadAll(initial = false) {
    const version = ++loadVersion;
    refresh.disabled = true;
    statusMessage.textContent = 'Loading Academy…';
    statusMessage.dataset.error = 'false';
    try {
      const [updatedCourses, updatedLearners, updatedPayments] = await Promise.all([
        request(route), request('/api/admin/academy/learners'), request(requestRoute)
      ]);
      if (version !== loadVersion) return;
      courses = updatedCourses;
      learners = updatedLearners;
      payments = updatedPayments;
      if (initial) selectCourse(courses[0]);
      else renderList();
      editor.hidden = false;
      renderMetrics();
      renderLearners();
      renderRequests();
      statusMessage.textContent = '';
    } catch (error) {
      if (version !== loadVersion) return;
      statusMessage.textContent = error.message;
      statusMessage.dataset.error = 'true';
      if (initial) throw error;
    } finally {
      if (version === loadVersion) refresh.disabled = false;
    }
  }

  refresh.addEventListener('click', () => loadAll());
  await loadAll(true);
}
