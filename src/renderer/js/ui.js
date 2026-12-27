// Small building blocks every view uses: elements, icons, dialogs, toasts and calls to the app.

export async function call(name, ...args) {
  const res = await window.school.call(name, ...args);
  if (!res.ok) throw new Error(res.error);
  return res.value;
}

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'class') el.className = value;
    else if (key === 'style') el.style.cssText = value;
    else if (key === 'html') el.innerHTML = value; // only ever escaped Markdown output
    else if (key === 'data') Object.assign(el.dataset, value);
    else if (key in el && key !== 'list' && key !== 'form') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...flat(children));
  return el;
}
const flat = (list) => list.flat(Infinity).filter((c) => c != null && c !== false && c !== '');

const ICONS = {
  home: 'M3 11 12 4l9 7M5.5 9.5V20h13V9.5M10 20v-6h4v6',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  list: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 1.6-2M4 12l1 1 1.6-2M4 18l1 1 1.6-2',
  book: 'M5 4.5h10.5A2.5 2.5 0 0 1 18 7v13H7.5A2.5 2.5 0 0 1 5 17.500zM5 17.500A2.500 2.500 0 0 1 7.500 15H18',
  cards: 'M7 8h13v11H7zM4 16V5h12',
  sync: 'M20 11a8 8 0 0 0-14.300-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14.300 4L20 15M20 20v-5h-5',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 3v2.500M12 18.500V21M4.200 7.500l2.200 1.250M17.600 15.250l2.200 1.250M4.200 16.500l2.200-1.250M17.600 8.750l2.200-1.250',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6 6 18',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  search: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.300 15.300 20 20',
  check: 'M5 12.500l4.500 4.500L19 7',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  edit: 'M4 20l1-4L16.500 4.500l3 3L8 19zM14 7l3 3',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  clip: 'M19 11.500l-7.300 7.300a4.500 4.500 0 0 1-6.400-6.400l7.800-7.800a3 3 0 0 1 4.300 4.300l-7.700 7.700a1.500 1.500 0 0 1-2.200-2.200L14 8',
  bookmark: 'M7 4h10v16l-5-4-5 4z',
  pen: 'M4 20h16M7 16l-1-3 8-9 4 3.500L10 16z',
  print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  download: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  play: 'M8 5l11 7-11 7z',
  bolt: 'M13 3 5 14h6l-1 7 8-11h-6z',
  text: 'M5 6h14M12 6v13M9 19h6',
  panel: 'M4 5h16v14H4zM15 5v14',
  alert: 'M12 4 3 20h18zM12 10v4M12 17v.5',
  link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700L12 17',
};

export function icon(name, size = 18) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

export function brandMark() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('class', 'mark');
  svg.setAttribute('aria-hidden', 'true');
  const book = document.createElementNS(ns, 'path');
  book.setAttribute('d', 'M8 14c9-3 17-2 24 3 7-5 15-6 24-3v36c-9-3-17-2-24 3-7-5-15-6-24-3z');
  book.setAttribute('fill', 'currentColor');
  const spine = document.createElementNS(ns, 'path');
  spine.setAttribute('d', 'M32 17v36');
  spine.setAttribute('stroke', 'var(--side)');
  spine.setAttribute('stroke-width', '3');
  const check = document.createElementNS(ns, 'path');
  check.setAttribute('d', 'M39 33l5 5 9-11');
  check.setAttribute('fill', 'none');
  check.setAttribute('stroke', 'var(--side)');
  check.setAttribute('stroke-width', '4.5');
  check.setAttribute('stroke-linecap', 'round');
  check.setAttribute('stroke-linejoin', 'round');
  svg.append(book, spine, check);
  return svg;
}

// `style`: primary, quiet, danger or nothing.
export function button(label, onClick, { style = '', iconName = null, title = null, disabled = false, type = 'button' } = {}) {
  return h('button', { class: `btn ${style}`, type, title, disabled, onclick: onClick && ((e) => run(e.currentTarget, () => onClick(e))) }, iconName && icon(iconName, 16), label && h('span', null, label));
}
export function iconButton(name, label, onClick, { pressed = null, cls = '' } = {}) {
  return h('button', { class: `icon-btn ${cls}`, type: 'button', title: label, 'aria-label': label, 'aria-pressed': pressed == null ? null : String(pressed), onclick: (e) => run(e.currentTarget, () => onClick(e)) }, icon(name));
}

// Shows failures instead of losing them, and keeps a button from being pressed twice.
export async function run(el, fn) {
  if (el?.dataset?.busy) return undefined;
  try {
    const out = fn();
    if (!(out instanceof Promise)) return out;
    if (el) { el.dataset.busy = '1'; el.setAttribute('aria-busy', 'true'); }
    return await out;
  } catch (err) {
    toast(err.message, { bad: true });
    return undefined;
  } finally {
    if (el) { delete el.dataset.busy; el.removeAttribute('aria-busy'); }
  }
}

