const projects = {
  'first-web-page': {
    title: 'Publish a one-page introduction',
    brief: 'Build a small personal or project homepage. Test it on a narrow screen and with a keyboard.',
    steps: ['Write a page title, introduction, and clear next step.', 'Add one link with descriptive text.', 'Test the page at a phone width.', 'Use Tab and Enter to follow the link without a mouse.'],
    file: 'index.html',
    content: [
      '<!doctype html>', '<html lang="en">', '<head>', '  <meta charset="utf-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1">',
      '  <title>My first web page</title>', '</head>', '<body>', '  <main>',
      '    <h1>Introduce your page</h1>', '    <p>Explain who it is for and what they can do.</p>',
      '    <a href="about.html">Read more about this project</a>', '  </main>', '</body>', '</html>'
    ].join('\n')
  },
  'window-portrait': {
    title: 'Make a window-light portrait series',
    brief: 'Photograph the same subject at three angles, then select one frame and explain your choice.',
    steps: ['Choose a window with indirect light.', 'Take a front-lit, side-lit, and three-quarter portrait.', 'Compare catchlights, shadows, and backgrounds.', 'Choose one frame and write down what made it work.'],
    file: 'portrait-shot-list.txt'
  },
  'short-video': {
    title: 'Finish a 30-second video',
    brief: 'Plan, record, and edit a short sequence around one idea.',
    steps: ['Write a one-sentence hook and closing line.', 'Plan three shots and record them in order.', 'Edit the sequence to 30 seconds or less.', 'Listen for clear audio and check the final cut on a phone.'],
    file: 'short-video-shot-plan.txt'
  }
};

module.exports = function projectFor(course) {
  return Object.hasOwn(projects, course.id) ? projects[course.id] : {
    title: 'Apply what you learned',
    brief: 'Create a small project using the skills from ' + course.title + '.',
    steps: ['Describe what you want to make in one sentence.', 'Apply a technique from each lesson.', 'Review the result and record one improvement.'],
    file: 'course-project-plan.txt'
  };
};
