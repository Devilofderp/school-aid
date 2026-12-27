import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, makeFlashcards, makeGuide, makePacket, makeQuiz } from '../src/main/study/generate.js';
import { findDefinition, sentences, standsAlone } from '../src/main/study/text.js';
import { blankMatches, gradeQuiz } from '../src/shared/quiz.js';
import { describeInterval, previewIntervals, review } from '../src/shared/sm2.js';
import { renderMarkdown } from '../src/shared/markdown.js';
import { CELL_CHAPTERS, HISTORY_CHAPTERS, makeApp, makeEpub, makePdf } from './support/samples.js';

const cells = CELL_CHAPTERS.map(([t, p], i) => ({ source: 'Biology', label: `Page ${i + 1}`, text: `## ${t}\n\n${p.join('\n\n')}` }));
const history = HISTORY_CHAPTERS.map(([t, ...p]) => ({ source: 'History', label: t, text: `## ${t}\n\n${p.join('\n\n')}` }));
const DAY = 86_400_000;

test('definitions are found in the ways textbooks write them', () => {
  const d = (s) => { const r = findDefinition(s); return r && [r.term, r.meaning]; };
  assert.deepEqual(d('Osmosis is the movement of water across a membrane.'), ['Osmosis', 'The movement of water across a membrane.']);
  assert.deepEqual(d('The movement of water across a selectively permeable membrane is called osmosis.'), ['Osmosis', 'The movement of water across a selectively permeable membrane.']);
  assert.deepEqual(d('The nucleus is the control center of the cell and stores its genetic information.'), ['Nucleus', 'The control center of the cell.']);
  assert.deepEqual(d('Urbanization refers to the growth of cities.'), ['Urbanization', 'The growth of cities.']);
  assert.deepEqual(d('Lysosomes are small sacs that break down waste.'), ['Lysosomes', 'Small sacs that break down waste.']);
  assert.deepEqual(d('Mitosis: cell division that makes two identical cells'), ['Mitosis', 'Cell division that makes two identical cells.']);
  for (const s of ['This is the reason that cells divide so often.', 'It is a process that takes time.', 'Child labor was common in mills.', 'There are the usual exceptions to this rule.', 'Some are the result of chance alone.']) assert.equal(d(s), null, s);
});

test('sentences survive abbreviations and context-bound ones are skipped', () => {
  assert.equal(sentences('Dr. Smith met J. Doe at 5 p.m. in the lab. They left.').length, 2);
  assert.ok(standsAlone('Diffusion is the movement of particles from high to low concentration.'));
  assert.ok(!standsAlone('However, this changes when the temperature drops below zero.'));
  assert.ok(!standsAlone('Figure 4.2 shows the structure of the cell membrane.'));
});

test('a study guide has terms, big ideas and every section', () => {
  const guide = makeGuide(analyze({ sections: cells }), { title: 'Unit 2', sources: ['Biology'], highlights: [{ text: 'All cells come from existing cells.', note: 'Exam!' }] });
  for (const part of ['# Unit 2', '## Big ideas', '## Key terms', '**Osmosis**', '### The Cell Membrane', '### Organelles at Work', '## Your highlights', 'Exam!', '## Check yourself']) assert.ok(guide.includes(part), part);
});

test('a packet has practice, writing lines and an answer key on its own page', () => {
  const packet = makePacket(analyze({ sections: cells }), { title: 'Unit 2' });
  assert.ok(packet.lastIndexOf('\\pagebreak') < packet.indexOf('## Answer key'));
  assert.ok(packet.includes('\\lines 4'));
  const html = renderMarkdown(packet);
  assert.ok(html.includes('class="page-break"') && html.includes('class="write-lines"') && !html.includes('\\pagebreak'));
});

test('flashcards are unique and never show their own answer', () => {
  for (const sections of [cells, history]) {
    const cards = makeFlashcards(analyze({ sections }), 20);
    assert.ok(cards.length >= 10, `${cards.length} cards`);
    assert.equal(new Set(cards.map((c) => c.front)).size, cards.length);
    for (const c of cards.filter((x) => x.front.includes('_____'))) assert.ok(!c.front.toLowerCase().includes(c.back.toLowerCase()), c.front);
  }
});

