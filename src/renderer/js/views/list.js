import { button, empty, h, icon, select, STATUS_NAMES, TYPE_NAMES } from '../ui.js';
import { state } from '../app.js';
import { isOverdue, relativeDay, startOfDay, startOfWeek, addDays, monthLabel } from '/shared/dates.js';
import { itemRow } from './rows.js';
import { editItem } from './item.js';

// Kept while the app is open, so coming back to the list doesn't lose the filters.
const filter = { text: '', course: '', type: '', status: 'open' };

export function matchItems(items, f, now = Date.now()) {
  const words = f.text.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((i) => {
    if (f.course && String(i.course_id ?? 'none') !== f.course) return false;
    if (f.type && i.type !== f.type) return false;
    if (f.status === 'open' && i.status === 'done') return false;
    if (f.status === 'overdue' && !isOverdue(i, now)) return false;
    if (['todo', 'doing', 'done'].includes(f.status) && i.status !== f.status) return false;
    const hay = `${i.title} ${i.course_name ?? ''} ${i.course_code ?? ''} ${i.prompt} ${i.notes}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export function groupByTime(items, now = Date.now()) {
  const today = startOfDay(now);
  const week = addDays(startOfWeek(now), 7);
  const next = addDays(week, 7);
  const groups = new Map();
  const nameOf = (i) => {
    if (i.due_at == null) return 'No due date';
    if (isOverdue(i, now)) return 'Overdue';
    if (i.due_at < today) return 'Earlier';
    if (i.due_at < addDays(today, 1)) return relativeDay(i.due_at, now);
    if (i.due_at < week) return 'Later this week';
    if (i.due_at < next) return 'Next week';
    return monthLabel(i.due_at);
  };
  for (const i of items) {
    const n = nameOf(i);
    groups.set(n, [...(groups.get(n) ?? []), i]);
  }
  return [...groups];
}

export function listView() {
  const { items, courses } = state.data;
  const results = h('div', { class: 'results' });
  const box = h('input', { type: 'search', placeholder: 'Search titles, notes and instructions', 'aria-label': 'Search', value: filter.text, oninput: () => { filter.text = box.value; draw(); } });
  const pick = (key, options, label) => select(options, filter[key], (v) => { filter[key] = v; draw(); }, { 'aria-label': label });

  function draw() {
    const found = matchItems(items, filter);
    const filtered = filter.text || filter.course || filter.type || filter.status !== 'open';
    if (!found.length) {
      results.replaceChildren(items.length
        ? empty(filtered ? 'Nothing matches' : 'All done', filtered ? 'Try fewer filters or a different search.' : 'Every assignment is finished.', filtered && button('Clear filters', () => { Object.assign(filter, { text: '', course: '', type: '', status: 'open' }); box.closest('.page').replaceWith(listView()); }))
        : empty('No assignments yet', 'Add one here, or connect Moodle to bring them all in.', button('Add', () => editItem(), { style: 'primary', iconName: 'plus' })));
      return;
    }
    results.replaceChildren(...groupByTime(found).map(([name, list]) => h('section', { class: `block${name === 'Overdue' ? ' overdue' : ''}` },
      h('h2', null, name, h('span', { class: 'count' }, String(list.length))), h('ul', { class: 'items' }, list.map((i) => itemRow(i))))));
  }
  draw();

  return h('div', { class: 'page' },
    h('header', { class: 'page-head' }, h('h1', null, 'Assignments'), button('Add', () => editItem(), { style: 'primary', iconName: 'plus' })),
    h('div', { class: 'filters' },
      h('label', { class: 'search' }, icon('search', 16), box),
      pick('course', [['', 'All courses'], ...courses.map((c) => [String(c.id), c.code || c.name]), ['none', 'No course']], 'Course'),
      pick('type', [['', 'All types'], ...Object.entries(TYPE_NAMES)], 'Type'),
      pick('status', [['open', 'Not done'], ['overdue', 'Overdue'], ...Object.entries(STATUS_NAMES), ['', 'Everything']], 'Status')),
    results);
}
