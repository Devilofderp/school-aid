import { button, h, iconButton, plural } from '../ui.js';
import { go, state } from '../app.js';
import { addDays, dayDiff, isOverdue, longDate, monthGrid, monthLabel, relativeDay, startOfDay, timeLabel, weekdayDate } from '/shared/dates.js';
import { itemRow } from './rows.js';
import { editItem } from './item.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const AGENDA_DAYS = 30;

// Address: calendar/<year>-<month>/<day start in ms>
export function calendarView([month, picked]) {
  const now = Date.now();
  const today = startOfDay(now);
  const [y, m] = /^\d{4}-\d{1,2}$/.test(month ?? '') ? month.split('-').map(Number) : [new Date(now).getFullYear(), new Date(now).getMonth() + 1];
  const selected = Number(picked) || null;
  const byDay = new Map();
  for (const i of state.data.items) {
    if (i.due_at == null) continue;
    const day = startOfDay(i.due_at);
    byDay.set(day, [...(byDay.get(day) ?? []), i]);
  }
  const path = (year, mon, day = '') => { const d = new Date(year, mon - 1, 1); return `calendar/${d.getFullYear()}-${d.getMonth() + 1}${day ? `/${day}` : ''}`; };

  const cell = (day) => {
    const list = byDay.get(day) ?? [];
    const outside = new Date(day).getMonth() !== m - 1;
    const label = `${longDate(day)}, ${list.length ? plural(list.length, 'item') : 'nothing due'}`;
    return h('div', { class: `cell${outside ? ' outside' : ''}${day === today ? ' today' : ''}${day === selected ? ' selected' : ''}` },
      h('button', { type: 'button', class: 'cell-day', 'aria-label': label, 'aria-pressed': String(day === selected), onclick: () => go(day === selected ? path(y, m) : path(y, m, day)), ondblclick: () => editItem(null, { due_at: addDays(day, 1) - 60_000 }) }, h('span', null, String(new Date(day).getDate()))),
      h('div', { class: 'cell-items' }, list.slice(0, list.length > 3 ? 2 : 3).map((i) => h('button', {
        type: 'button', class: `chip${['exam', 'quiz'].includes(i.type) ? ' big' : ''}${i.status === 'done' ? ' done' : ''}${isOverdue(i, now) ? ' late' : ''}`, style: `--c:${i.course_color ?? 'var(--muted)'}`, title: `${i.title}${i.all_day ? '' : `, ${timeLabel(i.due_at)}`}`, onclick: () => editItem(i.id),
      }, i.title)), list.length > 3 && h('button', { type: 'button', class: 'more', onclick: () => go(path(y, m, day)) }, `${list.length - 2} more`)));
  };

  return h('div', { class: 'page wide calendar-page' },
    h('header', { class: 'page-head' },
      h('div', { class: 'row' }, h('h1', { class: 'month' }, monthLabel(new Date(y, m - 1, 1))),
        iconButton('left', 'Previous month', () => go(path(y, m - 1))), iconButton('right', 'Next month', () => go(path(y, m + 1))),
        button('Today', () => go('calendar'), { style: 'quiet' })),
      button('Add', () => editItem(null, selected ? { due_at: addDays(selected, 1) - 60_000 } : {}), { style: 'primary', iconName: 'plus' })),
    h('div', { class: 'cal' },
      h('div', { class: 'month-grid' }, WEEKDAYS.map((d) => h('div', { class: 'weekday' }, d)), h('div', { class: 'cells' }, monthGrid(y, m - 1).map(cell))),
      agenda({ selected, today, byDay, now })));
}

function agenda({ selected, today, byDay, now }) {
  const days = selected ? [selected] : [...byDay.keys()].filter((d) => d >= today && dayDiff(today, d) <= AGENDA_DAYS).sort((a, b) => a - b);
  const groups = days.map((day) => ({ day, list: byDay.get(day) ?? [] })).filter((g) => g.list.length);
  const name = (day) => { const r = relativeDay(day, now); return ['Today', 'Tomorrow'].includes(r) ? `${r}, ${weekdayDate(day)}` : weekdayDate(day); };
  return h('aside', { class: 'agenda' },
    h('h2', null, selected ? weekdayDate(selected) : 'Agenda'),
    groups.length
      ? groups.map((g) => h('div', { class: 'day-group' }, selected ? null : h('h3', null, name(g.day)), h('ul', { class: 'items tight' }, g.list.map((i) => itemRow(i, { showType: false })))))
      : h('p', { class: 'nothing' }, selected ? 'Nothing due this day.' : `Nothing due in the next ${AGENDA_DAYS} days.`));
}
