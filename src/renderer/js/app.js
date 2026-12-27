import { brandMark, button, call, h, icon, run } from './ui.js';
import { dashboardView } from './views/dashboard.js';
import { calendarView } from './views/calendar.js';
import { listView } from './views/list.js';
import { courseView, editCourse } from './views/course.js';
import { libraryView } from './views/library.js';
import { studioView } from './views/studio.js';
import { settingsView } from './views/settings.js';
import { readerView } from './views/reader.js';
import { openMoodle } from './views/moodle.js';
import { editItem } from './views/item.js';
import { isOverdue } from '/shared/dates.js';
import { DEFAULT_THEME } from '/shared/themes.js';

const VIEWS = {
  home: dashboardView, calendar: calendarView, work: listView, course: courseView, library: libraryView, studio: studioView, settings: settingsView, read: readerView,
};
const NAV = [['home', 'Dashboard', 'home'], ['calendar', 'Calendar', 'calendar'], ['work', 'Assignments', 'list'], ['library', 'Library', 'book'], ['studio', 'Study Studio', 'cards']];

export const state = { data: null, theme: DEFAULT_THEME, update: null };
const main = h('main', { id: 'main', tabIndex: -1 });
const side = h('nav', { class: 'side', 'aria-label': 'Main' });
let leaving = null;
let drawn = 0;

export const route = () => {
  const [view = 'home', ...args] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return { view: Object.hasOwn(VIEWS, view) ? view : 'home', args };
};
export const go = (path) => { if (location.hash === `#/${path}`) draw(); else location.hash = `/${path}`; };

export async function refresh() {
  state.data = await call('overview');
  await draw({ keep: true });
}

// A view can return `{ el, leave, keepOnRefresh }`; the reader and running quizzes hold on to
// their place while data changes around them.
let current = null;
async function draw({ keep = false } = {}) {
  const { view, args } = route();
  const key = `${view}/${args.join('/')}`;
  drawSide(view, args);
  if (keep && current?.key === key && current.hold) { current.update?.(); return; }
  const turn = ++drawn;
  const scroll = keep && current?.key === key ? main.scrollTop : 0;
  let out;
  try {
    out = await VIEWS[view](args);
  } catch (err) {
    out = h('div', { class: 'page' }, h('div', { class: 'empty' }, h('h3', null, 'This page could not open'), h('p', null, err.message), button('Go to the dashboard', () => go('home'))));
  }
  if (turn !== drawn) { out?.leave?.(); return; }
  leaving?.();
  current = { key, hold: out.hold ?? false, update: out.update, onUpdate: out.onUpdate };
  leaving = out.leave ?? null;
  main.className = view;
  main.replaceChildren(out.el ?? out);
  main.scrollTop = scroll;
  out.shown?.();
}

function drawSide(view, args) {
  const { courses, items, feeds } = state.data;
  const late = items.filter((i) => isOverdue(i)).length;
  const link = (path, label, iconName, active, badge) => h('a', { href: `#/${path}`, class: 'nav', 'aria-current': active ? 'page' : null }, icon(iconName), h('span', null, label), badge ? h('span', { class: 'badge', title: `${badge} overdue` }, String(badge)) : null);
  const feedProblem = feeds.some((f) => f.last_error);
  side.replaceChildren(
    h('div', { class: 'brand' }, brandMark(), 'School Aid'),
    h('div', { class: 'side-scroll' },
      NAV.map(([path, label, i]) => link(path, label, i, view === path, path === 'work' ? late : 0)),
      h('div', { class: 'side-head' }, h('span', null, 'Courses'), h('button', { class: 'icon-btn', type: 'button', title: 'Add a course', 'aria-label': 'Add a course', onclick: () => editCourse() }, icon('plus', 16))),
      courses.map((c) => h('a', { href: `#/course/${c.id}`, class: 'nav course', 'aria-current': view === 'course' && Number(args[0]) === c.id ? 'page' : null, style: `--c:${c.color}`, title: c.name }, h('span', { class: 'dot' }), h('span', null, c.code || c.name))),
      !courses.length && h('p', { class: 'side-note' }, 'Your courses show up here.')),
    h('div', { class: 'side-foot' },
      state.update?.status === 'ready' && h('button', {
        class: 'nav update-ready',
        type: 'button',
        title: `Installs version ${state.update.availableVersion} and opens School Aid again`,
        onclick: () => run(null, () => call('installUpdate')),
      }, icon('download'), h('span', null, 'Restart to update')),
      h('button', { class: 'nav', type: 'button', onclick: () => openMoodle() }, icon('sync'), h('span', null, 'Moodle Sync'), feedProblem ? h('span', { class: 'badge', title: 'The last sync had a problem' }, '!') : null),
      link('settings', 'Settings', 'gear', view === 'settings')));
}

export function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  for (const input of document.querySelectorAll('input[name="theme"]')) input.checked = input.value === theme;
}

export function applyUpdate(update) {
  state.update = update;
  if (state.data) {
    const { view, args } = route();
    drawSide(view, args);
  }
  current?.onUpdate?.(update);
}

window.addEventListener('hashchange', () => draw());
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 'n' && !document.querySelector('dialog[open]')) {
    e.preventDefault();
    editItem();
  }
});
// Files dropped outside a drop area would otherwise replace the app.
for (const type of ['dragover', 'drop']) window.addEventListener(type, (e) => e.preventDefault());

let waiting = null;
window.school.on((name, value) => {
  if (name === 'theme') { applyTheme(value); return; }
  if (name === 'update') { applyUpdate(value); return; }
  clearTimeout(waiting);
  waiting = setTimeout(() => run(null, refresh), 120);
});

const [settings, data, update] = await Promise.all([call('settings'), call('overview'), call('updateState')]);
applyTheme(settings.theme);
state.data = data;
state.update = update;
document.getElementById('app').append(h('div', { class: 'drag' }), side, main);
await draw();
