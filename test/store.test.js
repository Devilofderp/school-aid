import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openDatabase, SCHEMA_VERSION } from '../src/main/db.js';
import { Store } from '../src/main/store.js';
import { makeApp, tempFolder } from './support/samples.js';

test('the database is created once and keeps its data when reopened', (t) => {
  const temp = tempFolder();
  t.after(temp.remove);
  const file = path.join(temp.dir, 'a.db');
  let db = openDatabase(file);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
  new Store(db).saveCourse({ name: 'Biology' });
  db.close();
  db = openDatabase(file);
  assert.deepEqual(new Store(db).courses().map((c) => c.name), ['Biology']);
  db.exec('PRAGMA user_version = 999');
  db.close();
  assert.throws(() => openDatabase(file), /newer version/);
});

test('courses: create, edit, colors and required names', (t) => {
  const { store } = makeApp(t);
  const a = store.saveCourse({ name: '  Intro   Biology ', code: 'BIO 101', color: 'red' });
  const b = store.saveCourse({ name: 'History' });
  assert.equal(a.name, 'Intro Biology');
  assert.match(a.color, /^#[0-9a-f]{6}$/);
  assert.notEqual(a.color, b.color);
  store.saveCourse({ id: a.id, term: 'Spring 2027' });
  assert.equal(store.course(a.id).term, 'Spring 2027');
  assert.equal(store.course(a.id).code, 'BIO 101', 'fields that were not sent stay');
  assert.throws(() => store.saveCourse({ name: ' ' }), /name/);
  assert.throws(() => store.saveCourse({ id: a.id, name: '' }), /name/);
});

test('items: every field, steps, completion time and counts', (t) => {
  const { store } = makeApp(t);
  const c = store.saveCourse({ name: 'Biology' });
  const item = store.saveItem({
    title: 'Lab report', type: 'project', course_id: c.id, due_at: 5000, priority: 'high', weight: '15', grade: '', grade_max: 100, prompt: 'Write it',
    subtasks: [{ title: 'Outline' }, { title: '' }, { title: 'Draft', done: true }],
  });
  assert.equal(item.weight, 15);
  assert.equal(item.grade, null);
  assert.deepEqual(item.subtasks.map((s) => [s.title, s.done]), [['Outline', 0], ['Draft', 1]]);
  const again = store.saveItem({ id: item.id, status: 'done', subtasks: [{ id: item.subtasks[1].id, title: 'Draft', done: true }, { title: 'Proofread' }] });
  assert.ok(again.completed_at);
  assert.deepEqual(again.subtasks.map((s) => s.title), ['Draft', 'Proofread']);
  assert.equal(again.subtasks[0].id, item.subtasks[1].id, 'a kept step keeps its id');
  assert.equal(store.saveItem({ id: item.id, status: 'todo' }).completed_at, null);
  assert.equal(store.saveItem({ title: 'x', type: 'nonsense' }).type, 'assignment');
  const row = store.items().find((i) => i.id === item.id);
  assert.deepEqual([row.subtask_count, row.subtask_done, row.course_name], [2, 1, 'Biology']);
  assert.throws(() => store.saveItem({ title: '' }), /title/);
});

test('deleting a course removes everything in it, stored files included', async (t) => {
  const { api, store, library, write } = makeApp(t);
  const c = store.saveCourse({ name: 'Biology' });
  const other = store.saveCourse({ name: 'Art' });
  const item = store.saveItem({ title: 'Essay', course_id: c.id });
  const { added } = await api.addFiles([write('a.txt', 'Some words to read here.')], { kind: 'reading', courseId: c.id });
  await api.addFiles([write('b.png', Buffer.from([0x89, 0x50]))], { kind: 'attachment', itemId: item.id });
  await api.addFiles([write('c.txt', 'Other words.')], { kind: 'reading', courseId: other.id });
  await library.queue;
  store.saveHighlight({ file_id: added[0].id, section: 0, text: 'words' });
  store.saveDeck({ title: 'D', course_id: c.id, cards: [{ front: 'a', back: 'b' }] });
  assert.equal(fs.readdirSync(library.folder).length, 3);
  api.deleteCourse(c.id);
  assert.equal(fs.readdirSync(library.folder).length, 1);
  for (const table of ['items', 'decks', 'cards', 'highlights']) assert.equal(store.get(`SELECT COUNT(*) n FROM ${table}`).n, 0, table);
});

test('files: unsupported, fake and missing readings are refused with a reason', async (t) => {
  const { api, write, dir } = makeApp(t);
  const out = await api.addFiles([write('a.exe', 'MZ'), write('fake.pdf', '<html>'), path.join(dir, 'nope.pdf')], { kind: 'reading' });
  assert.equal(out.added.length, 0);
  assert.match(out.failed[0], /PDF, EPUB, TXT or Markdown/);
  assert.match(out.failed[1], /isn’t a real PDF/);
  assert.match(out.failed[2], /could not be found/);
});

test('bookmarks, highlights, notes, place and search', async (t) => {
  const { api, library, write, store } = makeApp(t);
  const c = store.saveCourse({ name: 'Biology' });
  const { added: [f] } = await api.addFiles([write('n.md', '# One\n\nThe 100% rule_a applies.\n\n# Two\n\nOsmosis moves water.')], { kind: 'reading', courseId: c.id });
  await library.queue;
  assert.equal(store.file(f.id).sections, 2);
  assert.equal(api.toggleBookmark(f.id, 1, 'Two').length, 1);
  assert.equal(api.toggleBookmark(f.id, 1, 'Two').length, 0);
  const id = api.saveHighlight({ file_id: f.id, section: 1, start_offset: 3, text: 'Osmosis moves', color: 'green' });
  api.saveHighlight({ id, note: 'On the exam' });
  const [mark] = api.highlights({ courseId: c.id });
  assert.deepEqual([mark.note, mark.color, mark.section_label, mark.file_title], ['On the exam', 'green', 'Two', 'n']);
  api.setPlace(f.id, 1, 0.5);
  api.saveFile({ id: f.id, notes: 'Read again' });
  const saved = store.file(f.id);
  assert.deepEqual([saved.last_section, saved.last_scroll, saved.notes], [1, 0.5, 'Read again']);
  assert.equal(api.searchReadings('OSMOSIS')[0].label, 'Two');
  assert.equal(api.searchReadings('100% rule_a').length, 1, 'wildcards are plain characters');
  assert.equal(api.searchReadings('100_ rule').length, 0);
  assert.equal(api.searchReadings('osmosis', 999).length, 0);
});

test('screenshots can be pasted, other data cannot', (t) => {
  const { api, store } = makeApp(t);
  const item = store.saveItem({ title: 'Essay' });
  assert.equal(api.pasteImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), item.id).format, 'image');
  assert.throws(() => api.pasteImage(new Uint8Array([1, 2, 3]), item.id), /PNG and JPEG/);
  assert.equal(store.item(item.id).files.length, 1);
});

