import { ask, button, call, courseTag, empty, field, h, iconButton, openDialog, plural, select, tabs, toast } from '../ui.js';
import { go, refresh, state } from '../app.js';
import { renderMarkdown } from '/shared/markdown.js';
import { previewIntervals } from '/shared/sm2.js';
import { isCorrect } from '/shared/quiz.js';
import { relativeDay, shortDate } from '/shared/dates.js';
import { openBuilder, openImport } from './builder.js';

const LISTS = ['guides', 'cards', 'quizzes'];

export async function studioView([tab = 'guides', id, extra]) {
  if (tab === 'guide') return guideView(Number(id), extra === 'edit');
  if (tab === 'deck') return deckView(Number(id));
  if (tab === 'review') return reviewView(Number(id), extra === 'all');
  if (tab === 'quiz') return quizView(Number(id));
  if (tab === 'take') return takeView(Number(id), extra);
  const { guides, decks, quizzes } = state.data;
  const at = LISTS.includes(tab) ? tab : 'guides';
  const lists = { guides: { guides }, cards: { decks }, quizzes: { quizzes } }[at];
  const make = { guides: 'guide', cards: 'cards', quizzes: 'quiz' }[at];
  const none = {
    guides: ['No study guides yet', 'Turn a reading into a guide with key terms and summaries, or a packet to print.'],
    cards: ['No flashcards yet', 'Make a deck from a reading. Cards come back just before you would forget them.'],
    quizzes: ['No quizzes yet', 'Make a practice quiz from a reading and find out what to go over again.'],
  }[at];
  return h('div', { class: 'page' },
    h('header', { class: 'page-head' }, h('h1', null, 'Study Studio'),
      h('div', { class: 'row' }, button('Import', () => openImport(), { iconName: 'download', title: 'Import a quiz, flashcards or a study guide' }), button('Make study material', () => openBuilder({ make }), { style: 'primary', iconName: 'bolt' }))),
    tabs([['guides', 'Guides and packets', guides.length], ['cards', 'Flashcards', decks.length], ['quizzes', 'Quizzes', quizzes.length]], at, (t) => go(`studio/${t}`)),
    h('div', { class: 'tab-body' }, Object.values(lists)[0].length ? studyLists(lists, { headings: false }) : empty(none[0], none[1], button('Make one', () => openBuilder({ make }), { style: 'primary', iconName: 'bolt' }))));
}

export function studyLists({ guides = [], decks = [], quizzes = [] }, { showCourse = true, headings = true } = {}) {
  if (!guides.length && !decks.length && !quizzes.length) return empty('No study material yet', 'Pick a reading and turn it into a guide, flashcards or a quiz.');
  const row = (path, title, meta, action) => h('li', { class: 'study-row' }, h('a', { href: `#/${path}` }, h('span', { class: 'item-title' }, title), h('span', { class: 'item-meta' }, meta)), action);
  const group = (name, list, make) => (list.length ? h('section', { class: 'block' }, headings && h('h2', null, name), h('ul', { class: 'items' }, list.map(make))) : null);
  const tag = (x) => showCourse && courseTag(x);
  return h('div', null,
    group('Guides and packets', guides, (g) => row(`studio/guide/${g.id}`, g.title, [tag(g), h('span', null, g.kind === 'packet' ? 'Study packet' : 'Study guide'), h('span', null, `Changed ${shortDate(g.updated_at)}`)])),
    group('Flashcards', decks, (k) => row(`studio/deck/${k.id}`, k.title, [tag(k), h('span', null, plural(k.card_count, 'card')), k.new_count > 0 && h('span', null, `${k.new_count} new`)],
      k.due_count ? button(`Review ${k.due_count}`, () => go(`studio/review/${k.id}`), { iconName: 'play' }) : h('span', { class: 'item-due' }, k.next_due ? `Next: ${relativeDay(k.next_due)}` : null))),
    group('Quizzes', quizzes, (q) => row(`studio/quiz/${q.id}`, q.title, [tag(q), h('span', null, plural(q.question_count, 'question')), q.attempt_count > 0 && h('span', null, `Best ${Math.round(q.best * 100)}%`)],
      button('Take', () => go(`studio/take/${q.id}`), { iconName: 'play' }))));
}

