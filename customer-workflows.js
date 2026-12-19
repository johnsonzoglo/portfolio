const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const emailPattern = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const validEmail = email => typeof email === 'string' && email.length <= 254 && emailPattern.test(email);

function jsonStore(file, fallback) {
  let queue = Promise.resolve();
  async function read() {
    try {
      return JSON.parse(await fs.promises.readFile(file, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return structuredClone(fallback);
    }
  }
  function change(edit) {
    const task = queue.then(async () => {
      const data = await read();
      const value = edit(data);
      if (value === undefined) return;
      const temporary = file + '.tmp';
      try {
        await fs.promises.writeFile(temporary, JSON.stringify(data), { mode: 0o600 });
        await fs.promises.rename(temporary, file);
      } finally {
        await fs.promises.rm(temporary, { force: true });
      }
      return value;
    });
    queue = task.catch(() => {});
    return task;
  }
  return { read, change };
}

function equalHex(expected, input) {
  return typeof input === 'string' && /^[a-f0-9]{64}$/.test(input) &&
    crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(input, 'hex'));
}

function siteOrigin(value) {
  try {
    const url = new URL(value);
    if (!url.username && !url.password && (url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))) return url.origin;
  } catch {}
  return '';
}

function cookie(req, name) {
  return (req.headers.cookie || '').split(';').map(item => item.trim())
    .find(item => item.startsWith(name + '='))?.slice(name.length + 1) || '';
}