test('a failed change leaves nothing half saved', (t) => {
  const { store } = makeApp(t);
  const bad = [{ type: 'short', prompt: 'ok', answer: 'ok' }, { type: 'choice', prompt: 'p', options: ['a', 'b'], answer: 'c' }];
  assert.throws(() => store.saveQuiz({ title: 'Q', questions: bad }), /one of the choices/);
  assert.equal(store.quizzes().length, 0);
  assert.throws(() => store.saveDeck({ title: 'D', cards: [{ front: 'a', back: '' }] }), /front and a back/);
  assert.equal(store.decks().length, 0);
});

test('themes and settings are remembered and legacy themes migrate', (t) => {
  const { api, store, events } = makeApp(t);
  assert.equal(api.settings().theme, 'midnight');
  for (const id of ['midnight', 'crimson', 'forest', 'ocean', 'plum', 'daylight', 'rose', 'sage', 'sky', 'lavender']) {
    api.setTheme(id);
    assert.equal(api.settings().theme, id);
    assert.deepEqual(events.at(-1), ['theme', id]);
  }
  assert.throws(() => api.setTheme('pink'), /Unknown theme/);
  assert.throws(() => api.setTheme('nocturne'), /Unknown theme/);

  // Legacy saved values migrate cleanly on read.
  const oldDark = ['devil', 'hex'].join('');
  store.setSetting('theme', oldDark);
  assert.equal(api.settings().theme, 'crimson');
  assert.equal(store.setting('theme'), 'crimson');

  store.setSetting('theme', 'nocturne');
  assert.equal(api.settings().theme, 'midnight');
  assert.equal(store.setting('theme'), 'midnight');

  store.setSetting('theme', 'unknown-saved');
  assert.equal(api.settings().theme, 'midnight');
  assert.equal(store.setting('theme'), 'midnight');
});