test('a quiz mixes question types and every question can be answered', () => {
  for (const sections of [cells, history]) {
    const quiz = makeQuiz(analyze({ sections }), 10);
    assert.equal(quiz.length, 10);
    assert.deepEqual(new Set(quiz.map((q) => q.type)), new Set(['choice', 'blank', 'short']));
    for (const q of quiz.filter((x) => x.type === 'choice')) {
      assert.equal(new Set(q.options).size, 4);
      assert.ok(q.options.includes(q.answer));
      assert.ok(!q.prompt.toLowerCase().includes(q.answer.toLowerCase()), q.prompt);
    }
    for (const q of quiz.filter((x) => x.type === 'blank')) assert.ok(q.prompt.includes('_____') && blankMatches(q.answer, q.answer));
  }
  const again = () => makeQuiz(analyze({ sections: cells }), 10).map((q) => q.prompt);
  assert.deepEqual(again(), again(), 'the same text gives the same quiz');
});

test('too little text is refused instead of making junk', () => {
  assert.throws(() => analyze({ sections: [{ source: 'a', label: 'b', text: 'Read chapter 4.' }] }), /isn’t enough text/);
  assert.throws(() => analyze({ sections: [] }), /isn’t enough text/);
});

test('a long textbook is handled quickly', () => {
  const long = Array.from({ length: 700 }, (_, i) => ({ source: 'Book', label: `Page ${i + 1}`, text: cells[i % 4].text.replaceAll('cell', `cell${i % 40 ? '' : i}`) }));
  const start = performance.now();
  makeGuide(analyze({ sections: long }), { title: 'All' });
  assert.ok(performance.now() - start < 8000, `${Math.round(performance.now() - start)} ms`);
});

test('from a PDF and an ebook to guide, packet, cards and quiz, with page ranges', async (t) => {
  const { api, library, store, write } = makeApp(t);
  const c = store.saveCourse({ name: 'Biology' });
  const { added } = await api.addFiles([write('b.pdf', await makePdf()), write('h.epub', makeEpub())], { kind: 'reading', courseId: c.id });
  await library.queue;
  api.saveHighlight({ file_id: added[0].id, section: 1, text: 'Diffusion is the movement of particles', note: 'Know this' });
  const exam = store.saveItem({ title: 'Unit 2 exam', type: 'exam', course_id: c.id, prompt: 'Covers membranes.' });
  assert.equal(api.studySources({ itemId: exam.id }).files.length, 2);
  for (const file of added) {
    for (const kind of ['guide', 'packet', 'cards', 'quiz']) {
      const out = api.generate({ kind, itemId: exam.id, files: [{ id: file.id }] });
      assert.ok(out.id, kind);
    }
  }
  assert.deepEqual([store.guides().length, store.decks().length, store.quizzes().length], [4, 2, 2]);
  assert.equal(store.decks()[0].course_id, c.id);
  const { id } = api.generate({ kind: 'guide', files: [{ id: added[0].id, from: 1, to: 1 }] });
  const { body } = store.guide(id);
  assert.ok(body.includes('Osmosis') && !body.includes('Photosynthesis') && body.includes('(Page 2)') && body.includes('Know this'));
  assert.throws(() => api.generate({ kind: 'guide', files: [{ id: added[0].id, from: 3, to: 1 }] }), /range/);
});

test('notes and instructions alone are enough when they are long enough', (t) => {
  const { api, store } = makeApp(t);
  const item = store.saveItem({ title: 'Reflection', prompt: CELL_CHAPTERS[1][1].join('\n\n'), notes: 'My note: Diffusion needs no energy.' });
  assert.ok(api.generate({ kind: 'cards', itemId: item.id, useItem: true }).count >= 4);
  assert.throws(() => api.generate({ kind: 'cards', itemId: item.id }), /enough text/);
});

