import { formStatus, postForm } from './site-forms.js';

const form = document.querySelector('#updates-form');
const save = document.querySelector('#updates-save');
const remove = document.querySelector('#updates-remove');
const title = document.querySelector('#updates-form-title');
const description = document.querySelector('#updates-form-description');
const fields = document.querySelector('#updates-fields');
const back = document.querySelector('#updates-return');
const consent = form.elements.consent;
const email = form.elements.email;
const manage = document.querySelector('#updates-manage');
const key = location.hash.slice(1);
const topics = Array.from(form.querySelectorAll('[name="topic"]'));
const initialTopic = new URLSearchParams(location.search).get('topic');
let signupKey;
let signupEmail;

window.addEventListener('hashchange', () => location.reload());

function selectTopics(values) {
  for (const topic of topics) topic.checked = values.includes(topic.value);
}

async function loadPreferences() {
  title.textContent = 'Manage preferences';
  description.textContent = 'Change your topics or unsubscribe.';
  fields.disabled = true;
  document.querySelector('#updates-consent').hidden = true;
  consent.required = false;
  email.readOnly = true;
  formStatus(form, 'Loading preferences…');
  try {
    const saved = await postForm('/api/newsletter/manage', { action: 'read', key });
    email.value = saved.email;
    selectTopics(saved.topics);
    fields.disabled = false;
    save.textContent = 'Save preferences';
    save.disabled = false;
    remove.hidden = false;
    formStatus(form, '');
  } catch (error) {
    fields.hidden = true;
    save.hidden = true;
    description.hidden = true;
    back.hidden = false;
    formStatus(form, error.message, true);
  }
}

if (key) void loadPreferences();
else {
  selectTopics([initialTopic]);
  save.disabled = false;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const chosen = topics.filter(topic => topic.checked).map(topic => topic.value);
  const action = event.submitter?.value === 'unsubscribe' ? 'unsubscribe' : 'save';
  if (!chosen.length && action !== 'unsubscribe') {
    formStatus(form, 'Choose at least one topic.', true);
    return;
  }
  save.disabled = true;
  remove.disabled = true;
  formStatus(form, 'Saving…');
  let finished = false;
  try {
    if (key) {
      await postForm('/api/newsletter/manage', { action, key, topics: chosen });
      finished = action === 'unsubscribe';
      if (finished) {
        remove.hidden = true;
        save.hidden = true;
        fields.hidden = true;
        description.hidden = true;
        back.hidden = false;
      }
      formStatus(form, finished ? 'You’re unsubscribed.' : 'Preferences saved.');
    } else {
      if (signupEmail !== email.value.trim().toLowerCase()) {
        signupEmail = email.value.trim().toLowerCase();
        signupKey = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
      }
      const result = await postForm('/api/newsletter/subscribe', {
        email: email.value, topics: chosen, consent: consent.checked, key: signupKey
      });
      if (result.manage) {
        manage.href = 'updates.html#' + signupKey;
        manage.hidden = false;
        formStatus(form, 'Signed up. Save your preferences link to make changes later.');
      } else {
        manage.hidden = true;
        formStatus(form, 'If you already signed up, use your preferences link to manage your topics.');
      }
    }
  } catch (error) {
    formStatus(form, error.message, true);
  } finally {
    save.disabled = finished;
    remove.disabled = finished;
  }
});