function setCookie(req, res, name, value, folder, age) {
  const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
  res.appendHeader('Set-Cookie', name + '=' + value + '; Path=' + folder + '; Max-Age=' + age +
    '; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : ''));
}

module.exports = function customerWorkflows(directory, env = process.env, request = fetch) {
  const origin = siteOrigin(env.PUBLIC_BASE_URL);
  const emailEnabled = Boolean(origin && env.RESEND_API_KEY && env.MAIL_FROM);
  const alertEmail = validEmail(env.ADMIN_ALERT_EMAIL) ? env.ADMIN_ALERT_EMAIL : '';
  const stripeEnabled = Boolean(emailEnabled && env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);
  const purchases = jsonStore(path.join(directory, 'lesson-payments.json'), {});
  const outbox = jsonStore(path.join(directory, 'customer-outbox.json'), {});
  const secretFile = path.join(directory, 'customer-link-key');
  let key;
  function sign(purpose, value) {
    if (!key) {
      try {
        fs.writeFileSync(secretFile, crypto.randomBytes(32), { flag: 'wx', mode: 0o600 });
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
      key = fs.readFileSync(secretFile);
      if (key.length !== 32) throw new Error('Customer link key is invalid.');
    }
    return crypto.createHmac('sha256', key).update(purpose + ':' + value).digest('hex');
  }
  function signedLink(purpose, id) {
    return id + '.' + sign(purpose, id);
  }
  function verifyLink(purpose, value) {
    const [id, signature, extra] = typeof value === 'string' ? value.split('.') : [];
    return uuid.test(id || '') && !extra && equalHex(sign(purpose, id), signature) ? id : '';
  }

  let flushing = false;
  async function flush() {
    if (!emailEnabled || flushing) return;
    flushing = true;
    try {
      const stored = await outbox.read();
      for (const [id, message] of Object.entries(stored)) {
        if (message.sentAt || message.next > Date.now() || message.attempts >= 8) continue;
        let sent = false;
        try {
          const response = await request('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': id },
            body: JSON.stringify({ from: env.MAIL_FROM, to: [message.to], subject: message.subject, text: message.text }),
            signal: AbortSignal.timeout(8000)
          });
          sent = response.ok;
          if (!sent) console.error('Transactional email provider returned HTTP ' + response.status);
        } catch {
          console.error('Transactional email provider could not be reached.');
        }
        await outbox.change(items => {
          items[id] = sent ? { sentAt: Date.now() } : {
            ...message, attempts: message.attempts + 1, next: Date.now() + 60_000 * 2 ** message.attempts
          };
          return true;
        });
      }
    } finally {
      flushing = false;
    }
  }
  const flushSafely = () => flush().catch(error => console.error('Email outbox error:', error.code || error.name));
  if (emailEnabled) setInterval(flushSafely, 30_000).unref();

  async function mail(id, to, subject, message) {
    if (!emailEnabled || !validEmail(to)) return false;
    try {
      await outbox.change(items => {
        if (items[id]) return;
        items[id] = { to, subject, text: message, attempts: 0, next: 0 };
        return true;
      });
      void flushSafely();
      return true;
    } catch (error) {
      console.error('Could not queue transactional email:', error.code || error.name);
      return false;
    }
  }
  const alert = (id, title, view) => mail('admin-' + id, alertEmail, title, title + '\n\n' + origin + '/admin.html#' + view);
  const orderPath = order => uuid.test(order.id) ? '/order.html#' + signedLink('order', order.id) : '/order.html';
  const orderEmail = order => mail('order-' + order.id, order.customer.email, 'JZ Market order ' + order.number,
    'We received your order request. Use this private link to check payment and delivery status:\n' + origin + orderPath(order));
  const readOrderId = value => verifyLink('order', value);
  const courseRoot = course => '/api/academy/courses/' + course + '/';
  const lessonRoot = (course, lesson) => '/api/academy/courses/' + course + '/lessons/' + lesson + '/';
  const lessonPath = payment => '/learn.html#course/' + payment.courseId + (payment.scope === 'course' ? '' : '/' + payment.lessonId);
  const accessCode = payment => signedLink('lesson', payment.id);
  const accessPath = payment => lessonPath(payment) + (payment.scope === 'course' ? '' : '?access=' + accessCode(payment));
  async function existingPayment(id) {
    const items = await purchases.read();
    return Object.hasOwn(items, id) ? items[id] : undefined;
  }

  async function hasAccess(code, course, lesson) {
    if (!code || code.length > 102) return false;
    const hash = crypto.createHash('sha256').update(code).digest('hex');
    if (lesson.accessHashes?.includes(hash)) return true;
    const id = verifyLink('lesson', code);
    if (!id) return false;
    const payment = await existingPayment(id);
    return payment?.status === 'paid' && payment.courseId === course.id && payment.lessonId === lesson.id;
  }
  const lessonAccess = (req, course, lesson) => hasAccess(cookie(req, 'jz-lesson'), course, lesson);
  const rememberLesson = (req, res, course, lesson, code) =>
    setCookie(req, res, 'jz-lesson', code, lessonRoot(course.id, lesson.id), 365 * 24 * 60 * 60);

  async function paidCoursePayments() {
    return Object.values(await purchases.read()).filter(payment => payment.scope === 'course' && payment.status === 'paid')
      .map(({ learnerId, courseId, source, amount, paidAt }) => ({ learnerId, courseId, source, amount, paidAt }));
  }

  async function courseAccess(learner, course) {
    if (!learner) return false;
    if (course.access === 'free' || learner.legacyCourses?.includes(course.id)) return true;
    return (await paidCoursePayments()).some(payment => payment.courseId === course.id && payment.learnerId === learner.id);
  }

  async function legacyCourseAccess(code, course, learner) {
    if (typeof code !== 'string' || !code || code.length > 102) return false;
    const hash = crypto.createHash('sha256').update(code).digest('hex');
    if (course.lessons.some(lesson => lesson.accessHashes?.includes(hash))) return true;
    const id = verifyLink('lesson', code);
    const payment = id && await existingPayment(id);
    return Boolean(payment && payment.scope !== 'course' && payment.status === 'paid' && payment.courseId === course.id &&
      course.lessons.some(lesson => lesson.id === payment.lessonId) && payment.email?.toLowerCase() === learner.email);
  }

  async function deliverAccess(payment) {
    if (payment.scope === 'course') {
      return mail('course-' + payment.id, payment.email, 'Your JZ Academy course is ready',
        payment.title + '\n\nSign in to your Academy account to start the course:\n' + origin + accessPath(payment));
    }
    return mail('lesson-' + payment.id, payment.email, 'Your JZ Academy lesson is ready',
      payment.title + '\n\nOpen your private access link:\n' + origin + accessPath(payment));
  }

  async function confirmManual(item) {
    const payment = await purchases.change(items => {
      items[item.id] ??= {
        id: item.id, courseId: item.courseId,
        ...(item.scope === 'course' ? { scope: 'course', learnerId: item.learnerId, courseTitle: item.courseTitle, amount: Math.round(item.price * 100), currency: 'usd' } : { lessonId: item.lessonId }),
        title: item.scope === 'course' ? item.courseTitle : item.lessonTitle, email: item.email, status: 'paid', source: 'manual', paidAt: new Date().toISOString()
      };
      return items[item.id];
    });
    const emailQueued = await deliverAccess(payment);
    return { path: accessPath(payment), emailQueued };
  }

  async function stripe(endpoint, options = {}) {
    const response = await request('https://api.stripe.com/v1/' + endpoint, {
      ...options, headers: { Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY, ...options.headers },
      signal: AbortSignal.timeout(12_000)
    });
    if (!response.ok) throw new Error('Stripe returned HTTP ' + response.status);
    return response.json();
  }

  async function startCheckout(req, res, course, lesson, email, learner = null) {
    const coursePayment = Boolean(learner);
    const folder = coursePayment ? courseRoot(course.id) : lessonRoot(course.id, lesson.id);
    const amount = Math.round((coursePayment ? course.price : lesson.price) * 100);
    const title = coursePayment ? course.title : lesson.title;
    const matches = payment => payment?.courseId === course.id && (coursePayment
      ? payment.scope === 'course' && payment.learnerId === learner.id
      : payment.scope !== 'course' && payment.lessonId === lesson.id);
    const existingId = verifyLink('checkout', cookie(req, 'jz-checkout'));
    const existing = existingId ? await existingPayment(existingId) : null;
    if (existing?.status === 'paid' && matches(existing)) {
      if (!coursePayment) rememberLesson(req, res, course, lesson, accessCode(existing));
      return { alreadyPaid: true };
    }
    const reusable = existing?.status === 'pending' && matches(existing) && existing.amount === amount &&
      existing.email === email && Date.now() - existing.createdAt < 23 * 60 * 60 * 1000;
    const payment = reusable ? existing : await purchases.change(items => {
      if (coursePayment) {
        const paid = Object.values(items).find(item => matches(item) && item.status === 'paid');
        if (paid) return paid;
        const pending = Object.values(items).find(item => matches(item) && item.status === 'pending' && item.amount === amount &&
          Date.now() - item.createdAt < 23 * 60 * 60 * 1000);
        if (pending) return pending;
      }
      const id = crypto.randomUUID();
      items[id] = {
        id, courseId: course.id, courseTitle: course.title, title, email,
        ...(coursePayment ? { scope: 'course', learnerId: learner.id, learnerName: learner.name } : { lessonId: lesson.id }),
        amount, currency: 'usd', status: 'pending', source: 'stripe', createdAt: Date.now()
      };
      return items[id];
    });
    if (coursePayment && payment.status === 'paid') return { alreadyPaid: true };
    setCookie(req, res, 'jz-checkout', signedLink('checkout', payment.id), folder, 7 * 24 * 60 * 60);
    if (payment.sessionUrl) return { url: payment.sessionUrl };
    const parameters = new URLSearchParams({
      mode: 'payment', customer_email: payment.email, client_reference_id: payment.id,
      'metadata[jzLesson]': '1', 'payment_method_types[0]': 'card',
      'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': payment.currency,
      'line_items[0][price_data][unit_amount]': String(payment.amount),
      'line_items[0][price_data][product_data][name]': payment.title,
      success_url: origin + '/learn.html?payment=return' + lessonPath(payment).slice('/learn.html'.length),
      cancel_url: origin + lessonPath(payment)
    });
    const session = await stripe('checkout/sessions', {
      method: 'POST', body: parameters, headers: { 'Idempotency-Key': 'jz-lesson-' + payment.id }
    });
    if (new URL(session.url).origin !== 'https://checkout.stripe.com') throw new Error('Invalid Stripe Checkout URL.');
    await purchases.change(items => {
      items[payment.id].sessionId = session.id;
      items[payment.id].sessionUrl = session.url;
      return true;
    });
    return { url: session.url };
  }

  async function settle(session) {
    if (session?.metadata?.jzLesson !== '1' || session.mode !== 'payment' || session.payment_status !== 'paid' ||
      !uuid.test(session.client_reference_id || '')) return null;
    return purchases.change(items => {
      const payment = items[session.client_reference_id];
      if (!payment || payment.source !== 'stripe' || payment.sessionId !== session.id ||
        session.amount_total !== payment.amount || session.currency !== payment.currency) return;
      payment.status = 'paid';
      payment.paidAt ||= new Date().toISOString();
      return payment;
    });
  }
  async function returnFromCheckout(req, res, course, lesson, learner = null) {
    const id = verifyLink('checkout', cookie(req, 'jz-checkout'));
    let payment = id ? await existingPayment(id) : null;
    if (learner && (!payment || payment.scope !== 'course' || payment.learnerId !== learner.id || payment.courseId !== course.id)) {
      payment = Object.values(await purchases.read()).filter(item => item.scope === 'course' && item.learnerId === learner.id &&
        item.courseId === course.id && item.sessionId).sort((a, b) => b.createdAt - a.createdAt)[0];
    }
    if (!payment || payment.courseId !== course.id || !payment.sessionId || (learner
      ? payment.scope !== 'course' || payment.learnerId !== learner.id
      : payment.scope === 'course' || payment.lessonId !== lesson.id)) return false;
    if (payment.status !== 'paid') payment = await settle(await stripe('checkout/sessions/' + encodeURIComponent(payment.sessionId)));
    if (!payment) return false;
    if (!learner) rememberLesson(req, res, course, lesson, accessCode(payment));
    await deliverAccess(payment);
    return true;
  }

  async function webhook(raw, signature) {
    const fields = String(signature || '').split(',');
    const timestamp = fields.find(field => field.startsWith('t='))?.slice(2);
    if (!/^\d+$/.test(timestamp || '') || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
    const expected = crypto.createHmac('sha256', env.STRIPE_WEBHOOK_SECRET).update(timestamp + '.').update(raw).digest('hex');
    if (!fields.some(field => field.startsWith('v1=') && equalHex(expected, field.slice(3)))) return false;
    let event;
    try { event = JSON.parse(raw.toString('utf8')); } catch { return false; }
    if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) return true;
    const session = event.data?.object;
    if (session?.metadata?.jzLesson !== '1' || session.payment_status !== 'paid') return true;
    const payment = await settle(session);
    return Boolean(payment && await deliverAccess(payment));
  }

  async function paidCheckouts() {
    return Object.values(await purchases.read()).filter(payment => payment.source === 'stripe' && payment.status === 'paid')
      .map(payment => ({
        id: payment.id, courseId: payment.courseId, courseTitle: payment.courseTitle || 'Academy course',
        scope: payment.scope, learnerId: payment.learnerId, lessonId: payment.lessonId, lessonTitle: payment.title, email: payment.email, name: payment.learnerName || payment.email,
        price: payment.amount / 100, source: 'stripe', status: 'paid', createdAt: payment.paidAt
      }));
  }

  return {
    alert, emailEnabled, stripeEnabled, orderPath, orderEmail, readOrderId, confirmManual, hasAccess, lessonAccess,
    rememberLesson, startCheckout, returnFromCheckout, webhook, paidCheckouts, paidCoursePayments, courseAccess, legacyCourseAccess,
    startCourseCheckout: (req, res, course, learner) => startCheckout(req, res, course, null, learner.email, learner),
    returnFromCourseCheckout: (req, res, course, learner) => returnFromCheckout(req, res, course, null, learner)
  };
};

module.exports.validEmail = validEmail;
module.exports.jsonStore = jsonStore;