const gone = () => h('div', { class: 'page' }, empty('This isn’t here anymore', 'It may have been deleted.', button('Back to Study Studio', () => go('studio'))));
const head = (back, title, sub, ...actions) => h('header', { class: 'page-head' }, h('div', { class: 'row head-title' }, iconButton('left', 'Back', () => go(back)), h('div', null, h('h1', null, title), sub && h('p', { class: 'muted' }, sub))), h('div', { class: 'row' }, actions));

function editInfo(kind, x) {
  const title = h('input', { type: 'text', value: x.title, required: true, maxLength: 300 });
  const course = select([['', 'No course'], ...state.data.courses.map((c) => [String(c.id), c.code || c.name])], x.course_id ?? '');
  const d = openDialog({
    title: 'Name and course', cls: 'small', body: [field('Title', title), field('Course', course)],
    footer: [button('Cancel', () => d.close(), { style: 'quiet' }), button('Save', async () => {
      if (!title.reportValidity()) return;
      await call(`save${kind}`, { id: x.id, title: title.value, course_id: course.value || null });
      d.close();
      await refresh();
    }, { style: 'primary' })],
  });
}
const remove = (kind, x, back, message) => async () => {
  if (!await ask({ title: `Delete “${x.title}”?`, message })) return;
  await call(`delete${kind}`, x.id);
  await refresh();
  go(back);
};

