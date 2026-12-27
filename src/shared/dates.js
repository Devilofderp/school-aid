export const DAY = 86_400_000;

export const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
// Rounded, so a 23- or 25-hour day at a clock change still counts as one day.
export const dayDiff = (from, to) => Math.round((startOfDay(to) - startOfDay(from)) / DAY);
export const startOfWeek = (t) => addDays(startOfDay(t), -new Date(t).getDay());

const fmt = (options) => { const f = new Intl.DateTimeFormat('en-US', options); return (t) => f.format(t); };
export const timeLabel = fmt({ hour: 'numeric', minute: '2-digit' });
export const shortDate = fmt({ month: 'short', day: 'numeric' });
export const weekdayDate = fmt({ weekday: 'short', month: 'short', day: 'numeric' });
export const longDate = fmt({ weekday: 'long', month: 'long', day: 'numeric' });
export const monthLabel = fmt({ month: 'long', year: 'numeric' });
export const fullDateTime = fmt({ month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function relativeDay(t, now = Date.now()) {
  const n = dayDiff(now, t);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n < 0) return `${-n} days ago`;
  if (n < 7) return new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(t);
  return weekdayDate(t);
}

export function dueLabel(item, now = Date.now()) {
  if (item.due_at == null) return 'No due date';
  const day = relativeDay(item.due_at, now);
  return item.all_day ? day : `${day}, ${timeLabel(item.due_at)}`;
}

export const isOverdue = (item, now = Date.now()) => item.status !== 'done' && item.due_at != null && item.due_at < now;

// What the dashboard shows. "This week" is the next seven days after today, so a Saturday still
// shows what's coming.
export function dashboard(items, now = Date.now()) {
  const open = items.filter((i) => i.status !== 'done' && i.due_at != null).sort((a, b) => a.due_at - b.due_at);
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const week = addDays(today, 8);
  const isExam = (i) => i.type === 'exam' || i.type === 'quiz';
  return {
    overdue: open.filter((i) => i.due_at < now),
    today: open.filter((i) => i.due_at >= now && i.due_at < tomorrow),
    week: open.filter((i) => i.due_at >= tomorrow && i.due_at < week),
    exams: open.filter((i) => isExam(i) && i.due_at >= now).slice(0, 6),
    undated: items.filter((i) => i.status !== 'done' && i.due_at == null),
  };
}

export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const start = addDays(first.getTime(), -first.getDay());
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  return new Date(days[35]).getMonth() === month ? days : days.slice(0, 35);
}
