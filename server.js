const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { hashPassword, seedOwner, OwnerSeedConfigurationError } = require('./owner-account');

const ROOT = __dirname;
const DATA = path.join(ROOT, 'data');
const PRODUCTS_FILE = path.join(DATA, 'products.json');
const ORDERS_FILE = path.join(DATA, 'orders.json');
const ORDER_JOURNAL = path.join(DATA, 'market-order-journal.json');
const USERS_FILE = path.join(DATA, 'users.json');
const STREAMS_FILE = path.join(DATA, 'streams.json');
const PORTFOLIO_MEDIA = path.join(DATA, 'portfolio-media');
const ACADEMY_VIDEOS = path.join(DATA, 'academy-videos');
const ACADEMY_REQUESTS = path.join(DATA, 'academy-purchase-requests.json');
const NEWSLETTER_FILE = path.join(DATA, 'newsletter.json');
const ADMIN_SECTION_REDIRECTS = new Map([
  ['/portfolio-admin.html', 'portfolio'],
  ['/academy-admin.html', 'academy'],
  ['/operations.html', 'operations'],
  ['/team.html', 'team']
]);
const PORTFOLIO_CARDS = [
  { id: 'content-creator', title: 'Content Creator', section: 'What I do' },
  { id: 'gamer', title: 'Gamer', section: 'What I do' },
  { id: 'web-developer', title: 'Web Developer', section: 'What I do' },
  { id: 'photographer', title: 'Photographer', section: 'What I do' },
  { id: 'the-next-level', title: 'The Next Level', section: 'Selected work' },
  { id: 'focus-and-ambition', title: 'Focus & Ambition', section: 'Selected work', image: 'assets/johnson-zoglo-portrait.png', alt: 'Johnson Zoglo at his desk' },
  { id: 'strong-tower', title: 'Strong Tower', section: 'Selected work' }
];
const portfolioTypes = {
  'image/jpeg': { extension: '.jpg', limit: 5_000_000 },
  'image/png': { extension: '.png', limit: 5_000_000 },
  'image/webp': { extension: '.webp', limit: 5_000_000 },
  'video/mp4': { extension: '.mp4', limit: 100_000_000 },
  'video/webm': { extension: '.webm', limit: 100_000_000 }
};
const UPLOADS = path.join(ROOT, 'assets', 'uploads');
const PORT = Number(process.env.PORT || (process.env.NODE_ENV === 'production' ? 8000 : 3000));
const HOST = process.env.HOST || '0.0.0.0';
const sessions = new Map();
const loginAttempts = new Map();
const checkoutAttempts = new Map();
const learnerAttempts = new Map();
const newsletterAttempts = new Map();
let writeQueue = Promise.resolve();
let academyRequestQueue = Promise.resolve();
let orderQueue = Promise.resolve();

fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(UPLOADS, { recursive: true });
fs.mkdirSync(PORTFOLIO_MEDIA, { recursive: true });
fs.mkdirSync(ACADEMY_VIDEOS, { recursive: true });
const business = require('./business')(ROOT);
const academy = require('./academy-store')(path.join(DATA, 'academy.json'));
const projectFor = require('./academy-project-data');
const createLearnerStore = require('./academy-learner-store');
const learners = createLearnerStore(path.join(DATA, 'academy-learners.json'));
const verifyPassword=(password,stored)=>{try{const[salt,hash]=stored.split(':'),actual=crypto.scryptSync(password,salt,64),expected=Buffer.from(hash,'hex');return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected)}catch{return false}};
try {
  if (seedOwner(USERS_FILE, { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })) {
    console.log('Initial owner account created.');
  }
} catch (error) {
  if (!(error instanceof OwnerSeedConfigurationError)) throw error;
  console.error(`Owner setup skipped: ${error.message} Correct the deployment environment or run npm run seed:admin.`);
}
if(!fs.existsSync(STREAMS_FILE))fs.writeFileSync(STREAMS_FILE,'[]');

