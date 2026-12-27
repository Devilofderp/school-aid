// Fills a throwaway data folder with a believable semester for the interface check.
import fs from 'node:fs';
import path from 'node:path';
import { openDatabase } from '../../src/main/db.js';
import { Store } from '../../src/main/store.js';
import { Library } from '../../src/main/library.js';
import { createApi } from '../../src/main/api.js';
import { makeEpub, makePdf } from './samples.js';

const day = (offset, hour = 23, minute = 59) => { const d = new Date(); d.setDate(d.getDate() + offset); d.setHours(hour, minute, 0, 0); return d.getTime(); };

const CALC_NOTES = `# Derivatives cheat sheet

A derivative is a measure of how fast a function changes at a single point. The power rule is a shortcut that turns x^n into n·x^(n-1). The chain rule is a method for taking the derivative of a function inside another function.

## Limits

A limit is the value that a function gets close to as its input gets close to some number. Continuity refers to a function having no breaks, jumps or holes. The derivative at a point is defined with a limit of slopes between nearby points.

| Function | Derivative |
| --- | --- |
| sin x | cos x |
| e^x | e^x |
| ln x | 1/x |

## Practice plan

- [x] Redo quiz 2
- [ ] Ten chain rule problems
- [ ] Ask about related rates in office hours
`;

export const MOODLE_EVENTS = () => [
  { uid: 9001, title: 'Lab 6 report is due', text: 'Submit one PDF per group. Include your raw data table and at least two sources.', at: day(3), course: 'BIO101-01-S27' },
  { uid: 9002, title: 'Quiz 5 opens', at: day(1, 8, 0), course: 'BIO101-01-S27' },
  { uid: 9003, title: 'Quiz 5 closes', at: day(4, 20, 0), course: 'BIO101-01-S27' },
  { uid: 9004, title: 'Reading response 4 is due', text: 'Respond to chapter 2 in 300 words.', at: day(5), course: 'HIST210-S27' },
  { uid: 9005, title: 'Discussion post is due', text: 'Reply to two classmates.', at: day(9), course: 'PSY110-02-S27' },
];

