import { button, call, courseTag, h, plural, TYPE_NAMES } from '../ui.js';
import { go, state } from '../app.js';
import { dashboard, dayDiff, longDate, relativeDay, startOfDay, timeLabel, weekdayDate } from '/shared/dates.js';
import { itemRow } from './rows.js';
import { editItem } from './item.js';
import { editCourse } from './course.js';
import { openMoodle } from './moodle.js';

export function dashboardView() {
  const { items, courses, decks } = state.data;
  if (!courses.length && !items.length) return welcome();
  const now = Date.now();
  const d = dashboard(items, now);

  const section = (title, list, extra = {}) => h('section', { class: `block ${extra.cls ?? ''}` },
    h('h2', null, title, list.length ? h('span', { class: 'count' }, String(list.length)) : null),
    list.length ? h('ul', { class: 'items' }, list.map((i) => itemRow(i))) : h('p', { class: 'nothing' }, extra.none));

  const week = [];
  for (const item of d.week) {
    const day = startOfDay(item.due_at);
    if (week.at(-1)?.day !== day) week.push({ day, list: [] });
    week.at(-1).list.push(item);
  }

  return h('div', { class: 'page' },
    h('header', { class: 'page-head' },
      h('div', null, h('h1', null, longDate(now)), h('p', { class: 'muted' }, summary(d))),
      h('div', { class: 'row' }, button('Add', () => editItem(), { style: 'primary', iconName: 'plus', title: 'Add an assignment, exam or reading (Ctrl+N)' }))),
    h('div', { class: 'dash' },
      h('div', { class: 'dash-main' },
        d.overdue.length ? section('Overdue', d.overdue, { cls: 'overdue' }) : null,
        section('Today', d.today, { none: 'Nothing due for the rest of today.' }),
        h('section', { class: 'block' },
          h('h2', null, 'This week', d.week.length ? h('span', { class: 'count' }, String(d.week.length)) : null),
          week.length
            ? week.map(({ day, list }) => h('div', { class: 'day-group' }, h('h3', null, dayDiff(now, day) === 1 ? `Tomorrow, ${weekdayDate(day)}` : weekdayDate(day)), h('ul', { class: 'items' }, list.map((i) => itemRow(i)))))
            : h('p', { class: 'nothing' }, 'The next seven days are clear.')),
        d.undated.length ? section('No due date', d.undated) : null),
      h('aside', { class: 'dash-side' },
        examBlock(d.exams, now),
        cardsBlock(decks),
        progressBlock(courses))));
}

function summary(d) {
  const parts = [];
  if (d.overdue.length) parts.push(`${d.overdue.length} overdue`);
  if (d.today.length) parts.push(`${d.today.length} due today`);
  if (d.week.length) parts.push(`${d.week.length} due in the next seven days`);
  return parts.length ? `${parts.join(', ')}.` : 'You’re caught up.';
}

function examBlock(exams, now) {
  return h('section', { class: 'block' },
    h('h2', null, 'Upcoming exams'),
    exams.length
      ? h('ul', { class: 'exams' }, exams.map((e) => {
        const days = dayDiff(now, e.due_at);
        return h('li', null, h('button', { type: 'button', class: 'exam', onclick: () => editItem(e.id) },
          h('span', { class: `days${days <= 3 ? ' soon' : ''}` }, h('b', null, days === 0 ? 'Now' : String(days)), h('small', null, days === 0 ? 'today' : days === 1 ? 'day' : 'days')),
          h('span', { class: 'exam-text' }, h('span', { class: 'exam-title' }, e.title),
            h('span', { class: 'item-meta' }, courseTag(e), h('span', null, e.type === 'quiz' ? TYPE_NAMES.quiz : null, e.type === 'quiz' ? ', ' : null, days < 7 ? relativeDay(e.due_at, now) : weekdayDate(e.due_at), e.all_day ? null : `, ${timeLabel(e.due_at)}`)))));
      }))
      : h('p', { class: 'nothing' }, 'No exams or quizzes on the calendar.'));
}

function cardsBlock(decks) {
  const due = decks.filter((k) => k.due_count > 0);
  if (!decks.length) return null;
  const total = due.reduce((n, k) => n + k.due_count, 0);
  return h('section', { class: 'block' },
    h('h2', null, 'Flashcards'),
    total
      ? h('div', { class: 'review-now' }, h('p', null, `${plural(total, 'card')} ready to review in ${plural(due.length, 'deck')}.`), button('Review', () => go(due.length === 1 ? `studio/review/${due[0].id}` : 'studio/cards'), { iconName: 'play' }))
      : h('p', { class: 'nothing' }, 'No cards to review right now.'));
}

function progressBlock(courses) {
  const active = courses.filter((c) => c.item_count);
  return h('section', { class: 'block' },
    h('h2', null, 'Course progress'),
    active.length
      ? h('ul', { class: 'progress-list' }, active.map((c) => h('li', null, h('a', { href: `#/course/${c.id}`, style: `--c:${c.color}` },
        h('span', { class: 'progress-top' }, h('span', { class: 'progress-name' }, c.name), h('span', { class: 'muted' }, `${c.done_count} of ${c.item_count} done`)),
        h('span', { class: 'bar', role: 'img', 'aria-label': `${Math.round((c.done_count / c.item_count) * 100)}% done` }, h('i', { style: `width:${(c.done_count / c.item_count) * 100}%` }))))))
      : h('p', { class: 'nothing' }, 'Add work to a course to see how far along you are.'));
}

function welcome() {
  const step = (title, text, action) => h('li', null, h('div', null, h('h3', null, title), h('p', null, text)), action);
  return h('div', { class: 'page' }, h('div', { class: 'welcome' },
    h('h1', null, 'Welcome to School Aid'),
    h('p', { class: 'lead' }, 'Your deadlines, readings and study material in one place. Everything stays on this PC.'),
    h('ol', { class: 'start-steps' },
      step('Bring in your Moodle calendar', 'Adds your courses and every due date, and keeps them up to date.', button('Connect Moodle', () => openMoodle(), { style: 'primary', iconName: 'sync' })),
      step('Or add a course yourself', 'Give it a name and a color, then add work to it.', button('Add a course', () => editCourse(), { iconName: 'plus' })),
      step('Add a reading', 'Drop in a PDF or ebook to read it here and turn it into flashcards or a quiz.', button('Open the library', () => go('library'), { iconName: 'book' })))));
}
