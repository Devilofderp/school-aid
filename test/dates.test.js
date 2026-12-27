import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboard, dayDiff, dueLabel, monthGrid, relativeDay } from '../src/shared/dates.js';

const at = (...a) => new Date(...a).getTime();
const now = at(2026, 11, 26, 12, 0); // a Saturday

test('the dashboard sorts work into overdue, today, this week and exams', () => {
  const item = (id, due_at, extra = {}) => ({ id, due_at, status: 'todo', type: 'assignment', ...extra });
  const d = dashboard([
    item('late', at(2026, 11, 26, 9)), item('done', at(2026, 11, 20), { status: 'done' }), item('today', at(2026, 11, 26, 23, 59)),
    item('sunday', at(2026, 11, 27, 9)), item('edge', at(2027, 0, 2, 23, 59)), item('after', at(2027, 0, 3, 0, 0)),
    item('exam', at(2027, 1, 1), { type: 'exam' }), item('old exam', at(2026, 10, 1), { type: 'exam' }), item('none', null),
  ], now);
  const ids = (l) => l.map((i) => i.id);
  assert.deepEqual(ids(d.overdue), ['old exam', 'late']);
  assert.deepEqual(ids(d.today), ['today']);
  assert.deepEqual(ids(d.week), ['sunday', 'edge']);
  assert.deepEqual(ids(d.exams), ['exam']);
  assert.deepEqual(ids(d.undated), ['none']);
});

test('day names and labels', () => {
  assert.equal(relativeDay(at(2026, 11, 26, 1), now), 'Today');
  assert.equal(relativeDay(at(2026, 11, 27, 23), now), 'Tomorrow');
  assert.equal(relativeDay(at(2026, 11, 23), now), '3 days ago');
  assert.equal(relativeDay(at(2026, 11, 30), now), 'Wednesday');
  assert.equal(dueLabel({ due_at: at(2026, 11, 27, 17, 5), all_day: 0 }, now).replace(/\s/g, ' '), 'Tomorrow, 5:05 PM');
  assert.equal(dueLabel({ due_at: at(2026, 11, 27, 23, 59), all_day: 1 }, now), 'Tomorrow');
  assert.equal(dueLabel({ due_at: null }, now), 'No due date');
});

test('clock changes do not shift days', () => {
  assert.equal(dayDiff(at(2027, 2, 13, 12), at(2027, 2, 15, 1)), 2);
  assert.equal(dayDiff(at(2026, 9, 31, 12), at(2026, 10, 2, 1)), 2);
  for (const [y, m] of [[2027, 2], [2026, 10], [2026, 1], [2026, 7]]) {
    const days = monthGrid(y, m);
    assert.ok(days.every((d) => new Date(d).getHours() === 0));
    assert.equal(new Set(days.map((d) => new Date(d).toDateString())).size, days.length);
    assert.equal(days.filter((d) => new Date(d).getMonth() === m).length, new Date(y, m + 1, 0).getDate());
  }
});