export async function seedDemo(folder) {
  fs.mkdirSync(folder, { recursive: true });
  const db = openDatabase(path.join(folder, 'school-aid.db'));
  const store = new Store(db);
  const library = new Library(store, path.join(folder, 'library'));
  const api = createApi({ store, library, secrets: { encrypt: (s) => s, decrypt: (s) => s }, fetcher: async () => { throw new Error('offline'); } });
  const temp = path.join(folder, 'originals');
  fs.mkdirSync(temp);
  const put = (name, bytes) => { fs.writeFileSync(path.join(temp, name), bytes); return path.join(temp, name); };

  const bio = store.saveCourse({ name: 'Introduction to Biology', code: 'BIO 101', term: 'Spring 2027', instructor: 'Dr. Alvarez', color: '#4fb3a5', syllabus: 'Exams 45%, labs 30%, quizzes 15%, participation 10%.\nOffice hours Tuesday 2 to 4 in Hale 212.\nOne lab can be dropped.' });
  const hist = store.saveCourse({ name: 'The Industrial Age', code: 'HIST 210', term: 'Spring 2027', instructor: 'Prof. Whitlock', color: '#e0a458' });
  const calc = store.saveCourse({ name: 'Calculus I', code: 'MATH 151', term: 'Spring 2027', instructor: 'Dr. Osei', color: '#5b9bf0' });
  const eng = store.saveCourse({ name: 'College Writing', code: 'ENG 102', term: 'Spring 2027', instructor: 'Ms. Laurent', color: '#e8788a' });

  const add = (title, type, course, due_at, extra = {}) => store.saveItem({ title, type, course_id: course.id, due_at, ...extra });
  add('Problem set 8', 'assignment', calc, day(-1), { priority: 'high', prompt: 'Section 3.4, odd problems 1 to 41.' });
  add('Annotated bibliography', 'assignment', eng, day(0), { status: 'doing', subtasks: [{ title: 'Find five sources', done: true }, { title: 'Write annotations', done: true }, { title: 'Format in MLA' }] });
  const exam = add('Unit 2 exam: cells and energy', 'exam', bio, day(2, 10, 0), {
    priority: 'high', weight: 15, prompt: 'Covers chapters 4 and 5: cell structure, membranes and transport, organelles, photosynthesis and respiration.\nBring a pencil and a calculator. One page of notes is allowed.',
    notes: 'She said active transport will be on it.', subtasks: [{ title: 'Reread chapter 4', done: true }, { title: 'Make a notes page' }, { title: 'Go through the flashcards twice' }],
  });
  add('Read chapters 1 to 3 of Engines of Change', 'reading', hist, day(1, 9, 30));
  add('Essay draft: a city that machines built', 'project', hist, day(6), { weight: 20, subtasks: [{ title: 'Thesis' }, { title: 'Outline' }] });
  add('Midterm', 'exam', calc, day(11, 13, 0), { weight: 25 });
  add('Midterm essay exam', 'exam', hist, day(17, 9, 30), { weight: 25 });
  add('Rhetorical analysis', 'assignment', eng, day(14), { weight: 15 });
  add('Peer review', 'assignment', eng, day(2, 17, 0));
  add('Problem set 9', 'assignment', calc, day(6));
  for (const [title, type, course, offset, grade] of [['Lab 5 report', 'assignment', bio, -8, 92], ['Quiz 4', 'quiz', bio, -10, 88], ['Lab 4 report', 'assignment', bio, -15, 95], ['Problem set 7', 'assignment', calc, -8, 84], ['Problem set 6', 'assignment', calc, -15, 90], ['Reading response 3', 'assignment', hist, -9, 100], ['Personal narrative', 'assignment', eng, -20, 91]]) {
    add(title, type, course, day(offset), { status: 'done', grade, grade_max: 100 });
  }

  const { added: [pdf] } = await api.addFiles([put('biology.pdf', await makePdf())], { kind: 'reading', courseId: bio.id });
  const { added: [book] } = await api.addFiles([put('engines.epub', makeEpub({ picture: fs.readFileSync(new URL('./engine.png', import.meta.url)) }))], { kind: 'reading', courseId: hist.id });
  const { added: [notes] } = await api.addFiles([put('Derivatives cheat sheet.md', CALC_NOTES)], { kind: 'reading', courseId: calc.id });
  await library.queue;
  store.saveHighlight({ file_id: pdf.id, section: 1, start_offset: 300, text: 'Diffusion is the movement of particles from an area of high concentration to an area of low concentration.', color: 'yellow', note: 'Compare with active transport' });
  store.saveHighlight({ file_id: pdf.id, section: 1, start_offset: 600, text: 'Active transport is the movement of substances against their concentration gradient', color: 'pink' });
  store.saveHighlight({ file_id: book.id, section: 0, start_offset: 20, text: 'moving work from homes into factories', color: 'green' });
  store.toggleBookmark(pdf.id, 1, 'Page 2');
  store.setPlace(pdf.id, 1, 0);

  const pick = { itemId: exam.id, files: [{ id: pdf.id }] };
  const guide = api.generate({ ...pick, kind: 'guide' });
  const packet = api.generate({ ...pick, kind: 'packet', title: 'Unit 2 packet' });
  const deck = api.generate({ ...pick, kind: 'cards' });
  const quiz = api.generate({ ...pick, kind: 'quiz' });
  api.generate({ kind: 'cards', courseId: hist.id, files: [{ id: book.id }], title: 'Engines of Change terms' });
  const taken = store.quiz(quiz.id);
  store.finishAttempt(quiz.id, taken.questions.map((q, i) => ({ question_id: q.id, given: i % 4 === 1 ? 'not sure' : q.answer.split('|')[0], self: i % 4 !== 1 })));
  await library.close();
  db.close();
  return { bio: bio.id, hist: hist.id, calc: calc.id, exam: exam.id, pdf: pdf.id, book: book.id, notes: notes.id, guide: guide.id, packet: packet.id, deck: deck.id, quiz: quiz.id };
}
