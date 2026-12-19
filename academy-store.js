const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const starterCourses = require('./academy-courses.json');

const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const cleanId = value => /^[a-z0-9_-]{1,100}$/i.test(value || '') ? value : null;
const coursePricing = course => {
  if (course.access === 'free') return { access: 'free', price: 0 };
  if (course.access === 'paid' && Number(course.price) > 0) return { access: 'paid', price: Number(course.price) };
  const price = Math.round((course.lessons || []).reduce((sum, lesson) => sum + (lesson.access === 'paid' ? Number(lesson.price) || 0 : 0), 0) * 100) / 100;
  return { access: price > 0 ? 'paid' : 'free', price };
};

function normalizeCourse(input, id, existingLessons = []) {
  const title = text(input?.title, 100);
  const topic = text(input?.topic, 60);
  const description = text(input?.description, 500);
  if (!title || !topic || !description) throw new Error('Enter a title, topic, and description.');
  if (!Array.isArray(input.lessons) || input.lessons.length > 40) throw new Error('Use up to 40 lessons per course.');
  const access = input.access === 'paid' ? 'paid' : 'free';
  const price = access === 'paid' ? Math.round(Number(input.price) * 100) / 100 : 0;
  if (access === 'paid' && (!Number.isFinite(price) || price <= 0 || price > 10000)) {
    throw new Error('Paid courses need a price between $0.01 and $10,000.');
  }
  const knownLessons = new Map(existingLessons.map(lesson => [lesson.id, lesson]));
  const lessons = input.lessons.map(lesson => {
    const lessonTitle = text(lesson?.title, 100);
    const content = text(lesson?.content, 6000);
    const video = text(lesson?.video, 120);
    if (!lessonTitle) throw new Error('Every lesson needs a title.');
    if (video && !/^[a-z0-9-]+\.(?:mp4|webm)$/i.test(video)) throw new Error('Upload a supported video for each lesson.');
    if (input.published && !video) throw new Error('Upload a video for every published lesson.');
    const existingId = cleanId(lesson.id);
    const previous = knownLessons.get(existingId);
    knownLessons.delete(existingId);
    return {
      id: previous?.id || crypto.randomUUID(),
      title: lessonTitle,
      content,
      duration: text(lesson.duration, 30),
      video,
      ...(previous?.accessHashes ? { accessHashes: previous.accessHashes } : {})
    };
  });
  if (input.published === true && !lessons.length) throw new Error('Add a lesson before publishing.');
  return { id, title, topic, description, access, price, published: input.published === true, lessons };
}

module.exports = function createAcademyStore(file) {
  let pending = Promise.resolve();

  async function list() {
    try {
      const courses = JSON.parse(await fs.readFile(file, 'utf8'));
      if (!Array.isArray(courses)) throw new Error('Expected a list of courses.');
      return courses.map(course => ({ ...course, ...coursePricing(course) }));
    } catch (error) {
      if (error.code === 'ENOENT') return starterCourses.map(course => ({ ...course, ...coursePricing(course) }));
      throw error;
    }
  }

  function change(edit) {
    const operation = pending.then(async () => {
      const courses = structuredClone(await list());
      const result = edit(courses);
      if (!result) return null;
      const temporary = `${file}.${crypto.randomUUID()}.tmp`;
      try {
        await fs.writeFile(temporary, JSON.stringify(courses, null, 2), { flag: 'wx' });
        await fs.rename(temporary, file);
      } finally {
        await fs.rm(temporary, { force: true });
      }
      return result;
    });
    pending = operation.catch(() => {});
    return operation;
  }

  function save(input, id = null) {
    return change(courses => {
      const index = id ? courses.findIndex(course => course.id === id) : -1;
      if (id && index < 0) return null;
      const previous = courses[index];
      const pricing = ['free', 'paid'].includes(input?.access) ? {} : coursePricing(previous || input || {});
      const course = normalizeCourse({ ...input, ...pricing }, id || crypto.randomUUID(), previous?.lessons);
      if (index < 0) courses.push(course);
      else courses[index] = course;
      return course;
    });
  }

  function issueCode(courseId, lessonId) {
    return change(courses => {
      const course = courses.find(item => item.id === courseId);
      const lesson = course?.lessons.find(item => item.id === lessonId);
      if (course?.access !== 'paid' || !lesson) return null;
      const code = crypto.randomBytes(18).toString('base64url');
      lesson.accessHashes = [...(lesson.accessHashes || []), crypto.createHash('sha256').update(code).digest('hex')];
      return { code };
    });
  }

  return { list, save, issueCode };
};