// Guides and packets
async function guideView(id, editing) {
  const g = await call('guide', id);
  if (!g) return gone();
  if (editing) return guideEditor(g);
  return h('div', { class: 'page' },
    head('studio/guides', g.title, g.kind === 'packet' ? 'Study packet' : null,
      button('Edit', () => go(`studio/guide/${id}/edit`), { iconName: 'edit' }),
      button('Print', async () => { await call('printGuide', id); }, { iconName: 'print' }),
      button('Save as PDF', async () => {
        const file = await call('saveGuidePdf', id);
        if (file) toast('Saved as a PDF.', { action: { label: 'Show in folder', run: () => call('showSaved', file) } });
      }, { iconName: 'download' }),
      iconButton('trash', 'Delete', remove('Guide', g, 'studio/guides', 'This can’t be undone.'))),
    h('article', { class: `prose${g.kind === 'packet' ? ' packet' : ''}`, html: renderMarkdown(g.body.replace(/^#\s+.+\n+/, '')) }));
}

function guideEditor(g) {
  const title = h('input', { type: 'text', value: g.title, 'aria-label': 'Title', maxLength: 300, class: 'title-input' });
  const course = select([['', 'No course'], ...state.data.courses.map((c) => [String(c.id), c.code || c.name])], g.course_id ?? '', null, { 'aria-label': 'Course' });
  const box = h('textarea', { class: 'code editor', value: g.body, 'aria-label': 'Guide text', spellcheck: true });
  const preview = h('article', { class: `prose${g.kind === 'packet' ? ' packet' : ''}` });
  const draw = () => { preview.innerHTML = renderMarkdown(box.value); };
  let timer;
  let saved = JSON.stringify([title.value, course.value, box.value]);
  const dirty = () => JSON.stringify([title.value, course.value, box.value]) !== saved;
  const save = async () => {
    await call('saveGuide', { id: g.id, title: title.value, course_id: course.value || null, body: box.value });
    saved = JSON.stringify([title.value, course.value, box.value]);
  };
  box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(draw, 150); });
  draw();
  const done = async () => { await save(); await refresh(); go(`studio/guide/${g.id}`); };
  const el = h('div', { class: 'page wide editor-page' },
    h('header', { class: 'page-head' }, h('div', { class: 'row grow' }, title, course),
      h('div', { class: 'row' }, button('Cancel', async () => { if (dirty() && !await ask({ title: 'Discard your changes?', message: 'What you changed in this guide hasn’t been saved.', confirm: 'Discard', cancel: 'Keep editing' })) return; saved = null; discarded = true; go(`studio/guide/${g.id}`); }, { style: 'quiet' }), button('Save', done, { style: 'primary' }))),
    h('div', { class: 'split' }, box, h('div', { class: 'preview' }, preview)));
  let discarded = false;
  el.addEventListener('keydown', (e) => { if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); save().then(() => toast('Saved.'), (err) => toast(err.message, { bad: true })); } });
  // Leaving by the sidebar keeps the work instead of dropping it.
  return { el, hold: true, leave: () => { if (!discarded && dirty()) save().then(() => toast('Your changes to the guide were saved.')); } };
}

// Flashcards
async function deckView(id) {
  const deck = await call('deck', id);
  if (!deck) return gone();
  const now = Date.now();
  const due = deck.cards.filter((c) => c.due_at <= now).length;
  return h('div', { class: 'page' },
    head('studio/cards', deck.title, `${plural(deck.cards.length, 'card')}, ${due} ready to review`,
      due || !deck.cards.length ? button('Review', () => go(`studio/review/${id}`), { style: 'primary', iconName: 'play', disabled: !due }) : button('Practice all', () => go(`studio/review/${id}/all`), { iconName: 'play', title: 'Go through every card without waiting for its review date' }),
      button('Add a card', () => editCard(deck.id), { iconName: 'plus' }),
      iconButton('edit', 'Name and course', () => editInfo('Deck', deck)), iconButton('trash', 'Delete deck', remove('Deck', deck, 'studio/cards', 'Every card and its review history goes too. This can’t be undone.'))),
    deck.cards.length
      ? h('ul', { class: 'card-list' }, deck.cards.map((c) => h('li', null, h('button', { type: 'button', class: 'card-pair', title: 'Edit card', onclick: () => editCard(deck.id, c) }, h('span', { class: 'front' }, c.front), h('span', { class: 'back' }, c.back)),
        h('span', { class: 'item-due' }, !c.reviewed_at ? 'New' : c.due_at <= now ? 'Ready' : relativeDay(c.due_at)))))
      : empty('This deck is empty', 'Add a card to start.', button('Add a card', () => editCard(deck.id), { style: 'primary', iconName: 'plus' })));
}

function editCard(deckId, card = null) {
  const front = h('textarea', { rows: 3, value: card?.front ?? '', required: true });
  const back = h('textarea', { rows: 4, value: card?.back ?? '', required: true });
  const save = async (again) => {
    if (!front.reportValidity() || !back.reportValidity()) return;
    await call('saveCard', { id: card?.id, deck_id: deckId, front: front.value, back: back.value });
    if (again) { front.value = ''; back.value = ''; front.focus(); } else d.close();
    await refresh();
  };
  const d = openDialog({
    title: card ? 'Edit card' : 'Add a card', body: [field('Front', front), field('Back', back)],
    footer: [
      card ? button('Delete', async () => { await call('deleteCard', card.id); d.close(); await refresh(); }, { style: 'quiet' }) : button('Save and add another', () => save(true), { style: 'quiet' }),
      h('span', { class: 'grow' }), button('Save', () => save(false), { style: 'primary' }),
    ],
  });
}

async function reviewView(id, all) {
  const deck = await call('deck', id);
  if (!deck) return gone();
  const queue = deck.cards.filter((c) => all || c.due_at <= Date.now()).sort((a, b) => a.due_at - b.due_at);
  const total = queue.length;
  const el = h('div', { class: 'page session', tabIndex: -1 });
  const tally = { again: 0, hard: 0, good: 0, easy: 0 };
  let flipped = false;
  let busy = false;
  let finished = 0;

  const rate = async (rating) => {
    if (!flipped || busy || !queue.length) return;
    busy = true;
    try {
      const card = queue[0];
      const next = await call('reviewCard', card.id, rating);
      tally[rating]++;
      queue.shift();
      // A missed card comes back before the session ends.
      if (rating === 'again') queue.splice(Math.min(3, queue.length), 0, next);
      else finished++;
      flipped = false;
      draw();
    } catch (err) {
      toast(err.message, { bad: true });
    } finally {
      busy = false;
    }
  };
  const flip = () => { flipped = !flipped; draw(); };

  function draw() {
    const top = h('header', { class: 'session-head' }, iconButton('close', 'End session', leave), h('span', null, deck.title), h('span', { class: 'muted' }, `${finished} of ${total} done`));
    if (!queue.length) {
      el.replaceChildren(top, h('div', { class: 'session-end' }, h('h1', null, total ? 'Done for now' : 'Nothing to review'),
        h('p', { class: 'lead' }, total ? `You went through ${plural(total, 'card')}. ${tally.again ? `${plural(tally.again, 'miss', 'misses')} along the way.` : 'You knew every one.'}` : 'Every card in this deck is waiting for its next date.'),
        h('div', { class: 'row center' }, button('Back to the deck', leave, { style: 'primary' }))));
      return;
    }
    const card = queue[0];
    const times = previewIntervals(card);
    el.replaceChildren(top, h('div', { class: 'bar' }, h('i', { style: `width:${(finished / total) * 100}%` })),
      h('button', { type: 'button', class: `flash${flipped ? ' flipped' : ''}`, 'aria-label': flipped ? 'Back of the card' : 'Front of the card. Press to flip.', onclick: flip },
        h('span', { class: 'flash-side' }, flipped ? 'Answer' : 'Question'),
        flipped ? [h('span', { class: 'flash-front small' }, card.front), h('span', { class: 'flash-back' }, card.back)] : h('span', { class: 'flash-front' }, card.front)),
      flipped
        ? h('div', { class: 'ratings' }, [['again', 'Again'], ['hard', 'Hard'], ['good', 'Good'], ['easy', 'Easy']].map(([r, label], i) => h('button', { type: 'button', class: `rating ${r}`, onclick: () => rate(r) }, h('b', null, label), h('span', null, times[r]), h('kbd', null, String(i + 1)))))
        : h('div', { class: 'ratings' }, h('button', { type: 'button', class: 'btn primary flip', onclick: flip }, h('span', null, 'Show answer'), h('kbd', null, 'Space'))));
  }
  const leave = async () => { await refresh(); go(`studio/deck/${id}`); };
  const keys = (e) => {
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) flip(); }
    const r = ['again', 'hard', 'good', 'easy'][Number(e.key) - 1];
    if (r) rate(r);
  };
  window.addEventListener('keydown', keys);
  draw();
  return { el, hold: true, shown: () => el.focus(), leave: () => { window.removeEventListener('keydown', keys); if (finished || tally.again) refresh(); } };
}

