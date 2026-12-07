const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const starterCourses = require('./academy-courses.json');

const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const cleanId = value => /^[a-z0-9_-]{1,100}$/i.test(value || '') ? value : null;

function normalizeCourse(input, id, existingLessons = []) {
  const title = text(input?.title, 100);
  const topic = text(input?.topic, 60);
  const description = text(input?.description, 500);
  if (!title || !topic || !description) throw new Error('Enter a title, topic, and description.');
  if (!Array.isArray(input.lessons) || input.lessons.length > 40) throw new Error('Use up to 40 lessons per course.');
  const knownIds = new Set(existingLessons.map(lesson => lesson.id));
  const lessons = input.lessons.map(lesson => {
    const lessonTitle = text(lesson?.title, 100);
    const content = text(lesson?.content, 6000);
    if (!lessonTitle || !content) throw new Error('Every lesson needs a title and instructions.');
    const existingId = cleanId(lesson.id);
    const lessonId = knownIds.delete(existingId) ? existingId : crypto.randomUUID();
    return { id: lessonId, title: lessonTitle, content, duration: text(lesson.duration, 30) };
  });
  if (input.published === true && !lessons.length) throw new Error('Add a lesson before publishing.');
  return { id, title, topic, description, published: input.published === true, lessons };
}

module.exports = function createAcademyStore(file) {
  let pending = Promise.resolve();

  async function list() {
    try {
      const courses = JSON.parse(await fs.readFile(file, 'utf8'));
      if (!Array.isArray(courses)) throw new Error('Expected a list of courses.');
      return courses;
    } catch (error) {
      if (error.code === 'ENOENT') return starterCourses;
      throw error;
    }
  }

  function save(input, id = null) {
    const operation = pending.then(async () => {
      const courses = await list();
      const previous = id && courses.find(course => course.id === id);
      if (id && !previous) return null;
      const course = normalizeCourse(input, id || crypto.randomUUID(), previous?.lessons);
      const next = previous ? courses.map(item => item.id === id ? course : item) : [...courses, course];
      const temporary = `${file}.${crypto.randomUUID()}.tmp`;
      try {
        await fs.writeFile(temporary, JSON.stringify(next, null, 2), { flag: 'wx' });
        await fs.rename(temporary, file);
      } finally {
        await fs.rm(temporary, { force: true });
      }
      return course;
    });
    pending = operation.catch(() => {});
    return operation;
  }

  return { list, save };
};