const mime = { '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp','.mp4':'video/mp4','.webm':'video/webm','.ogg':'video/ogg','.ogv':'video/ogg','.mov':'video/quicktime','.ico':'image/x-icon' };
const readJson = (file, fallback=[]) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };
const writeJson = (file, value) => {
  const task = writeQueue.then(async () => {
    const temporary = `${file}.tmp`;
    try {
      const privateData = [USERS_FILE, ORDERS_FILE, ORDER_JOURNAL, NEWSLETTER_FILE].includes(file);
      await fs.promises.writeFile(temporary, JSON.stringify(value, null, 2), { mode: privateData ? 0o600 : 0o666 });
      await fs.promises.rename(temporary, file);
    } finally {
      await fs.promises.rm(temporary, { force: true });
    }
  });
  writeQueue = task.catch(() => {});
  return task;
};
const json = (res, status, body) => { const data=Buffer.from(JSON.stringify(body)); res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Content-Length':data.length,'Cache-Control':'no-store'}); res.end(data); };
async function rawBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw new Error('Request too large');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
const body = async (req, limit = 8_000_000) => {
  const raw = await rawBody(req, limit);
  try { return JSON.parse(raw.toString('utf8') || '{}'); }
  catch { throw new Error('Invalid JSON'); }
};
const clean = (value, max=200) => String(value || '').trim().slice(0,max);
const money = value => Math.round(Number(value) * 100) / 100;
const authorized = req => { const token=(req.headers.authorization||'').replace('Bearer ',''); const session=sessions.get(token); return session && session.expiry>Date.now()?session:null; };
const customerWorkflows = require('./customer-workflows');
const { validEmail } = customerWorkflows;
const workflows = customerWorkflows(DATA);
const support = require('./support-store')(path.join(DATA, 'support.json'), {
  json, body, onNewChat: id => workflows.alert('chat-' + id, 'New JZ Support conversation', 'support')
});
const newsletter = require('./newsletter-store')({
  read() {
    try {
      return JSON.parse(fs.readFileSync(NEWSLETTER_FILE, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  },
  write: entries => writeJson(NEWSLETTER_FILE, entries),
  validEmail
});
const services = new Map([
  ['web', 'Website design and development'],
  ['photo', 'Photography'],
  ['content', 'Content production'],
  ['other', 'Something else']
]);

function listedProduct(id) {
  return readJson(PRODUCTS_FILE).find(product => product.id === id && product.active !== false);
}

const highlightError = 'Enter a highlight title and a start and end time. End must be after start and the clip can be up to three minutes.';

function streamHighlight(data) {
  const title = clean(data.highlightTitle, 100);
  if (!title) return null;
  const start = Number(data.highlightStart);
  const end = Number(data.highlightEnd);
  if (!clean(String(data.highlightStart ?? '')) || !clean(String(data.highlightEnd ?? '')) ||
      !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end - start > 180) return false;
  return { title, start, end };
}

async function siteForm(req, res, url) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    return json(res, 415, { error: 'Send this form from its page.' });
  }
  let input;
  try {
    input = await body(req, 12_000);
  } catch (error) {
    if (error.message !== 'Invalid JSON') throw error;
    return json(res, 400, { error: 'The form could not be read.' });
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return json(res, 400, { error: 'Invalid form.' });
  if (url.pathname.startsWith('/api/newsletter/')) {
    if (!allowAttempts(req, newsletterAttempts)) return json(res, 429, { error: 'Too many attempts. Try again in a minute.' });
    const result = await (url.pathname.endsWith('/subscribe') ? newsletter.subscribe(input) : newsletter.manage(input));
    return json(res, result.status, result.value);
  }
  const name = clean(input.name, 80);
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  const details = clean(input.message, 1500);
  if (!name || !validEmail(email)) return json(res, 400, { error: 'Enter your name and a valid email address.' });
  let message;
  if (input.kind === 'vehicle') {
    const product = listedProduct(clean(input.productId, 120));
    if (!product || product.category !== 'cars' || product.stock <= 0) {
      return json(res, 404, { error: 'This vehicle is no longer available for viewings.' });
    }
    const preferredDate = clean(input.preferredDate, 10);
    if (preferredDate && !/^\d{4}-\d{2}-\d{2}$/.test(preferredDate)) {
      return json(res, 400, { error: 'Choose a valid viewing date.' });
    }
    const phone = clean(input.phone, 40);
    message = ['Vehicle viewing request', product.name + ' (' + product.id + ')',
      preferredDate && 'Preferred date: ' + preferredDate, phone && 'Phone: ' + phone, details].filter(Boolean).join('\n');
  } else if (input.kind === 'project' && services.has(input.service) && details) {
    const budget = clean(input.budget, 80);
    const timeline = clean(input.timeline, 80);
    message = ['Project inquiry', services.get(input.service), budget && 'Budget: ' + budget,
      timeline && 'Timeline: ' + timeline, details].filter(Boolean).join('\n');
  } else {
    return json(res, 400, { error: 'Choose a service and tell me about your project.' });
  }
  const result = await support.createInquiry(req, {
    name, email, message, messageId: clean(input.messageId, 36), channel: input.kind
  });
  return json(res, result.status, result.value);
}

function allowAttempts(req, attempts = checkoutAttempts) {
  const now = Date.now();
  for (const [peer, entry] of attempts) {
    if (entry.expires <= now) attempts.delete(peer);
  }
  const peer = req.socket.remoteAddress;
  const entry = attempts.get(peer) || { count: 0, expires: now + 60_000 };
  if (entry.count >= 30) return false;
  entry.count += 1;
  attempts.set(peer, entry);
  return true;
}

function changeOrders(edit) {
  const operation = orderQueue.then(async () => {
    await recoverOrder();
    return edit();
  });
  orderQueue = operation.catch(() => {});
  return operation;
}

async function recoverOrder() {
  let pending;
  try {
    pending = JSON.parse(await fs.promises.readFile(ORDER_JOURNAL, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  if (!Array.isArray(pending?.products) || !Array.isArray(pending?.orders)) throw new Error('The Market order journal is invalid.');
  await writeJson(PRODUCTS_FILE, pending.products);
  await writeJson(ORDERS_FILE, pending.orders);
  await fs.promises.rm(ORDER_JOURNAL, { force: true });
}

async function saveOrderInventory(products, orders) {
  await writeJson(ORDER_JOURNAL, { products, orders });
  await recoverOrder();
}

async function orderReceipt(res, order, status) {
  const trackingPath = workflows.orderPath(order);
  await workflows.alert('order-' + order.id, 'New JZ Market order ' + order.number, 'orders');
  const emailQueued = await workflows.orderEmail(order);
  return json(res, status, { orderNumber: order.number, total: order.total, status: order.status, trackingPath, emailQueued });
}

function portfolioMediaFile(id) {
  return path.join(PORTFOLIO_MEDIA, `${id}.json`);
}

function listPortfolioMedia() {
  return PORTFOLIO_CARDS.map(card => ({
    image: '', video: '', alt: '', ...card, ...readJson(portfolioMediaFile(card.id), {})
  }));
}

function safePortfolioSource(value, kind) {
  if (typeof value !== 'string' || value.length > 2000) return null;
  const source = value.trim();
  if (!source) return '';
  const localFile = /^\/?assets\/(?:[\w.-]+\/)*[\w.-]+$/.test(source);
  const extensions = kind === 'image' ? /\.(?:png|jpe?g|webp)$/i : /\.(?:mp4|webm)$/i;
  if (localFile && extensions.test(source) && !source.split('/').includes('..')) return source.replace(/^\//, '');
  try {
    const url = new URL(source);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

async function writeUpload(req, destination, limit) {
  if (Number(req.headers['content-length']) > limit) return null;
  const temporary = `${destination}.upload`;
  let size = 0;
  let handle;
  try {
    handle = await fs.promises.open(temporary, 'wx');
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > limit) return null;
      await handle.write(chunk);
    }
    if (!size) return 0;
    await handle.close();
    handle = null;
    await fs.promises.rename(temporary, destination);
    return size;
  } finally {
    if (handle) await handle.close();
    await fs.promises.rm(temporary, { force: true });
  }
}

function academyCourseView(course, admin = false, accessible = false) {
  return {
    id: course.id, title: course.title, topic: course.topic, description: course.description,
    published: course.published, access: course.access, price: course.price,
    ...(!admin && { accessible }),
    ...(!admin && accessible && { project: projectFor(course) }),
    lessons: course.lessons.map(({ accessHashes, video, content, ...lesson }) => {
      if (admin) return { id: lesson.id, title: lesson.title, duration: lesson.duration, video, content };
      return {
        id: lesson.id, title: lesson.title, duration: lesson.duration,
        access: course.access, price: course.price,
        hasVideo: Boolean(video),
        ...(accessible ? { content } : {})
      };
    })
  };
}

async function academyLearnerDirectory() {
  const [accounts, courses, payments] = await Promise.all([learners.listForAdmin(), academy.list(), workflows.paidCoursePayments()]);
  const paidByLearner = new Map();
  for (const payment of payments) {
    if (!paidByLearner.has(payment.learnerId)) paidByLearner.set(payment.learnerId, new Map());
    paidByLearner.get(payment.learnerId).set(payment.courseId, payment);
  }
  return accounts.map(({ id, name, email, createdAt, legacyCourses, learning }) => ({
    id, name, email, createdAt,
    courses: courses.map(course => {
      const state = learning[course.id];
      const payment = paidByLearner.get(id)?.get(course.id);
      const legacy = legacyCourses.includes(course.id);
      const completed = course.lessons.filter(lesson => state?.completed.includes(lesson.id)).length;
      const started = completed > 0 || course.lessons.some(lesson => lesson.id === state?.lastLesson);
      return {
        id: course.id, title: course.title, access: course.access, published: course.published, price: course.price,
        accessible: course.access === 'free' || Boolean(payment) || legacy,
        paymentSource: payment?.source || (legacy ? 'legacy' : null),
        started, completed, lessonCount: course.lessons.length
      };
    })
  }));
}

const learnerCookieName = 'jz-academy-session';
function learnerToken(req) {
  return (req.headers.cookie || '').split(';').map(part => part.trim())
    .find(part => part.startsWith(learnerCookieName + '='))?.slice(learnerCookieName.length + 1) || '';
}
function setLearnerCookie(req, res, token, age = createLearnerStore.sessionAge) {
  const secure = process.env.NODE_ENV === 'production' || req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
  res.appendHeader('Set-Cookie', `${learnerCookieName}=${token}; Path=/api/academy/; Max-Age=${age}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`);
}

function learnerMutationAllowed(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return false;
  if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) return false;
  if (!req.headers.origin) return true;
  try {
    return new URL(req.headers.origin).host === req.headers.host || new URL(req.headers.origin).origin === process.env.PUBLIC_BASE_URL?.replace(/\/$/, '');
  } catch { return false; }
}

async function learnerAccountRoute(req, res, url) {
  const token = learnerToken(req);
  if (req.method === 'GET' && url.pathname === '/api/academy/account') {
    return json(res, 200, createLearnerStore.profile(await learners.accountFor(token)));
  }
  if (req.method !== 'POST' || !learnerMutationAllowed(req)) return json(res, 403, { error: 'Open the Academy to use your account.' });
  if (url.pathname === '/api/academy/logout') {
    await learners.logout(token);
    setLearnerCookie(req, res, '', 0);
    return json(res, 200, { learner: null, learning: {} });
  }
  if (!allowAttempts(req, learnerAttempts)) return json(res, 429, { error: 'Too many attempts. Please try again in a minute.' });
  let input;
  try { input = await body(req, 10000); } catch (error) {
    if (error.message !== 'Invalid JSON') throw error;
    return json(res, 400, { error: 'Enter your account information.' });
  }
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = typeof input?.password === 'string' ? input.password : '';
  if (!validEmail(email) || password.length < 12 || password.length > 200) {
    return json(res, 400, { error: 'Enter a valid email and a password of 12 to 200 characters.' });
  }
  let result;
  if (url.pathname === '/api/academy/register') {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 100) return json(res, 400, { error: 'Enter your full name.' });
    result = await learners.register({ name, email, password }, token);
    if (result.duplicate) return json(res, 409, { error: 'An account already uses this email. Please sign in.' });
  } else {
    result = await learners.login(email, password, token);
    if (!result) return json(res, 401, { error: 'Incorrect email or password.' });
  }
  setLearnerCookie(req, res, result.token);
  return json(res, 200, createLearnerStore.profile(result.account));
}

async function readAcademyRequests() {
  try {
    return JSON.parse(await fs.promises.readFile(ACADEMY_REQUESTS, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function academyCourseAction(req, res, course, action, learner, lesson = null) {
  if (!learner) return json(res, 401, { error: 'Sign in to your Academy account to continue.' });
  const accessible = await workflows.courseAccess(learner, course);
  const accessResponse = (granted, extra = {}) => ({
    granted, checkout: workflows.stripeEnabled, course: academyCourseView(course, false, granted),
    ...(granted && lesson && { content: lesson.content }), ...extra
  });
  if (req.method === 'GET' && action === 'access') {
    const pending = !accessible && (await readAcademyRequests()).some(item => item.scope === 'course' &&
      item.courseId === course.id && item.learnerId === learner.id && item.status === 'pending');
    return json(res, 200, accessResponse(accessible, { pending }));
  }
  if (!learnerMutationAllowed(req)) return json(res, 403, { error: 'Open the Academy to continue.' });
  if (req.method === 'PUT' && action === 'progress') {
    if (!accessible) return json(res, 403, { error: 'Unlock this course before saving progress.' });
    const input = await body(req, 200000);
    const progress = await learners.saveProgress(learner.id, course, input);
    return json(res, 200, { progress });
  }
  if (req.method !== 'POST') return json(res, 404, { error: 'Academy route not found.' });
  if (action === 'purchase-request') {
    if (accessible) return json(res, 200, accessResponse(true, { accepted: true }));
    const created = await changeAcademyRequests(requests => {
      const existing = requests.find(item => item.scope === 'course' && item.learnerId === learner.id &&
        item.courseId === course.id && item.status === 'pending');
      if (existing) return { changed: false };
      const record = {
        id: crypto.randomUUID(), scope: 'course', learnerId: learner.id, courseId: course.id, courseTitle: course.title,
        price: course.price, name: learner.name, email: learner.email, status: 'pending', createdAt: new Date().toISOString()
      };
      requests.unshift(record);
      return { changed: true, value: record };
    });
    if (created) await workflows.alert('academy-' + created.id, 'New JZ Academy course purchase request', 'academy');
    return json(res, 202, { accepted: true, pending: true });
  }
  if (action === 'checkout' || action === 'payment-return') {
    if (accessible) return json(res, 200, accessResponse(true, { alreadyPaid: true }));
    if (!workflows.stripeEnabled) return json(res, 503, { error: 'Card checkout is unavailable. You can request payment details.' });
    if (!allowAttempts(req)) return json(res, 429, { error: 'Please wait a minute and try again.' });
    try {
      if (action === 'checkout') return json(res, 200, await workflows.startCourseCheckout(req, res, course, learner));
      const granted = await workflows.returnFromCourseCheckout(req, res, course, learner);
      return json(res, 200, accessResponse(granted));
    } catch (error) {
      console.error('Academy course payment error:', error.message);
      return json(res, 502, { error: 'Could not complete the payment check. Please try again.' });
    }
  }
  if (action === 'unlock') {
    const input = await body(req, 10000);
    const code = typeof input?.code === 'string' ? input.code.trim() : '';
    if (!allowAttempts(req)) return json(res, 429, { error: 'Please wait a minute and try again.' });
    if (accessible) return json(res, 200, accessResponse(true));
    if (!await workflows.legacyCourseAccess(code, course, learner) || !await learners.redeem(learner.id, course.id, code)) {
      return json(res, 403, { error: 'This access code is invalid or has already been redeemed.' });
    }
    return json(res, 200, accessResponse(true));
  }
  return json(res, 404, { error: 'Academy route not found.' });
}

function changeAcademyRequests(change) {
  const operation = academyRequestQueue.then(async () => {
    const requests = await readAcademyRequests();
    const result = change(requests);
    if (result.changed) {
      const temporary = `${ACADEMY_REQUESTS}.tmp`;
      try {
        await fs.promises.writeFile(temporary, JSON.stringify(requests, null, 2), { mode: 0o600 });
        await fs.promises.rename(temporary, ACADEMY_REQUESTS);
      } finally {
        await fs.promises.rm(temporary, { force: true });
      }
    }
    return result.value;
  });
  academyRequestQueue = operation.catch(() => {});
  return operation;
}

function academyVideoPath(name) {
  if (!/^[a-z0-9-]+\.(mp4|webm)$/i.test(name || '')) return '';
  const upload = path.join(ACADEMY_VIDEOS, name);
  return fs.existsSync(upload) ? upload : path.join(ROOT, 'academy-videos', name);
}

async function api(req,res,url) {
  if (req.method === 'GET' && url.pathname === '/api/health') {
    return json(res, 200, { status: 'ok' });
  }
  if (url.pathname === '/api/support/chat') return support.customerChat(req, res);
  if (url.pathname === '/api/support/updates') return support.updates(req, res);
  if (req.method === 'POST' && ['/api/inquiries', '/api/newsletter/subscribe', '/api/newsletter/manage'].includes(url.pathname)) {
    return siteForm(req, res, url);
  }
  if (req.method === 'POST' && url.pathname === '/api/academy/stripe-webhook' && workflows.stripeEnabled) {
    const accepted = await workflows.webhook(await rawBody(req, 512_000), req.headers['stripe-signature']);
    return json(res, accepted ? 200 : 400, { accepted });
  }
  if (req.method==='POST' && url.pathname==='/api/admin/login') {
    const ip = req.socket.remoteAddress || 'local';
    const now = Date.now();
    const previousAttempt = loginAttempts.get(ip);
    const attempt = previousAttempt?.until > now ? previousAttempt : { count: 0, until: now + 15 * 60 * 1000 };
    if (attempt.count >= 5) {
      const remaining = Math.ceil((attempt.until - now) / 1000);
      res.setHeader('Retry-After', String(remaining));
      const minutes = Math.ceil(remaining / 60);
      return json(res, 429, { error: `Too many attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.` });
    }
    const data = await body(req, 10000);
    const identifier = clean(data.email || data.username || 'owner', 254).toLowerCase();
    const user = readJson(USERS_FILE).find(account =>
      account.active !== false && (account.email || account.username) === identifier
    );
    const password = typeof data.password === 'string' ? data.password : '';
    const valid = user && (user.email
      ? password.length <= 200 && verifyPassword(password, user.passwordHash)
      : verifyPassword(clean(password, 200), user.passwordHash));
    if (!valid) {
      loginAttempts.set(ip, { count: attempt.count + 1, until: attempt.until });
      return json(res, 401, { error: 'Incorrect email, username, or password' });
    }
    loginAttempts.delete(ip);
    const token=crypto.randomBytes(24).toString('hex');sessions.set(token,{expiry:Date.now()+8*60*60*1000,user:{id:user.id,username:user.username,name:user.name,role:user.role}});business.audit('auth.login',user.username,user.username);return json(res,200,{token,expiresIn:28800,user:{name:user.name,username:user.username,role:user.role}});
  }
  if (req.method==='GET' && url.pathname==='/api/products') {
    return json(res,200,readJson(PRODUCTS_FILE).filter(product=>product.active!==false));
  }
  if (req.method === 'GET' && url.pathname === '/api/product') {
    const product = listedProduct(url.searchParams.get('id'));
    return product ? json(res, 200, product) : json(res, 404, { error: 'This listing is unavailable.' });
  }
  if (req.method==='GET' && url.pathname==='/api/store-settings') {
    const settings=business.read('settings',business.defaults); return json(res,200,{currency:settings.currency,taxRate:settings.taxRate,deliveryZones:settings.deliveryZones,contactEmail:settings.contactEmail,contactPhone:settings.contactPhone});
  }
  if (req.method === 'GET' && url.pathname === '/api/services') {
    const { servicePrices = {} } = business.read('settings', business.defaults);
    return json(res, 200, { servicePrices });
  }
  if (req.method==='GET' && url.pathname==='/api/streams') {
    return json(res,200,readJson(STREAMS_FILE).filter(stream=>stream.published!==false).sort((a,b)=>(Number(b.featured)-Number(a.featured))||String(b.date).localeCompare(String(a.date))));
  }
  if (['/api/academy/account', '/api/academy/register', '/api/academy/login', '/api/academy/logout'].includes(url.pathname)) {
    return learnerAccountRoute(req, res, url);
  }
  if (req.method === 'GET' && url.pathname === '/api/academy/courses') {
    const learner = await learners.accountFor(learnerToken(req));
    const courses = (await academy.list()).filter(course => course.published);
    return json(res, 200, await Promise.all(courses.map(async course => academyCourseView(course, false, await workflows.courseAccess(learner, course)))));
  }
  const courseRoute = url.pathname.match(/^\/api\/academy\/courses\/([\w-]+)\/(purchase-request|checkout|payment-return|access|unlock|progress)$/);
  if (courseRoute) {
    const [, courseId, action] = courseRoute;
    const course = (await academy.list()).find(item => item.id === courseId && item.published);
    if (!course) return json(res, 404, { error: 'Course not found.' });
    return academyCourseAction(req, res, course, action, await learners.accountFor(learnerToken(req)));
  }
  const lessonRoute = url.pathname.match(/^\/api\/academy\/courses\/([\w-]+)\/lessons\/([\w-]+)\/(purchase-request|checkout|payment-return|access|unlock|video)$/);
  if (lessonRoute) {
    const [, courseId, lessonId, action] = lessonRoute;
    const course = (await academy.list()).find(item => item.id === courseId && item.published);
    const lesson = course?.lessons.find(item => item.id === lessonId);
    if (!lesson) return json(res, 404, { error: 'Lesson not found.' });
    const learner = await learners.accountFor(learnerToken(req));
    if (!learner) return json(res, 401, { error: 'Sign in to your Academy account to access lessons.' });
    if (action === 'video' && ['GET', 'HEAD'].includes(req.method)) {
      if (!await workflows.courseAccess(learner, course)) return json(res, 403, { error: 'This video requires course access.' });
      const file = academyVideoPath(lesson.video);
      if (!file || !fs.existsSync(file)) return json(res, 404, { error: 'No video is available for this lesson.' });
      return serveFile(req, res, file, 'private, no-store');
    }
    return academyCourseAction(req, res, course, action, learner, lesson);
  }
  if (req.method === 'GET' && url.pathname === '/api/portfolio/media') return json(res, 200, listPortfolioMedia());
  if (req.method === 'POST' && url.pathname === '/api/orders/track') {
    const input = await body(req, 2000);
    const orderId = workflows.readOrderId(input?.token);
    const order = orderId && readJson(ORDERS_FILE).find(item => item.id === orderId);
    if (!order) return json(res, 404, { error: 'This tracking link could not be found.' });
    const { number, status, paymentStatus, total, createdAt, deliveryName, items, currency } = order;
    return json(res, 200, {
      number, status, paymentStatus, total, createdAt, deliveryName, currency: currency || 'USD',
      items: items.map(({ name, quantity, subtotal }) => ({ name, quantity, subtotal }))
    });
  }
  if (req.method === 'POST' && url.pathname === '/api/orders') {
    const data = await body(req, 200_000) || {};
    const customer = data.customer || {};
    const requested = Array.isArray(data.items) ? data.items : [];
    const email = typeof customer.email === 'string' ? customer.email.trim() : '';
    if (!clean(customer.name) || !validEmail(email) || !clean(customer.phone) || !clean(customer.address) || !requested.length) {
      return json(res, 400, { error: 'Complete your contact, delivery, and cart information.' });
    }
    const requestId = /^[a-f0-9]{32}$/.test(data.requestId || '') ? data.requestId : '';
    const outcome = await changeOrders(async () => {
      const orders = readJson(ORDERS_FILE);
      const prior = requestId && orders.find(order => order.requestId === requestId && order.customer.email === email);
      if (prior) return { status: 200, order: prior };
      const products = readJson(PRODUCTS_FILE);
      const items = [];
      for (const request of requested) {
        const product = products.find(item => item.id === request?.id && item.active !== false);
        if (!product) return { status: 400, error: 'A product in your cart is no longer available.' };
        const quantity = Math.max(1, Math.min(10, Math.floor(Number(request.quantity)) || 1));
        if (product.stock < quantity) return { status: 409, error: `Only ${product.stock} ${product.name} available.` };
        product.stock -= quantity;
        items.push({
          id: product.id, name: product.name, category: product.category, price: product.price,
          quantity, subtotal: money(product.price * quantity)
        });
      }
      const createdAt = new Date().toISOString();
      const order = {
        id: crypto.randomUUID(), requestId, createdAt, status: 'new', paymentStatus: 'pending',
        number: `JZ-${createdAt.slice(2, 10).replaceAll('-', '')}-${String(orders.length + 1).padStart(4, '0')}`,
        paymentMethod: data.paymentMethod === 'bank' ? 'bank' : 'cash',
        currency: business.read('settings', business.defaults).currency || 'USD',
        customer: { name: clean(customer.name, 100), email, phone: clean(customer.phone, 40),
          address: clean(customer.address, 500), note: clean(customer.note, 500) },
        items, ...business.price(items, data.discountCode, data.deliveryZone)
      };
      orders.push(order);
      await saveOrderInventory(products, orders);
      business.audit('order.created', order.number, 'customer');
      return { status: 201, order };
    });
    return outcome.order ? orderReceipt(res, outcome.order, outcome.status) : json(res, outcome.status, { error: outcome.error });
  }
  if (!url.pathname.startsWith('/api/admin/')) return json(res,404,{error:'API route not found'});
  const session=authorized(req);if (!session) return json(res,401,{error:'Please sign in again.'});
  if (req.method === 'GET' && url.pathname === '/api/admin/session') {
    return json(res, 200, { user: session.user });
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/logout') {
    sessions.delete((req.headers.authorization || '').replace('Bearer ', ''));
    return json(res, 200, { ok: true });
  }
  if (req.method === 'GET' && url.pathname === '/api/admin/newsletter') {
    if (session.user.role !== 'owner') return json(res, 403, { error: 'Subscriber access requires the owner account.' });
    return json(res, 200, newsletter.list());
  }
  const supportRoute = url.pathname.match(/^\/api\/admin\/support\/(conversations|updates)(?:\/([a-f0-9-]{36}))?$/);
  if (req.method === 'GET' && url.pathname === '/api/admin/alerts') {
    const canManageAcademy = ['owner', 'manager'].includes(session.user.role);
    return json(res, 200, {
      chats: await support.pendingCount(),
      orders: readJson(ORDERS_FILE).filter(order => order.status === 'new').length,
      lessons: canManageAcademy ? (await readAcademyRequests()).filter(request => request.status === 'pending').length : null
    });
  }
  if (supportRoute) {
    const [, section, id] = supportRoute;
    if (section === 'conversations') return support.inbox(req, res, id, session.user);
    if (!['owner', 'manager'].includes(session.user.role)) {
      return json(res, 403, { error: 'Publishing updates requires owner or manager access.' });
    }
    return support.updates(req, res, id, session.user);
  }
  if (url.pathname.startsWith('/api/admin/portfolio/')) {
    if (!['owner', 'manager'].includes(session.user.role)) return json(res, 403, { error: 'Portfolio editing requires owner or manager access.' });
    if (req.method === 'GET' && url.pathname === '/api/admin/portfolio/media') return json(res, 200, listPortfolioMedia());
    if (req.method === 'POST' && url.pathname === '/api/admin/portfolio/upload') {
      const mediaType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const type = Object.hasOwn(portfolioTypes, mediaType) ? portfolioTypes[mediaType] : null;
      if (!type) return json(res, 415, { error: 'Choose a JPG, PNG, WebP, MP4, or WebM file.' });
      const name = `portfolio-${crypto.randomUUID()}${type.extension}`;
      const size = await writeUpload(req, path.join(UPLOADS, name), type.limit);
      if (size === null) return json(res, 413, { error: `File must be at most ${type.limit / 1_000_000} MB.` });
      if (size === 0) return json(res, 400, { error: 'The selected file is empty.' });
      return json(res, 201, { url: `assets/uploads/${name}` });
    }
    const id = url.pathname.match(/^\/api\/admin\/portfolio\/media\/([a-z-]+)$/)?.[1];
    const card = PORTFOLIO_CARDS.find(item => item.id === id);
    if (req.method === 'PUT' && card) {
      const data = await body(req, 15000);
      const image = safePortfolioSource(data?.image, 'image');
      const video = safePortfolioSource(data?.video, 'video');
      if (image === null || video === null) return json(res, 400, { error: 'Use an uploaded file or a direct HTTPS media link.' });
      const media = { image, video, alt: clean(data.alt, 180) };
      await writeJson(portfolioMediaFile(id), media);
      return json(res, 200, { ...card, ...media });
    }
    return json(res, 404, { error: 'Portfolio route not found.' });
  }
  if (url.pathname.startsWith('/api/admin/academy/')) {
    if (!['owner', 'manager'].includes(session.user.role)) return json(res, 403, { error: 'Academy editing requires owner or manager access.' });
    if (req.method === 'GET' && url.pathname === '/api/admin/academy/learners') return json(res, 200, await academyLearnerDirectory());
    if (req.method === 'GET' && url.pathname === '/api/admin/academy/purchase-requests') {
      const requests = [...await readAcademyRequests(), ...await workflows.paidCheckouts()];
      return json(res, 200, requests.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    }
    const manualPayment = url.pathname.match(/^\/api\/admin\/academy\/purchase-requests\/([a-f0-9-]{36})\/confirm-payment$/)?.[1];
    if (req.method === 'POST' && manualPayment) {
      const request = (await readAcademyRequests()).find(item => item.id === manualPayment);
      if (!request) return json(res, 404, { error: 'Purchase request not found.' });
      const course = (await academy.list()).find(item => item.id === request.courseId);
      if (!course?.published || course.access !== 'paid' || (request.scope !== 'course' && !course.lessons.some(lesson => lesson.id === request.lessonId))) {
        return json(res, 409, { error: 'Publish the paid course before confirming payment.' });
      }
      const confirmation = await workflows.confirmManual(request);
      await changeAcademyRequests(requests => {
        const item = requests.find(entry => entry.id === manualPayment);
        if (!item || item.status === 'paid') return { changed: false };
        item.status = 'paid';
        return { changed: true };
      });
      return json(res, 200, confirmation);
    }
    const purchaseRequest = url.pathname.match(/^\/api\/admin\/academy\/purchase-requests\/([a-f0-9-]+)$/)?.[1];
    if (req.method === 'PATCH' && purchaseRequest) {
      const record = await changeAcademyRequests(requests => {
        const item = requests.find(request => request.id === purchaseRequest);
        if (!item || item.status !== 'pending') return { changed: false, value: item };
        item.status = 'handled';
        return { changed: true, value: item };
      });
      return record ? json(res, 200, record) : json(res, 404, { error: 'Purchase request not found.' });
    }
    const collection = url.pathname === '/api/admin/academy/courses';
    if (collection && req.method === 'GET') return json(res, 200, (await academy.list()).map(course => academyCourseView(course, true)));
    if (req.method === 'POST' && url.pathname === '/api/admin/academy/videos') {
      const type = String(req.headers['content-type'] || '').split(';')[0].trim();
      const extension = type === 'video/mp4' ? 'mp4' : type === 'video/webm' ? 'webm' : '';
      if (!extension) return json(res, 415, { error: 'Choose an MP4 or WebM lesson video.' });
      const name = `lesson-${crypto.randomUUID()}.${extension}`;
      const size = await writeUpload(req, path.join(ACADEMY_VIDEOS, name), 100_000_000);
      if (size === null) return json(res, 413, { error: 'Lesson videos must be at most 100 MB.' });
      if (!size) return json(res, 400, { error: 'The selected video is empty.' });
      return json(res, 201, { video: name });
    }
    const codeRoute = url.pathname.match(/^\/api\/admin\/academy\/courses\/([\w-]+)\/lessons\/([\w-]+)\/access-code$/);
    if (req.method === 'POST' && codeRoute) {
      const issued = await academy.issueCode(codeRoute[1], codeRoute[2]);
      return issued ? json(res, 201, issued) : json(res, 404, { error: 'Save the lesson as paid before creating an access code.' });
    }
    const courseId = url.pathname.match(/^\/api\/admin\/academy\/courses\/([\w-]+)$/)?.[1];
    if ((collection && req.method === 'POST') || (courseId && req.method === 'PUT')) {
      try {
        const input = await body(req, 1_500_000);
        if (Array.isArray(input?.lessons) && input.lessons.some(lesson => lesson?.video && !fs.existsSync(academyVideoPath(lesson.video)))) {
          return json(res, 400, { error: 'One of the lesson videos could not be found. Upload it again before saving.' });
        }
        const course = await academy.save(input, courseId);
        if (!course) return json(res, 404, { error: 'Course not found.' });
        return json(res, courseId ? 200 : 201, academyCourseView(course, true));
      } catch (error) {
        if (error.code) throw error;
        return json(res, 400, { error: error.message });
      }
    }
    return json(res, 404, { error: 'Academy route not found.' });
  }
  if (req.method==='GET' && url.pathname==='/api/admin/products') return json(res,200,readJson(PRODUCTS_FILE));
  if (req.method==='GET' && url.pathname==='/api/admin/streams') return json(res,200,readJson(STREAMS_FILE).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))));
  if(req.method==='POST' && url.pathname==='/api/admin/streams') {
    const videoTypes={'video/mp4':'.mp4','video/webm':'.webm','video/ogg':'.ogv','video/quicktime':'.mov'},type=String(req.headers['content-type']||'').split(';')[0],extension=videoTypes[type];
    if(!extension)return json(res,415,{error:'Choose an MP4, WebM, OGG, or MOV video.'});
    const title=clean(url.searchParams.get('title'),80),game=clean(url.searchParams.get('game'),50),date=clean(url.searchParams.get('date'),20);
    if(!title||!game||!/^\d{4}-\d{2}-\d{2}$/.test(date))return json(res,400,{error:'Title, category, and a valid date are required.'});
    const highlight = streamHighlight(Object.fromEntries(url.searchParams));
    if (highlight === false) return json(res, 400, { error: highlightError });
    const id=crypto.randomUUID(),name=`stream-${id}${extension}`;
    const size=await writeUpload(req,path.join(UPLOADS,name),500_000_000);
    if(size===null)return json(res,413,{error:'Video must be smaller than 500MB.'});
    if(size===0)return json(res,400,{error:'The selected video is empty.'});
    const streams=readJson(STREAMS_FILE),stream={id,title,game,date,src:`assets/uploads/${name}`,size,published:url.searchParams.get('published')!=='false',featured:url.searchParams.get('featured')==='true',createdAt:new Date().toISOString(),...(highlight && { highlight })};if(stream.featured)streams.forEach(item=>item.featured=false);streams.unshift(stream);await writeJson(STREAMS_FILE,streams);business.audit('stream.created',stream.title,session.user.username);return json(res,201,stream);
  }
  const streamMatch=url.pathname.match(/^\/api\/admin\/streams\/([^/]+)$/);
  if(streamMatch&&req.method==='PATCH') { const data=await body(req,50000); if(!data||typeof data!=='object'||Array.isArray(data))return json(res,400,{error:'Invalid replay.'}); const streams=readJson(STREAMS_FILE),stream=streams.find(item=>item.id===decodeURIComponent(streamMatch[1]));if(!stream)return json(res,404,{error:'Stream not found'});if(data.highlightTitle !== undefined) { const highlight = streamHighlight(data); if (highlight === false) return json(res, 400, { error: highlightError }); if (highlight) stream.highlight = highlight; else delete stream.highlight; } if(data.title!==undefined)stream.title=clean(data.title,80);if(data.game!==undefined)stream.game=clean(data.game,50);if(data.date!==undefined&&/^\d{4}-\d{2}-\d{2}$/.test(data.date))stream.date=data.date;if(typeof data.published==='boolean')stream.published=data.published;if(typeof data.featured==='boolean'){if(data.featured)streams.forEach(item=>item.featured=false);stream.featured=data.featured}await writeJson(STREAMS_FILE,streams);business.audit('stream.updated',stream.title,session.user.username);return json(res,200,stream); }
  if(streamMatch&&req.method==='DELETE') { const streams=readJson(STREAMS_FILE),stream=streams.find(item=>item.id===decodeURIComponent(streamMatch[1]));if(!stream)return json(res,404,{error:'Stream not found'});const file=path.resolve(ROOT,stream.src);if(file.startsWith(UPLOADS+path.sep))await fs.promises.rm(file,{force:true});await writeJson(STREAMS_FILE,streams.filter(item=>item.id!==stream.id));business.audit('stream.deleted',stream.title,session.user.username);return json(res,200,{ok:true}); }
  if (req.method==='POST' && url.pathname==='/api/admin/products') {
    const data=await body(req,200000); if(!clean(data.name)||!clean(data.category)||!(Number(data.price)>=0))return json(res,400,{error:'Name, category, and valid price are required.'});
    const product = await changeOrders(async () => {
      const products = readJson(PRODUCTS_FILE);
      const item = { id: `${clean(data.name,40).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}-${crypto.randomBytes(2).toString('hex')}`, ...normalizeProduct(data) };
      products.unshift(item);
      await writeJson(PRODUCTS_FILE, products);
      return item;
    });
    business.audit('product.created', product.name);
    return json(res, 201, product);
  }
  const productMatch=url.pathname.match(/^\/api\/admin\/products\/([^/]+)$/);
  if (productMatch && ['PUT', 'DELETE'].includes(req.method)) {
    const editing = req.method === 'PUT';
    const data = editing ? await body(req, 200000) : null;
    if (editing && (!data || typeof data !== 'object' || Array.isArray(data))) return json(res, 400, { error: 'Invalid product.' });
    const product = await changeOrders(async () => {
      const products = readJson(PRODUCTS_FILE);
      const index = products.findIndex(item => item.id === decodeURIComponent(productMatch[1]));
      if (index < 0) return null;
      const item = products[index];
      if (editing) products[index] = { ...item, ...normalizeProduct(data) };
      else products.splice(index, 1);
      await writeJson(PRODUCTS_FILE, products);
      return editing ? products[index] : item;
    });
    if (!product) return json(res, 404, { error: 'Product not found.' });
    business.audit(editing ? 'product.updated' : 'product.deleted', product.name);
    return json(res, 200, editing ? product : { ok: true });
  }
  if(req.method==='POST' && url.pathname==='/api/admin/upload') { const data=await body(req); const match=String(data.data||'').match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/); if(!match)return json(res,400,{error:'Choose a PNG, JPEG, or WebP image.'}); const buffer=Buffer.from(match[2],'base64'); if(buffer.length>5_000_000)return json(res,413,{error:'Image must be smaller than 5MB.'}); const extension=match[1]==='image/jpeg'?'.jpg':`.${match[1].split('/')[1]}`; const name=`product-${Date.now()}-${crypto.randomBytes(3).toString('hex')}${extension}`; await fs.promises.writeFile(path.join(UPLOADS,name),buffer); return json(res,201,{url:`assets/uploads/${name}`}); }
  if (req.method === 'GET' && url.pathname === '/api/admin/orders') {
    return json(res, 200, readJson(ORDERS_FILE).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(order => ({ ...order, trackingPath: workflows.orderPath(order) })));
  }
  const orderMatch=url.pathname.match(/^\/api\/admin\/orders\/([^/]+)$/);
  if (orderMatch && req.method === 'PATCH') {
    const data = await body(req, 20000) || {};
    const order = await changeOrders(async () => {
      const orders = readJson(ORDERS_FILE);
      const item = orders.find(entry => entry.id === decodeURIComponent(orderMatch[1]));
      if (!item) return null;
      if (['new', 'confirmed', 'processing', 'ready', 'completed', 'cancelled'].includes(data.status)) item.status = data.status;
      if (['pending', 'paid', 'refunded'].includes(data.paymentStatus)) item.paymentStatus = data.paymentStatus;
      await writeJson(ORDERS_FILE, orders);
      business.audit('order.updated', item.number + ' · ' + item.status + ' · ' + item.paymentStatus);
      return item;
    });
    return order ? json(res, 200, order) : json(res, 404, { error: 'Order not found.' });
  }
  if(req.method==='GET'&&url.pathname==='/api/admin/customers')return json(res,200,business.customers(readJson(ORDERS_FILE)));
  if(req.method==='GET'&&url.pathname==='/api/admin/reports')return json(res,200,business.report(readJson(ORDERS_FILE),readJson(PRODUCTS_FILE)));
  if(req.method==='GET'&&url.pathname==='/api/admin/settings')return json(res,200,business.read('settings',business.defaults));
  if(req.method==='PUT'&&url.pathname==='/api/admin/settings'){const data=await body(req,100000);const settings={...business.defaults,...data,taxRate:Number(data.taxRate)||0,lowStockThreshold:Math.max(0,Number(data.lowStockThreshold)||0),deliveryZones:(data.deliveryZones||[]).map(z=>({id:clean(z.id,30),name:clean(z.name,80),fee:money(z.fee)}))};const prices = data.servicePrices ?? business.read('settings', business.defaults).servicePrices;
    settings.servicePrices = Object.fromEntries(['web', 'photo', 'content'].flatMap(key => {
      const price = Number(prices?.[key]);
      return Number.isFinite(price) && price > 0 ? [[key, money(price)]] : [];
    }));
    business.write('settings',settings);business.audit('settings.updated','Store settings changed');return json(res,200,settings);}
  if(req.method==='GET'&&url.pathname==='/api/admin/discounts')return json(res,200,business.read('discounts'));
  if(req.method==='POST'&&url.pathname==='/api/admin/discounts'){const data=await body(req,50000),discounts=business.read('discounts'),discount={id:crypto.randomUUID(),code:clean(data.code,30).toUpperCase(),type:data.type==='fixed'?'fixed':'percent',value:Math.max(0,Number(data.value)||0),expiresAt:clean(data.expiresAt,30),active:data.active!==false};if(!discount.code)return json(res,400,{error:'Discount code is required'});discounts.unshift(discount);business.write('discounts',discounts);business.audit('discount.created',discount.code);return json(res,201,discount);}
  const discountMatch=url.pathname.match(/^\/api\/admin\/discounts\/([^/]+)$/);if(discountMatch&&req.method==='DELETE'){const discounts=business.read('discounts'),next=discounts.filter(d=>d.id!==decodeURIComponent(discountMatch[1]));business.write('discounts',next);business.audit('discount.deleted',decodeURIComponent(discountMatch[1]));return json(res,200,{ok:true});}
  if(req.method==='GET'&&url.pathname==='/api/admin/audit')return json(res,200,business.read('audit'));
  if(req.method==='GET'&&url.pathname==='/api/admin/backup')return json(res,200,{...business.backup(readJson(PRODUCTS_FILE),readJson(ORDERS_FILE)),users:readJson(USERS_FILE)});
  if(req.method==='POST'&&url.pathname==='/api/admin/restore'){if(session.user.role!=='owner')return json(res,403,{error:'Owner access required'});const data=await body(req,10_000_000);if(!Array.isArray(data.products)||!Array.isArray(data.orders)||!data.settings)return json(res,400,{error:'Invalid backup file'});await changeOrders(()=>saveOrderInventory(data.products,data.orders));if(Array.isArray(data.users)&&data.users.length)await writeJson(USERS_FILE,data.users);business.write('settings',data.settings);business.write('discounts',Array.isArray(data.discounts)?data.discounts:[]);business.write('audit',Array.isArray(data.audit)?data.audit:[]);business.audit('backup.restored',`Restored ${data.products.length} products and ${data.orders.length} orders`,session.user.username);return json(res,200,{ok:true});}
  if(req.method==='GET'&&url.pathname==='/api/admin/users'){if(session.user.role!=='owner')return json(res,403,{error:'Owner access required'});return json(res,200,readJson(USERS_FILE).map(({passwordHash,...user})=>user));}
  if(req.method==='POST'&&url.pathname==='/api/admin/users'){if(session.user.role!=='owner')return json(res,403,{error:'Owner access required'});const data=await body(req,50000),users=readJson(USERS_FILE),username=clean(data.username,50).toLowerCase();if(!username||clean(data.password,200).length<8)return json(res,400,{error:'Username and password of at least 8 characters are required'});if(users.some(u=>u.username===username||u.email===username))return json(res,409,{error:'Username already exists'});const user={id:crypto.randomUUID(),username,name:clean(data.name,100)||username,role:['owner','manager','staff'].includes(data.role)?data.role:'staff',passwordHash:hashPassword(data.password),active:true,createdAt:new Date().toISOString()};users.push(user);await writeJson(USERS_FILE,users);business.audit('user.created',`${user.username} · ${user.role}`,session.user.username);const{passwordHash,...safe}=user;return json(res,201,safe);}
  const userMatch=url.pathname.match(/^\/api\/admin\/users\/([^/]+)$/);if(userMatch&&req.method==='PATCH'){if(session.user.role!=='owner')return json(res,403,{error:'Owner access required'});const data=await body(req,50000),users=readJson(USERS_FILE),user=users.find(u=>u.id===decodeURIComponent(userMatch[1]));if(!user)return json(res,404,{error:'User not found'});if(data.password){if(typeof data.password!=='string'||data.password.length<(user.email?12:8)||data.password.length>200)return json(res,400,{error:user.email?'Password must contain 12 to 200 characters':'Password must contain 8 to 200 characters'});user.passwordHash=hashPassword(data.password)}if(['owner','manager','staff'].includes(data.role))user.role=data.role;if(typeof data.active==='boolean')user.active=data.active;await writeJson(USERS_FILE,users);business.audit('user.updated',user.username,session.user.username);const{passwordHash,...safe}=user;return json(res,200,safe);}
  return json(res,404,{error:'Admin route not found'});
}

function normalizeProduct(data) {
  const category = clean(data.category, 30).toLowerCase();
  const item = {
    name: clean(data.name, 100), category, price: money(data.price), stock: Math.max(0, Math.floor(Number(data.stock) || 0)),
    condition: ['new', 'used', 'refurbished'].includes(data.condition) ? data.condition : 'new',
    description: clean(data.description, 500), image: clean(data.image, 500), active: data.active !== false
  };
  if (data.art !== undefined) item.art = clean(data.art, 40);
  if (Array.isArray(data.images)) {
    item.images = [...new Set(data.images.slice(0, 8).map(value => clean(value, 500)).filter(value =>
      /^(?:https:\/\/|\/?assets\/)/i.test(value) && value !== item.image))];
  }
  if (data.vehicle !== undefined) {
    item.vehicle = category === 'cars' ? {
      year: clean(data.vehicle?.year, 4), mileage: clean(data.vehicle?.mileage, 45), location: clean(data.vehicle?.location, 100)
    } : null;
  }
  return item;
}

const htmlText = value => String(value ?? '').replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function serveProductPage(req, res, url) {
  const product = listedProduct(url.searchParams.get('id'));
  const title = product ? product.name + ' | JZ Market' : 'Listing unavailable | JZ Market';
  const description = (product?.description || 'Browse products at JZ Market.').replace(/[#*_\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
  let origin = url.origin;
  try {
    const publicUrl = new URL(process.env.PUBLIC_BASE_URL || '');
    if (['http:', 'https:'].includes(publicUrl.protocol)) origin = publicUrl.origin;
  } catch {}
  let shareImage = '';
  try {
    const source = product?.image || product?.images?.[0];
    const image = source && new URL(source, origin + '/');
    if (image && ['http:', 'https:'].includes(image.protocol)) {
      shareImage = '<meta property="og:image" content="' + htmlText(image.href) + '">';
    }
  } catch {}
  const canonical = origin + '/product.html' + (product ? '?id=' + encodeURIComponent(product.id) : '');
  const values = {
    TITLE: htmlText(title),
    DESCRIPTION: htmlText(description),
    CANONICAL: htmlText(canonical),
    SHARE_IMAGE: shareImage,
    LISTING_STATUS: product ? 'Loading listing…' : 'This listing is unavailable.'
  };
  const page = fs.readFileSync(path.join(ROOT, 'product.html'), 'utf8').replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => values[key]);
  res.writeHead(product ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  res.end(req.method === 'HEAD' ? undefined : page);
}

function isPublicFile(file) {
  if (!file.startsWith(ROOT + path.sep)) return false;
  const relative = path.relative(ROOT, file).split(path.sep).join('/').toLowerCase();
  if (/^assets\/(?:[\w.-]+\/)*[\w.-]+\.(?:png|jpe?g|svg|webp|mp4|webm|ogg|ogv|mov|ico)$/.test(relative)) return true;
  return /^[\w-]+\.(?:html|css|js|ico)$/.test(relative)
    && !['server.js', 'business.js', 'owner-account.js', 'academy-store.js', 'academy-learner-store.js', 'academy-project-data.js', 'support-store.js', 'customer-workflows.js', 'newsletter-store.js', 'product.html'].includes(relative);
}

function serveStatic(req,res,url){res.setHeader('X-Content-Type-Options','nosniff');let relative=decodeURIComponent(url.pathname);const adminSection=ADMIN_SECTION_REDIRECTS.get(relative);if(adminSection){res.writeHead(302,{Location:'/admin.html#'+adminSection,'Cache-Control':'no-store'});return res.end();}if(relative==='/')relative='/index.html';const file=path.resolve(ROOT,`.${relative}`);if(!isPublicFile(file)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404,{'Content-Type':'text/plain'});return res.end('404 - File not found');}return serveFile(req,res,file);}

function serveFile(req,res,file,cacheControl='no-cache'){res.setHeader('X-Content-Type-Options','nosniff');const stat=fs.statSync(file),type=mime[path.extname(file).toLowerCase()]||'application/octet-stream',range=req.headers.range;if(range){const match=range.match(/^bytes=(\d*)-(\d*)$/);if(!match||(!match[1]&&!match[2])){res.writeHead(416,{'Content-Range':`bytes */${stat.size}`});return res.end()}const suffix=!match[1]&&match[2]?Number(match[2]):0,start=suffix?Math.max(0,stat.size-suffix):Number(match[1]),end=suffix?stat.size-1:(match[2]?Math.min(Number(match[2]),stat.size-1):stat.size-1);if(!Number.isFinite(start)||!Number.isFinite(end)||start>end||start>=stat.size){res.writeHead(416,{'Content-Range':`bytes */${stat.size}`});return res.end()}res.writeHead(206,{'Content-Type':type,'Content-Length':end-start+1,'Content-Range':`bytes ${start}-${end}/${stat.size}`,'Accept-Ranges':'bytes','Cache-Control':cacheControl});if(req.method==='HEAD')return res.end();return fs.createReadStream(file,{start,end}).pipe(res)}res.writeHead(200,{'Content-Type':type,'Content-Length':stat.size,'Accept-Ranges':'bytes','Cache-Control':cacheControl});if(req.method==='HEAD')return res.end();fs.createReadStream(file).pipe(res);}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else if (['GET', 'HEAD'].includes(req.method) && decodeURIComponent(url.pathname).toLowerCase() === '/product.html') serveProductPage(req, res, url);
    else serveStatic(req, res, url);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) json(res, error.message === 'Request too large' ? 413 : 500, { error: error.message || 'Server error' });
  }
});
recoverOrder().then(() => {
  server.listen(PORT, HOST, () => console.log(`JZ Commerce running at http://${HOST}:${PORT}`));
}).catch(error => {
  console.error('Could not recover the Market order journal:', error.message);
  process.exitCode = 1;
});
