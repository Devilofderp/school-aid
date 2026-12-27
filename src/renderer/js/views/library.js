import { ask, button, call, courseTag, dropZone, empty, field, h, icon, iconButton, openDialog, plural, reportFiles, select } from '../ui.js';
import { go, refresh, state } from '../app.js';
import { openBuilder } from './builder.js';

const FORMAT = { pdf: 'PDF', epub: 'EPUB', txt: 'TXT', md: 'MD' };
let search = { text: '', course: '' };

// Without a course picked, the course is asked for once, for everything being added.
export async function addReadings(paths, courseId = undefined) {
  if (!paths.length) return;
  let target = courseId;
  if (target === undefined && state.data.courses.length) {
    target = await pickCourse(plural(paths.length, 'reading'));
    if (target === undefined) return;
  }
  reportFiles(await call('addFiles', paths, { kind: 'reading', courseId: target ?? null }));
  await refresh();
}

function pickCourse(what) {
  return new Promise((resolve) => {
    let answer;
    const box = select([...state.data.courses.map((c) => [String(c.id), c.name]), ['', 'No course']], String(state.data.courses[0].id));
    const d = openDialog({
      title: `Add ${what}`, cls: 'small', body: field('Which course is this for?', box),
      footer: [button('Cancel', () => d.close(), { style: 'quiet' }), button('Add', () => { answer = Number(box.value) || null; d.close(); }, { style: 'primary' })],
      onClose: () => resolve(answer),
    });
  });
}

export const choose = async (courseId) => addReadings(await call('pickFiles', 'reading'), courseId);

export function readingList(readings, { courseId = undefined } = {}) {
  const list = readings.length
    ? h('ul', { class: 'shelf' }, readings.map((f) => readingCard(f, courseId === undefined)))
    : empty('No readings yet', 'Drop PDF, EPUB, TXT or Markdown files here. School Aid keeps its own copy.', button('Add readings', () => choose(courseId), { style: 'primary', iconName: 'plus' }));
  return dropZone(h('div', { class: 'drop-area' },
    readings.length && courseId !== undefined ? h('div', { class: 'row spaced' }, button('Add readings', () => choose(courseId), { iconName: 'plus' })) : null, list), (paths) => addReadings(paths, courseId));
}

function readingCard(f, showCourse) {
  const unit = f.format === 'pdf' ? 'page' : f.format === 'epub' ? 'chapter' : 'section';
  const state_ = {
    pending: h('span', { class: 'muted' }, 'Reading the text…'),
    empty: h('span', { class: 'warn', title: 'You can read it here, but there is no text to search or study from.' }, 'Pictures only, no text'),
    failed: h('span', { class: 'warn', title: f.text_error }, f.text_error),
    ready: h('span', null, plural(f.sections, unit)),
  }[f.text_status];
  const place = f.opened_at && f.sections > 1 ? Math.round(((f.last_section + 1) / f.sections) * 100) : 0;
  return h('li', { class: 'reading', style: `--c:${f.course_color ?? 'var(--muted)'}` },
    h('button', { type: 'button', class: 'reading-open', onclick: () => go(`read/${f.id}`) },
      h('span', { class: 'spine' }, FORMAT[f.format]),
      h('span', { class: 'reading-text' }, h('span', { class: 'reading-title' }, f.title), f.author && h('span', { class: 'muted' }, f.author),
        h('span', { class: 'item-meta' }, showCourse && courseTag(f), state_, f.highlight_count > 0 && h('span', null, plural(f.highlight_count, 'highlight')), place > 0 && h('span', null, `${place}% in`)))),
    h('div', { class: 'reading-actions' },
      f.text_status === 'failed' && iconButton('sync', 'Try reading the text again', async () => { await call('retryFile', f.id); await refresh(); }),
      f.text_status === 'ready' && iconButton('bolt', 'Make study material from this', () => openBuilder({ courseId: f.course_id, fileId: f.id })),
      iconButton('edit', 'Rename', () => rename(f)),
      iconButton('trash', 'Delete', async () => {
        if (!await ask({ title: `Delete “${f.title}”?`, message: 'Its highlights, bookmarks and reading notes are deleted too. Study material you made from it stays, and so does the original file.' })) return;
        await call('deleteFile', f.id);
        await refresh();
      })));
}

function rename(f) {
  const title = h('input', { type: 'text', value: f.title, required: true, maxLength: 300 });
  const author = h('input', { type: 'text', value: f.author, maxLength: 300 });
  const d = openDialog({
    title: 'Rename reading', cls: 'small', body: [field('Title', title), field('Author', author)],
    footer: [button('Cancel', () => d.close(), { style: 'quiet' }), button('Save', async () => {
      if (!title.reportValidity()) return;
      await call('saveFile', { id: f.id, title: title.value, author: author.value });
      d.close();
      await refresh();
    }, { style: 'primary' })],
  });
}

export function libraryView() {
  const { readings, courses } = state.data;
  const body = h('div');
  const box = h('input', { type: 'search', placeholder: 'Search inside your readings', 'aria-label': 'Search inside your readings', value: search.text });
  const course = select([['', 'All courses'], ...courses.map((c) => [String(c.id), c.code || c.name])], search.course, (v) => { search.course = v; draw(); }, { 'aria-label': 'Course' });
  let timer;
  box.addEventListener('input', () => { search.text = box.value; clearTimeout(timer); timer = setTimeout(draw, 180); });

  let turn = 0;
  async function draw() {
    const mine = ++turn;
    const q = search.text.trim();
    if (q.length < 2) {
      body.replaceChildren(readingList(readings.filter((f) => !search.course || String(f.course_id) === search.course)));
      return;
    }
    const hits = await call('searchReadings', q, search.course || null);
    if (mine !== turn) return;
    if (!hits.length) { body.replaceChildren(empty('Not found', `None of your readings mention “${q}”.`)); return; }
    const groups = Map.groupBy(hits, (x) => x.file_id);
    body.replaceChildren(...[...groups.values()].map((list) => h('section', { class: 'block' }, h('h2', null, list[0].title, ' ', courseTag(list[0])),
      h('ul', { class: 'hits' }, list.map((x) => h('li', null, h('button', { type: 'button', onclick: () => go(`read/${x.file_id}/${x.idx}`) }, h('span', { class: 'hit-where' }, x.label), h('span', { class: 'hit-text' }, mark(x.snippet, q)))))))));
  }
  draw();
  return h('div', { class: 'page' },
    h('header', { class: 'page-head' }, h('h1', null, 'Library'), button('Add readings', () => choose(), { style: 'primary', iconName: 'plus' })),
    readings.length ? h('div', { class: 'filters' }, h('label', { class: 'search' }, icon('search', 16), box), course) : null, body);
}

function mark(text, q) {
  const out = [];
  const low = text.toLowerCase();
  const find = q.toLowerCase().replace(/\s+/g, ' ');
  let at = 0;
  for (let i = low.indexOf(find); i >= 0; i = low.indexOf(find, at)) {
    out.push(text.slice(at, i), h('mark', null, text.slice(i, i + find.length)));
    at = i + find.length;
  }
  return [...out, text.slice(at)];
}
