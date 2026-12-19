import { messageDraft } from './support-ui.js';

export async function postForm(path, input) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(15_000)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The form could not be sent.');
  return result;
}

export function formStatus(form, text, error = false) {
  const status = form.querySelector('[role="status"]');
  status.textContent = text;
  status.dataset.error = String(error);
}

export function wireInquiry(form, fields, success) {
  let draft;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const input = { ...Object.fromEntries(new FormData(form)), ...fields };
    draft = messageDraft(JSON.stringify(input), draft);
    event.submitter.disabled = true;
    formStatus(form, 'Sending…');
    try {
      await postForm('/api/inquiries', { ...input, messageId: draft.messageId });
      form.reset();
      draft = null;
      formStatus(form, success);
    } catch (error) {
      formStatus(form, error.message, true);
    } finally {
      event.submitter.disabled = false;
    }
  });
  form.querySelector('[type="submit"]').disabled = false;
}