let toasts;
export function toast(message, { bad = false, action = null } = {}) {
  if (!toasts) document.body.append((toasts = h('div', { class: 'toasts', popover: 'manual', role: 'status' })));
  const el = h('div', { class: `toast${bad ? ' bad' : ''}` }, h('span', null, message),
    action && h('button', { class: 'btn quiet', type: 'button', onclick: () => { el.remove(); run(null, action.run); } }, action.label),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Dismiss', onclick: () => el.remove() }, icon('close', 14)));
  toasts.append(el);
  // Reopened each time so it sits above any dialog opened since.
  if (toasts.matches(':popover-open')) toasts.hidePopover();
  toasts.showPopover();
  setTimeout(() => { el.remove(); if (!toasts.children.length && toasts.matches(':popover-open')) toasts.hidePopover(); }, bad ? 9000 : 5000);
}

// `guard` can stop the dialog from closing (unsaved changes).
export function openDialog({ title, body, footer = null, cls = '', guard = null, onClose = null }) {
  const close = () => { if (dialog.open) dialog.close(); };
  const tryClose = async () => { if (!guard || await guard()) close(); };
  const dialog = h('dialog', { class: `dialog ${cls}`, 'aria-label': title },
    h('header', { class: 'dialog-head' }, h('h2', null, title), iconButton('close', 'Close', tryClose)),
    h('div', { class: 'dialog-body' }, body),
    footer && h('footer', { class: 'dialog-foot' }, footer));
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); tryClose(); });
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (e) => { pressedOutside = e.target === dialog; });
  dialog.addEventListener('click', (e) => { if (e.target === dialog && pressedOutside) tryClose(); });
  dialog.addEventListener('close', () => { dialog.remove(); onClose?.(); });
  document.body.append(dialog);
  dialog.showModal();
  return { dialog, close, tryClose };
}

export function ask({ title, message, confirm = 'Delete', cancel = 'Cancel', danger = true, option = null }) {
  return new Promise((resolve) => {
    let answer = null;
    const box = option && h('input', { type: 'checkbox' });
    const d = openDialog({
      title, cls: 'small',
      body: [h('p', { class: 'muted' }, message), option && h('label', { class: 'check' }, box, h('span', null, option))],
      footer: [
        button(cancel, () => d.close(), { style: 'quiet' }),
        button(confirm, () => { answer = { option: box?.checked ?? false }; d.close(); }, { style: danger ? 'danger' : 'primary' }),
      ],
      onClose: () => resolve(answer),
    });
  });
}

export function field(label, control, { hint = null, cls = '' } = {}) {
  return h('label', { class: `field ${cls}` }, h('span', { class: 'field-label' }, label), control, hint && h('span', { class: 'hint' }, hint));
}
export function select(options, value, onChange = null, props = {}) {
  const el = h('select', { ...props, onchange: onChange && (() => onChange(el.value)) }, options.map(([v, label]) => h('option', { value: v }, label)));
  el.value = value ?? '';
  return el;
}
export function tabs(options, value, onPick, label = 'Views') {
  return h('div', { class: 'tabs', role: 'tablist', 'aria-label': label }, options.map(([v, text, count]) => h('button', {
    type: 'button', role: 'tab', class: 'tab', 'aria-selected': String(v === value), onclick: () => onPick(v),
  }, text, count != null && h('span', { class: 'count' }, String(count)))));
}
export function empty(title, message, ...actions) {
  return h('div', { class: 'empty' }, h('h3', null, title), h('p', null, message), actions.length ? h('div', { class: 'row center' }, actions) : null);
}
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const courseTag = (x) => (x.course_name ? h('span', { class: 'course-tag', style: `--c:${x.course_color}` }, x.course_code || x.course_name) : null);
export const fileSize = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`);
export const TYPE_NAMES = { assignment: 'Assignment', exam: 'Exam', quiz: 'Quiz', reading: 'Reading', project: 'Project' };
export const STATUS_NAMES = { todo: 'To do', doing: 'In progress', done: 'Done' };

// Lets a whole area take dropped files.
export function dropZone(el, onPaths) {
  let inside = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  el.addEventListener('dragenter', (e) => { if (hasFiles(e)) { inside++; el.classList.add('dropping'); } });
  el.addEventListener('dragleave', () => { if (inside && --inside === 0) el.classList.remove('dropping'); });
  el.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  el.addEventListener('drop', (e) => {
    inside = 0;
    el.classList.remove('dropping');
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const paths = [...e.dataTransfer.files].map((f) => window.school.pathOf(f)).filter(Boolean);
    if (paths.length) run(el, () => onPaths(paths));
  });
  return el;
}

export function reportFiles({ added, failed }, word = 'reading') {
  if (added.length) toast(`Added ${plural(added.length, word)}.`);
  for (const f of failed) toast(f, { bad: true });
}
