import { ask, button, call, empty, field, h, iconButton, openDialog, tabs, toast } from '../ui.js';
import { go, refresh, state } from '../app.js';
import { groupByTime } from './list.js';
import { itemRow } from './rows.js';
import { editItem } from './item.js';
import { readingList } from './library.js';
import { studyLists } from './studio.js';
import { openBuilder } from './builder.js';

const COLORS = ['#8b7cf6', '#4fb3a5', '#e0a458', '#e8788a', '#5b9bf0', '#8fbf5f', '#c57be0', '#d98452'];

export async function courseView([id, tab = 'work']) {
  const course = state.data.courses.find((c) => c.id === Number(id));
  if (!course) return h('div', { class: 'page' }, empty('This course is gone', 'It may have been deleted.', button('Go to the dashboard', () => go('home'))));
  const items = state.data.items.filter((i) => i.course_id === course.id);
  const readings = state.data.readings.filter((f) => f.course_id === course.id);
  const mine = (list) => list.filter((x) => x.course_id === course.id);
  const study = { guides: mine(state.data.guides), decks: mine(state.data.decks), quizzes: mine(state.data.quizzes) };
  const facts = [course.code && course.code !== course.name ? course.code : '', course.term, course.instructor].filter(Boolean).join(' · ');

  const bodies = {
    work: () => (items.length
      ? groupByTime([...items].sort((a, b) => (a.status === 'done') - (b.status === 'done'))).map(([name, list]) => h('section', { class: `block${name === 'Overdue' ? ' overdue' : ''}` }, h('h2', null, name), h('ul', { class: 'items' }, list.map((i) => itemRow(i, { showCourse: false })))))
      : empty('Nothing here yet', 'Add an assignment, exam or reading for this course.', button('Add', () => editItem(null, { course_id: course.id }), { style: 'primary', iconName: 'plus' }))),
    readings: () => readingList(readings, { courseId: course.id }),
    highlights: () => highlightList(course),
    study: () => h('div', null, h('div', { class: 'row spaced' }, button('Make study material', () => openBuilder({ courseId: course.id }), { iconName: 'bolt' })), studyLists(study, { showCourse: false })),
    syllabus: () => syllabus(course),
  };
  const body = await (bodies[tab] ?? bodies.work)();

  return h('div', { class: 'page' },
    h('header', { class: 'page-head course-head', style: `--c:${course.color}` },
      h('div', null, h('h1', null, course.name), facts && h('p', { class: 'muted' }, facts)),
      h('div', { class: 'row' }, iconButton('edit', 'Edit course', () => editCourse(course)), button('Add', () => editItem(null, { course_id: course.id }), { style: 'primary', iconName: 'plus' }))),
    tabs([
      ['work', 'Assignments', items.length], ['readings', 'Readings', readings.length], ['highlights', 'Highlights', readings.reduce((n, f) => n + f.highlight_count, 0)],
      ['study', 'Study material', study.guides.length + study.decks.length + study.quizzes.length], ['syllabus', 'Syllabus notes'],
    ], bodies[tab] ? tab : 'work', (t) => go(`course/${course.id}/${t}`), 'Course sections'),
    h('div', { class: 'tab-body' }, body));
}

async function highlightList(course) {
  const list = await call('highlights', { courseId: course.id });
  if (!list.length) return empty('No highlights yet', 'Open a reading, select some text and pick a color. It’s saved here.');
  const groups = Map.groupBy(list, (x) => x.file_id);
  return [...groups.values()].map((marks) => h('section', { class: 'block' }, h('h2', null, marks[0].file_title), h('ul', { class: 'quotes' }, marks.map((m) => h('li', { class: `quote ${m.color}` },
    h('button', { type: 'button', class: 'quote-text', onclick: () => go(`read/${m.file_id}/${m.section}/${m.id}`) }, m.text),
    m.note && h('p', { class: 'quote-note' }, m.note), h('span', { class: 'muted' }, m.section_label ?? `Page ${m.section + 1}`))))));
}

function syllabus(course) {
  const box = h('textarea', { class: 'big-notes', rows: 18, value: course.syllabus, placeholder: 'Grading breakdown, office hours, late policy, anything worth keeping from the syllabus', 'aria-label': 'Syllabus notes' });
  return h('div', { class: 'stack' }, box, h('div', { class: 'row' }, button('Save notes', async () => {
    await call('saveCourse', { id: course.id, syllabus: box.value });
    toast('Syllabus notes saved.');
    await refresh();
  }, { style: 'primary' })));
}

export function editCourse(course = null) {
  const input = (value, props = {}) => h('input', { type: 'text', value: value ?? '', maxLength: 300, ...props });
  const name = input(course?.name, { required: true, placeholder: 'Introduction to Biology' });
  const code = input(course?.code, { placeholder: 'BIO 101' });
  const term = input(course?.term, { placeholder: 'Spring 2027' });
  const instructor = input(course?.instructor);
  const alias = input(course?.moodle_alias, { placeholder: 'BIO101-01-S27' });
  const used = new Set(state.data.courses.map((c) => c.color));
  let color = course?.color ?? COLORS.find((c) => !used.has(c)) ?? COLORS[0];
  const custom = h('input', { type: 'color', value: color, title: 'Pick any color', 'aria-label': 'Pick any color', oninput: () => { color = custom.value; drawColors(); } });
  const swatches = h('div', { class: 'swatches' });
  const drawColors = () => swatches.replaceChildren(...COLORS.map((c, i) => h('button', { type: 'button', class: 'swatch', style: `--c:${c}`, 'aria-label': `Color ${i + 1}`, 'aria-pressed': String(c === color), onclick: () => { color = c; custom.value = c; drawColors(); } })), custom);
  drawColors();

  const save = async () => {
    if (!name.reportValidity()) return;
    const saved = await call('saveCourse', { id: course?.id, name: name.value, code: code.value, term: term.value, instructor: instructor.value, moodle_alias: alias.value, color });
    d.close();
    await refresh();
    if (!course) go(`course/${saved.id}`);
  };
  const d = openDialog({
    title: course ? 'Edit course' : 'Add a course',
    body: h('form', { onsubmit: (e) => { e.preventDefault(); d.dialog.querySelector('.btn.primary').click(); } },
      field('Name', name), h('div', { class: 'cols' }, field('Code', code), field('Term', term)), field('Instructor', instructor),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Color'), swatches),
      field('Moodle short name', alias, { hint: 'What Moodle calls this course. Synced work with this name goes here. Separate more than one with commas.' }),
      h('button', { hidden: true })),
    footer: [
      course && button('Delete course', async () => {
        if (!await ask({ title: `Delete ${course.name}?`, message: 'Its assignments, readings, highlights and study material are deleted too. This can’t be undone.' })) return;
        await call('deleteCourse', course.id);
        d.close();
        go('home');
        await refresh();
      }, { style: 'quiet' }),
      h('span', { class: 'grow' }), button('Cancel', () => d.close(), { style: 'quiet' }), button(course ? 'Save' : 'Add course', save, { style: 'primary' }),
    ].filter(Boolean),
  });
}
