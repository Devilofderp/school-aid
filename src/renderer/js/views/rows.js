import { call, courseTag, h, icon, TYPE_NAMES } from '../ui.js';
import { refresh } from '../app.js';
import { dueLabel, isOverdue } from '/shared/dates.js';
import { editItem } from './item.js';

export function doneBox(item) {
  const done = item.status === 'done';
  return h('button', {
    class: `done-box${done ? ' on' : ''}`, type: 'button', role: 'checkbox', 'aria-checked': String(done), 'aria-label': `Mark ${item.title} ${done ? 'not done' : 'done'}`,
    onclick: async (e) => {
      e.stopPropagation();
      await call('saveItem', { id: item.id, status: done ? 'todo' : 'done' });
      await refresh();
    },
  }, icon('check', 14));
}

// One assignment, exam, quiz, reading or project, wherever it's listed.
export function itemRow(item, { showType = true, showCourse = true } = {}) {
  const late = isOverdue(item);
  const details = [
    showCourse && courseTag(item),
    showType && h('span', null, TYPE_NAMES[item.type]),
    item.subtask_count > 0 && h('span', null, `${item.subtask_done}/${item.subtask_count} steps`),
    item.file_count > 0 && h('span', { class: 'with-icon', title: 'Attached files' }, icon('clip', 13), String(item.file_count)),
    item.status === 'doing' && h('span', { class: 'accent' }, 'In progress'),
    item.feed_missing ? h('span', { class: 'warn', title: 'This was in Moodle before, but the last sync didn’t have it. Your teacher may have removed it.' }, 'No longer in Moodle') : null,
    item.grade != null && h('span', null, item.grade_max ? `${item.grade}/${item.grade_max}` : `Grade ${item.grade}`),
  ].filter(Boolean);
  return h('li', { class: `item${item.status === 'done' ? ' done' : ''}${late ? ' late' : ''}` },
    doneBox(item),
    h('button', { class: 'item-main', type: 'button', onclick: () => editItem(item.id) },
      h('span', { class: 'item-title' }, item.priority === 'high' && h('span', { class: 'flag', title: 'High priority' }, '!'), h('span', null, item.title)),
      h('span', { class: 'item-meta' }, details)),
    h('span', { class: 'item-due' }, dueLabel(item)));
}