test('SM-2: intervals grow, misses reset, ease has a floor', () => {
  const now = 1_000_000;
  let card = { ease: 2.5, interval_days: 0, reps: 0, lapses: 0 };
  const days = [];
  for (let i = 0; i < 5; i++) { card = { ...card, ...review(card, 'good', now) }; days.push(card.interval_days); }
  assert.deepEqual(days, [2, 6, 15, 38, 95]);
  assert.equal(card.ease, 2.5);
  assert.equal(card.due_at, now + 95 * DAY);
  const miss = review(card, 'again', now);
  assert.deepEqual([miss.reps, miss.interval_days, miss.lapses, miss.due_at], [0, 0, 1, now + 600_000]);
  let hard = card;
  for (let i = 0; i < 20; i++) hard = { ...hard, ...review(hard, 'again', now) };
  assert.equal(hard.ease, 1.3);
  const next = ['again', 'hard', 'good', 'easy'].map((r) => review(card, r, now).due_at);
  assert.deepEqual([...next].sort((a, b) => a - b), next, 'a better answer never comes back sooner');
  assert.deepEqual(previewIntervals({ ease: 2.5, interval_days: 0, reps: 0, lapses: 0 }), { again: '10 min', hard: '1 day', good: '2 days', easy: '4 days' });
  assert.equal(describeInterval(60 * DAY), '2 mo');
  assert.throws(() => review(card, 'maybe'));
});

test('reviewing a saved card moves it out of the due list', (t) => {
  let now = 5 * DAY;
  const { api } = makeApp(t, { now: () => now });
  const deck = api.saveDeck({ title: 'D', cards: [{ front: 'a', back: 'b' }, { front: 'c', back: 'd' }] });
  api.reviewCard(deck.cards[0].id, 'good');
  assert.deepEqual([api.overview().decks[0].due_count, api.overview().decks[0].new_count], [1, 1]);
  now += 2 * DAY;
  assert.equal(api.overview().decks[0].due_count, 2);
});

test('typed answers forgive small slips but not wrong ones', () => {
  for (const [given, answer] of [['  The Nucleus ', 'nucleus'], ['ribosome', 'ribosomes'], ['mitocondrion', 'mitochondrion'], ['batteries', 'battery'], ['cafe', 'café'], ['colour', 'color|colour'], ['membrane bound', 'membrane-bound']]) assert.ok(blankMatches(given, answer), `${given} = ${answer}`);
  for (const [given, answer] of [['', 'nucleus'], ['nucleolus', 'nucleus'], ['1866', '1865'], ['the', 'nucleus'], ['ion', 'ions pump']]) assert.ok(!blankMatches(given, answer), `${given} != ${answer}`);
});

test('scores count only the questions answered, and are saved', (t) => {
  const { api } = makeApp(t);
  const quiz = api.saveQuiz({ title: 'Q', questions: [{ type: 'choice', prompt: '1', options: ['a', 'b'], answer: 'b' }, { type: 'blank', prompt: '_____', answer: 'osmosis' }, { type: 'short', prompt: '3', answer: 'x' }] });
  const [a, b, c] = quiz.questions.map((q) => q.id);
  const r = api.finishAttempt(quiz.id, [{ question_id: a, given: 'b' }, { question_id: b, given: 'diffusion' }, { question_id: c, given: 'mine', self: true }]);
  assert.deepEqual([r.correct, r.total], [2, 3]);
  api.finishAttempt(quiz.id, [{ question_id: b, given: 'Osmosis' }]);
  const saved = api.quiz(quiz.id);
  assert.equal(saved.attempts.length, 2);
  assert.deepEqual(saved.attempts[1].answers.filter((x) => !x.correct).map((x) => x.question_id), [b]);
  assert.equal(gradeQuiz(quiz.questions, [{ question_id: 9999 }]).total, 0);
});

test('Markdown is rendered safely', () => {
  const html = renderMarkdown('# T <script>\n\n**b** *i* `x<y`\n\n- [ ] do\n- [x] done\n  - nested\n\n1. a\n2. b\n\n| A | B |\n| --- | --- |\n| 1 \\| 2 | <img src=x onerror=alert(1)> |\n\n[ok](https://a.edu/x) [no](javascript:alert(1)) ![p](http://x/y.png)\n\n> quote');
  assert.ok(!/<script|<img|javascript:/.test(html));
  for (const part of ['<strong>b</strong>', '<em>i</em>', '<code>x&lt;y</code>', 'class="task"', '<ol>', '<td>1 | 2</td>', 'href="https://a.edu/x"', '<blockquote><p>quote</p></blockquote>']) assert.ok(html.includes(part), part);
  assert.equal(renderMarkdown('snake_case_name and 2*3*4'), '<p>snake_case_name and 2<em>3</em>4</p>');
  assert.equal(renderMarkdown('A _____ holds DNA.'), '<p>A _____ holds DNA.</p>');
});