// Quizzes
const KIND = { choice: 'Multiple choice', blank: 'Fill in the blank', short: 'Short answer' };

async function quizView(id) {
  const quiz = await call('quiz', id);
  if (!quiz) return gone();
  const last = quiz.attempts[0];
  const wrong = last ? last.answers.filter((a) => !a.correct && quiz.questions.some((q) => q.id === a.question_id)).length : 0;
  return h('div', { class: 'page' },
    head('studio/quizzes', quiz.title, plural(quiz.questions.length, 'question'),
      button('Take quiz', () => go(`studio/take/${id}`), { style: 'primary', iconName: 'play', disabled: !quiz.questions.length }),
      wrong ? button(`Retry ${wrong} missed`, () => go(`studio/take/${id}/missed`)) : null,
      iconButton('edit', 'Name and course', () => editInfo('Quiz', quiz)), iconButton('trash', 'Delete quiz', remove('Quiz', quiz, 'studio/quizzes', 'Its scores go too. This can’t be undone.'))),
    quiz.attempts.length ? h('section', { class: 'block' }, h('h2', null, 'Scores'), h('ul', { class: 'scores' }, quiz.attempts.slice(0, 8).map((a) => h('li', null, h('b', null, `${a.correct}/${a.total}`), h('span', { class: 'bar' }, h('i', { style: `width:${a.total ? (a.correct / a.total) * 100 : 0}%` })), h('span', { class: 'muted' }, new Date(a.finished_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })))))) : null,
    h('section', { class: 'block' }, h('h2', null, 'Questions'), h('p', { class: 'hint' }, 'Answers stay hidden until you open a question.'), h('ol', { class: 'questions' }, quiz.questions.map((q) => h('li', null, h('details', null,
      h('summary', null, h('span', { class: 'q-text' }, q.prompt), h('span', { class: 'muted' }, KIND[q.type])),
      q.type === 'choice' && h('ul', { class: 'choices-list' }, q.options.map((o) => h('li', { class: o === q.answer ? 'right' : '' }, o))),
      q.type !== 'choice' && h('p', null, h('b', null, 'Answer: '), q.answer.split('|').join(' or ')), q.explanation && h('p', { class: 'muted' }, q.explanation),
      button('Remove question', async () => {
        await call('saveQuiz', { id, questions: quiz.questions.filter((x) => x !== q) });
        await refresh();
      }, { style: 'quiet', iconName: 'trash' })))))));
}

