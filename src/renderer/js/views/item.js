import { ask, button, call, dropZone, field, fileSize, h, icon, iconButton, openDialog, select, STATUS_NAMES, toast, TYPE_NAMES } from '../ui.js';
import { go, refresh, state } from '../app.js';
import { openBuilder } from './builder.js';

const two = (n) => String(n).padStart(2, '0');
const dateValue = (t) => { if (t == null) return ''; const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const timeValue = (t) => { if (t == null) return ''; const d = new Date(t); return `${two(d.getHours())}:${two(d.getMinutes())}`; };

export async function editItem(id = null, preset = {}) {
  const item = id ? await call('item', id) : { type: 'assignment', title: '', status: 'todo', priority: 'normal', prompt: '', notes: '', subtasks: [], files: [], due_at: null, all_day: 0, ...preset };
  if (!item) { toast('That item no longer exists.', { bad: true }); return; }

  const title = h('input', { type: 'text', value: item.title, required: true, maxLength: 300, placeholder: 'Essay 1, Chapter 4 quiz…' });
  const course = select([['', 'No course'], ...state.data.courses.map((c) => [String(c.id), c.code ? `${c.code}: ${c.name}` : c.name])], item.course_id ?? '');
  const type = select(Object.entries(TYPE_NAMES), item.type);
  const status = select(Object.entries(STATUS_NAMES), item.status);
  const priority = select([['low', 'Low'], ['normal', 'Normal'], ['high', 'High']], item.priority);
  const date = h('input', { type: 'date', value: dateValue(item.due_at), max: '2100-12-31' });
  const time = h('input', { type: 'time', value: item.all_day ? '' : timeValue(item.due_at) });
  const number = (value, placeholder) => h('input', { type: 'number', step: 'any', min: 0, value: value ?? '', placeholder });
  const grade = number(item.grade, '');
  const gradeMax = number(item.grade_max, '100');
  const weight = number(item.weight, '');
  const prompt = h('textarea', { rows: 6, value: item.prompt, placeholder: 'Paste the instructions here' });
  const notes = h('textarea', { rows: 4, value: item.notes });

  // Steps
  const steps = h('ul', { class: 'steps' });
  const addStep = (s = { title: '', done: 0 }, focus = false) => {
    const box = h('input', { type: 'checkbox', checked: Boolean(s.done), 'aria-label': 'Step done' });
    const text = h('input', {
      type: 'text', value: s.title, placeholder: 'Next step', 'aria-label': 'Step',
      onkeydown: (e) => {
        if (e.key === 'Enter') { e.preventDefault(); addStep(undefined, true); }
        if (e.key === 'Backspace' && !text.value && steps.children.length > 1) { e.preventDefault(); const prev = li.previousElementSibling; li.remove(); prev?.querySelector('[type=text]').focus(); }
      },
    });
    const li = h('li', null, box, text, iconButton('close', 'Remove step', () => li.remove()));
    li.read = () => ({ id: s.id, title: text.value, done: box.checked });
    steps.append(li);
    if (focus) text.focus();
  };
  item.subtasks.forEach((s) => addStep(s));

  // Files wait here and are copied in on Save, so a new item can take them too.
  let waiting = [];
  const files = h('ul', { class: 'files' });
  const drawFiles = () => files.replaceChildren(
    ...item.files.map((f) => h('li', null,
      f.format === 'image' ? h('img', { src: `/file/${f.id}`, alt: '' }) : icon('file', 20),
      h('button', { type: 'button', class: 'link', onclick: () => openFile(f) }, f.file_name), h('span', { class: 'muted' }, fileSize(f.size)),
      iconButton('trash', `Remove ${f.file_name}`, async () => {
        if (!await ask({ title: 'Remove this file?', message: `School Aid’s copy of ${f.file_name} will be deleted. The original stays where it was.`, confirm: 'Remove' })) return;
        await call('deleteFile', f.id);
        item.files = item.files.filter((x) => x !== f);
        drawFiles();
      }))),
    ...waiting.map((w) => h('li', { class: 'waiting' }, w.preview ? h('img', { src: w.preview, alt: '' }) : icon('file', 20), h('span', null, w.name), h('span', { class: 'muted' }, 'added when you save'), iconButton('close', `Don’t add ${w.name}`, () => { waiting = waiting.filter((x) => x !== w); drawFiles(); }))));
  const addPaths = (paths) => { waiting.push(...paths.map((path) => ({ path, name: path.split(/[\\/]/).pop() }))); drawFiles(); };
  const openFile = async (f) => {
    if (f.format === 'pdf' || f.format === 'epub' || f.format === 'txt' || f.format === 'md') {
      await d.tryClose();
      if (!d.dialog.open) go(`read/${f.id}`);
    } else await call('openFile', f.id);
  };
  drawFiles();

  const read = () => {
    let due = null;
    if (date.value) due = new Date(`${date.value}T${time.value || '23:59'}`).getTime();
    // A synced time can carry seconds the fields don't show: untouched fields keep it exact.
    if (item.due_at != null && date.value === dateValue(item.due_at) && time.value === (item.all_day ? '' : timeValue(item.due_at))) due = item.due_at;
    return {
      id: item.id, title: title.value, course_id: course.value || null, type: type.value, status: status.value, priority: priority.value,
      due_at: due, all_day: Boolean(date.value) && !time.value, grade: grade.value, grade_max: gradeMax.value, weight: weight.value,
      prompt: prompt.value, notes: notes.value, subtasks: [...steps.children].map((li) => li.read()),
    };
  };
  const snapshot = () => JSON.stringify([read(), waiting.length]);

  const save = async () => {
    if (!title.reportValidity()) return null;
    const saved = await call('saveItem', read());
    item.id = saved.id;
    const failed = [];
    const paths = waiting.filter((w) => w.path).map((w) => w.path);
    if (paths.length) failed.push(...(await call('addFiles', paths, { kind: 'attachment', itemId: saved.id })).failed);
    for (const w of waiting.filter((x) => x.bytes)) await call('pasteImage', w.bytes, saved.id);
    waiting = [];
    before = snapshot();
    for (const f of failed) toast(f, { bad: true });
    await refresh();
    return saved;
  };
  const saveAndClose = async () => { if (await save()) d.close(); };
  const study = async () => {
    const saved = snapshot() === before && item.id ? item : await save();
    if (!saved) return;
    d.close();
    await openBuilder({ itemId: saved.id, courseId: saved.course_id });
  };

  const opens = item.opens_at ? h('p', { class: 'hint' }, `Opens ${new Date(item.opens_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`) : null;
  const form = h('form', { class: 'item-form', onsubmit: (e) => { e.preventDefault(); d.dialog.querySelector('.save').click(); } },
    field('Title', title), h('button', { hidden: true }),
    h('div', { class: 'cols' }, field('Course', course), field('Type', type)),
    h('div', { class: 'cols' }, field('Due date', date), field('Time', time, { hint: 'Leave empty for all day' })),
    opens,
    h('div', { class: 'cols' }, field('Status', status), field('Priority', priority)),
    h('div', { class: 'cols three' }, field('Grade', grade), field('Out of', gradeMax), field('Weight (%)', weight)),
    h('fieldset', null, h('legend', null, 'Steps'), steps, button('Add a step', () => addStep(undefined, true), { style: 'quiet', iconName: 'plus' })),
    field('Instructions', prompt), field('My notes', notes),
    dropZone(h('fieldset', { class: 'drop' }, h('legend', null, 'Files and screenshots'), files,
      h('div', { class: 'row' }, button('Attach files', async () => addPaths(await call('pickFiles', 'attachment')), { style: 'quiet', iconName: 'clip' }), h('span', { class: 'hint' }, 'You can also drop files here, or paste a screenshot.'))), addPaths));

  const d = openDialog({
    title: item.id ? TYPE_NAMES[item.type] : 'Add to your list', cls: 'drawer', body: form,
    footer: [
      item.id && button('Delete', async () => {
        if (!await ask({ title: `Delete “${item.title}”?`, message: item.source === 'moodle' ? 'Its notes, steps and files go too. It won’t come back on the next Moodle sync.' : 'Its notes, steps and files go too.' })) return;
        await call('deleteItem', item.id);
        d.close();
        await refresh();
      }, { style: 'quiet' }),
      h('span', { class: 'grow' }),
      button('Study this', study, { iconName: 'bolt', title: 'Make a guide, cards, a quiz or a study prompt from this' }),
      h('button', { type: 'button', class: 'btn primary save', onclick: async (e) => { const b = e.currentTarget; if (b.disabled) return; b.disabled = true; try { await saveAndClose(); } catch (err) { toast(err.message, { bad: true }); } finally { b.disabled = false; } } }, h('span', null, 'Save')),
    ].filter(Boolean),
    guard: async () => snapshot() === before || Boolean(await ask({ title: 'Discard your changes?', message: 'What you changed here hasn’t been saved.', confirm: 'Discard', cancel: 'Keep editing' })),
    onClose: () => waiting.forEach((w) => w.preview && URL.revokeObjectURL(w.preview)),
  });
  let before = snapshot();

  d.dialog.addEventListener('paste', async (e) => {
    const images = [...(e.clipboardData?.files ?? [])].filter((f) => f.type === 'image/png' || f.type === 'image/jpeg');
    if (!images.length) return;
    e.preventDefault();
    for (const f of images) waiting.push({ name: `Screenshot ${waiting.length + 1}`, bytes: new Uint8Array(await f.arrayBuffer()), preview: URL.createObjectURL(f) });
    drawFiles();
  });
  d.dialog.addEventListener('keydown', (e) => { if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); d.dialog.querySelector('.save').click(); } });
  if (!item.id) title.focus();
}
