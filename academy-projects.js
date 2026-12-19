let starterUrl;
export function clearProject(panel) {
  if (starterUrl) URL.revokeObjectURL(starterUrl);
  starterUrl = undefined;
  panel.querySelector('[data-project-download]').removeAttribute('href');
  panel.querySelector('[data-project-checklist]').replaceChildren();
  panel.querySelector('[data-project-brief]').textContent = '';
  panel.querySelector('[data-project-progress]').textContent = '';
  panel.querySelector('h4').textContent = '';
}
export function renderProject(panel, course, state, persist) {
  const project = course.project;
  if (!project) return;
  panel.querySelector('h4').textContent = project.title;
  panel.querySelector('[data-project-brief]').textContent = project.brief;
  const done = new Set(Array.isArray(state.project) ? state.project : []);
  const list = panel.querySelector('[data-project-checklist]');
  list.replaceChildren(...project.steps.map((step, index) => {
    const item = document.createElement('li');
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = done.has(index);
    check.addEventListener('change', () => {
      if (check.checked) done.add(index);
      else done.delete(index);
      state.project = [...done];
      updateStatus();
      persist();
    });
    label.append(check, document.createTextNode(step));
    item.append(label);
    return item;
  }));
  const status = panel.querySelector('[data-project-progress]');
  function updateStatus() {
    status.textContent = project.steps.filter((_, index) => done.has(index)).length + ' of ' + project.steps.length + ' tasks done';
  }
  updateStatus();
  const starter = panel.querySelector('[data-project-download]');
  const contents = project.content || [project.title, '', project.brief, '', ...project.steps.map(step => '[ ] ' + step),
    '', 'Plan:', '', 'What worked:', '', 'What to improve:'].join('\n');
  if (starterUrl) URL.revokeObjectURL(starterUrl);
  starterUrl = URL.createObjectURL(new Blob([contents], { type: 'text/plain;charset=utf-8' }));
  starter.href = starterUrl;
  starter.download = project.file;
}