async function takeView(id, only) {
  const quiz = await call('quiz', id);
  if (!quiz) return gone();
  const missed = new Set((quiz.attempts[0]?.answers ?? []).filter((a) => !a.correct).map((a) => a.question_id));
  let list = only === 'missed' && missed.size ? quiz.questions.filter((q) => missed.has(q.id)) : quiz.questions;
  let at = 0;
  let answers = [];
  let checked = null;
  let result = null;
  const el = h('div', { class: 'page session', tabIndex: -1 });
  const leave = () => go(`studio/quiz/${id}`);
  const right = () => answers.filter((a) => a.correct).length;

  const submit = (q, given, self) => {
    checked = { question_id: q.id, given, self, correct: isCorrect(q, given, self) };
    draw();
  };
  const next = async () => {
    const all = [...answers, checked];
    if (all.length >= list.length) result = await call('finishAttempt', id, all.map(({ question_id, given, self }) => ({ question_id, given, self })));
    answers = all;
    checked = null;
    at++;
    if (result) refresh();
    draw();
  };

  function draw() {
    const top = h('header', { class: 'session-head' }, iconButton('close', 'Leave quiz', async () => { if (result || !answers.length || await ask({ title: 'Leave this quiz?', message: 'This try won’t be scored.', confirm: 'Leave', cancel: 'Keep going' })) leave(); }), h('span', null, quiz.title), h('span', { class: 'muted' }, result ? 'Finished' : `${Math.min(at + 1, list.length)} of ${list.length}`));
    if (result) { el.replaceChildren(top, resultView()); return; }
    const q = list[at];
    const bar = h('div', { class: 'bar' }, h('i', { style: `width:${(at / list.length) * 100}%` }));
    el.replaceChildren(top, bar, h('div', { class: 'question' }, h('p', { class: 'q-kind' }, KIND[q.type]), promptOf(q), answerArea(q), checked ? feedback(q) : null));
    (el.querySelector('.next') ?? el.querySelector('.question input, .question textarea'))?.focus();
  }

  const promptOf = (q) => {
    const [first, ...rest] = q.prompt.split('\n');
    const parts = (rest.length ? rest.join('\n') : first).split(/_{3,}/);
    return h('div', { class: 'q-prompt' }, rest.length ? h('p', { class: 'q-lead' }, first) : null, h('h1', null, parts.flatMap((p, i) => (i ? [h('span', { class: 'gap', 'aria-label': 'blank' }), p] : [p]))));
  };

  function answerArea(q) {
    if (q.type === 'choice') {
      return h('div', { class: 'choices' }, q.options.map((o, i) => h('button', {
        type: 'button', disabled: Boolean(checked), class: `choice${checked ? (o === q.answer ? ' right' : o === checked.given ? ' wrong' : ' other') : ''}`, onclick: () => submit(q, o),
      }, h('kbd', null, 'ABCDEFGHIJ'[i]), h('span', null, o))));
    }
    if (q.type === 'blank') {
      const box = h('input', { type: 'text', value: checked?.given ?? '', disabled: Boolean(checked), placeholder: 'Your answer', 'aria-label': 'Your answer', spellcheck: false });
      return h('form', { class: 'blank-form', onsubmit: (e) => { e.preventDefault(); if (box.value.trim()) submit(q, box.value); } }, box, !checked && h('button', { class: 'btn primary' }, 'Check'), !checked && button('I don’t know', () => submit(q, ''), { style: 'quiet' }));
    }
    if (checked) return h('div', { class: 'compare' }, h('div', null, h('h3', null, 'You wrote'), h('p', null, checked.given || 'Nothing')), h('div', null, h('h3', null, 'Model answer'), h('p', null, q.answer)));
    const box = h('textarea', { rows: 5, placeholder: 'Write it as if you were explaining it to a friend', 'aria-label': 'Your answer' });
    const reveal = () => {
      const given = box.value.trim();
      el.querySelector('.question').replaceChildren(h('p', { class: 'q-kind' }, KIND[q.type]), promptOf(q),
        h('div', { class: 'compare' }, h('div', null, h('h3', null, 'You wrote'), h('p', null, given || 'Nothing')), h('div', null, h('h3', null, 'Model answer'), h('p', null, q.answer))),
        h('p', null, 'Did you get the main points?'), h('div', { class: 'row' }, button('I got it', () => submit(q, given, true), { style: 'primary' }), button('Not yet', () => submit(q, given, false))));
    };
    return h('div', { class: 'stack' }, box, h('div', { class: 'row' }, button('Compare with the answer', reveal, { style: 'primary' })));
  }

  const feedback = (q) => h('div', { class: `feedback ${checked.correct ? 'right' : 'wrong'}`, role: 'status' },
    h('p', null, h('b', null, checked.correct ? 'Correct.' : 'Not quite.'), !checked.correct && q.type !== 'short' ? ` The answer is ${q.answer.split('|')[0]}.` : ''), q.explanation && q.type !== 'short' && h('p', { class: 'muted' }, q.explanation),
    h('button', { type: 'button', class: 'btn primary next', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await next(); } catch (err) { b.disabled = false; toast(err.message, { bad: true }); } } }, h('span', null, at + 1 >= list.length ? 'See your score' : 'Next question')));

  function resultView() {
    const wrong = answers.filter((a) => !a.correct);
    const percent = Math.round((right() / answers.length) * 100);
    return h('div', { class: 'session-end' }, h('p', { class: 'score' }, `${percent}%`), h('h1', null, `${right()} of ${answers.length} right`),
      h('div', { class: 'row center' }, wrong.length ? button(`Retry ${wrong.length} missed`, () => { list = list.filter((q) => wrong.some((a) => a.question_id === q.id)); at = 0; answers = []; result = null; draw(); }, { style: 'primary' }) : null, button('Take it again', () => { list = quiz.questions; at = 0; answers = []; result = null; draw(); }), button('Done', leave, { style: wrong.length ? 'quiet' : 'primary' })),
      wrong.length ? h('section', { class: 'block review' }, h('h2', null, 'Go over these'), h('ul', { class: 'missed' }, wrong.map((a) => {
        const q = quiz.questions.find((x) => x.id === a.question_id);
        return h('li', null, h('p', { class: 'q-text' }, q.prompt), h('dl', null, h('dt', null, 'You said'), h('dd', null, a.given || 'No answer'), h('dt', null, 'Answer'), h('dd', { class: 'right' }, q.answer.split('|').join(' or '))), q.explanation && h('p', { class: 'muted' }, q.explanation));
      }))) : null);
  }

  const keys = (e) => {
    if (document.querySelector('dialog[open]') || result || checked || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    const q = list[at];
    const i = q?.type === 'choice' ? 'abcdefghij'.indexOf(e.key.toLowerCase()) : -1;
    if (i >= 0 && q.options[i] !== undefined) submit(q, q.options[i]);
  };
  window.addEventListener('keydown', keys);
  if (!list.length) return h('div', { class: 'page' }, empty('This quiz has no questions', 'Every question was removed.', button('Back', leave)));
  draw();
  return { el, hold: true, leave: () => window.removeEventListener('keydown', keys) };
}
