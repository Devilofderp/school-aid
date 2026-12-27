import { button, call, field, h, icon, openDialog, plural, run, select, tabs, toast, TYPE_NAMES } from '../ui.js';
import { go, refresh, state } from '../app.js';

const MAKES = [
  ['guide', 'Study guide', 'Big ideas, key terms and a summary of each section'],
  ['packet', 'Study packet', 'A worksheet to print and write on, with an answer key'],
  ['cards', 'Flashcards', 'Terms and fill-in cards with spaced review'],
  ['quiz', 'Practice quiz', 'Multiple choice, fill-in and short answer'],
];

// Where all study material starts: pick what to study from, then how to make it.
export async function openBuilder({ itemId = null, courseId = null, fileId = null, mode = 'here', make = 'guide' } = {}) {
  const { courses, items } = state.data;
  const connector = await call('connector');
  const kinds = await call('promptKinds');
  const pick = { itemId, courseId: courseId ?? items.find((i) => i.id === itemId)?.course_id ?? null, mode, make, count: 20, questions: 10, kind: 'all', extra: '', title: '', useItem: null, useHighlights: true };
  const chosen = new Map(); // file id -> { from, to } as typed page numbers
  let sources = { item: null, files: [] };
  let requestId = null;

  const body = h('div', { class: 'builder' });
  const foot = h('div', { class: 'row builder-foot' });
  const d = openDialog({ title: 'Make study material', cls: 'wide', body, footer: foot, onClose: () => requestId && call('cancelRequest', requestId) });

  async function load(first = false) {
    sources = await call('studySources', { courseId: pick.courseId, itemId: pick.itemId });
    const ready = sources.files.filter((f) => f.text_status === 'ready');
    for (const id of chosen.keys()) if (!ready.some((f) => f.id === id)) chosen.delete(id);
    const start = first && fileId ? ready.find((f) => f.id === fileId) : null;
    if (start) chosen.set(start.id, {});
    else if (!chosen.size && ready.length === 1) chosen.set(ready[0].id, {});
    pick.useItem ??= Boolean(sources.item) && !ready.length;
    draw();
  }

  const options = () => ({
    itemId: pick.itemId, courseId: pick.courseId, title: pick.title, useHighlights: pick.useHighlights, extra: pick.extra, promptKind: pick.kind,
    files: [...chosen].map(([id, r]) => ({ id, from: r.from ? r.from - 1 : undefined, to: r.to ? r.to - 1 : undefined })),
    useItem: Boolean(pick.itemId) && pick.useItem,
  });

  function draw() {
    const scroll = body.parentElement.scrollTop;
    const openItems = items.filter((i) => (i.status !== 'done' || i.id === pick.itemId) && (!pick.courseId || i.course_id === pick.courseId));
    body.replaceChildren(
      tabs([['here', 'Make it here'], ['prompt', 'Copy a study prompt'], ['connector', 'Use a connector']], pick.mode, (m) => { pick.mode = m; draw(); }, 'How to make it'),
      h('p', { class: 'hint mode-hint' }, {
        here: 'Built on this PC from the text you pick. Works offline.',
        prompt: 'Builds a prompt with your readings in it. Paste it into any chat tool, then bring the reply back with Import.',
        connector: 'Sends the text you pick to the service set up in Settings, and loads the reply.',
      }[pick.mode]),
      h('div', { class: 'cols' },
        field('Course', select([['', 'Any course'], ...courses.map((c) => [String(c.id), c.code || c.name])], pick.courseId ?? '', (v) => { pick.courseId = Number(v) || null; if (items.find((i) => i.id === pick.itemId)?.course_id !== pick.courseId) pick.itemId = null; pick.useItem = null; run(null, load); })),
        field('For', select([['', 'Studying in general'], ...openItems.map((i) => [String(i.id), `${TYPE_NAMES[i.type]}: ${i.title}`])], pick.itemId ?? '', (v) => { pick.itemId = Number(v) || null; pick.useItem = null; run(null, load); }))),
      sourceList(),
      pick.mode === 'here' ? hereOptions() : pick.mode === 'prompt' || connector.ready ? promptOptions() : setupNote());
    body.parentElement.scrollTop = scroll;
    foot.replaceChildren(...actions());
  }

  function sourceList() {
    const rows = sources.files.map((f) => {
      const ready = f.text_status === 'ready';
      const range = chosen.get(f.id);
      const unit = f.format === 'pdf' ? 'Pages' : f.format === 'epub' ? 'Chapters' : 'Sections';
      const num = (key, placeholder) => h('input', { type: 'number', min: 1, max: f.sections, value: range?.[key] ?? '', placeholder, 'aria-label': `${unit} ${key}`, onchange: (e) => { const v = Math.trunc(Number(e.target.value)); range[key] = v >= 1 ? Math.min(v, f.sections) : undefined; e.target.value = range[key] ?? ''; } });
      return h('li', { class: range ? 'on' : '' },
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: Boolean(range), disabled: !ready, onchange: (e) => { if (e.target.checked) chosen.set(f.id, {}); else chosen.delete(f.id); draw(); } }), h('span', null, f.title)),
        range && f.sections > 1 ? h('span', { class: 'range' }, unit, num('from', '1'), 'to', num('to', String(f.sections)))
          : h('span', { class: 'muted' }, ready ? `${plural(f.sections, unit.slice(0, -1).toLowerCase())}` : f.text_status === 'pending' ? 'Still reading the text' : 'No text'));
    });
    const item = sources.item;
    const hasText = Boolean(item && (item.prompt.trim() || item.notes.trim()));
    if (item && pick.mode === 'here') {
      rows.push(h('li', { class: pick.useItem && hasText ? 'on' : '' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: pick.useItem && hasText, disabled: !hasText, onchange: (e) => { pick.useItem = e.target.checked; draw(); } }), h('span', null, 'Its instructions and my notes')), !hasText && h('span', { class: 'muted' }, 'Nothing written yet')));
    }
    return h('fieldset', null, h('legend', null, 'Study from'),
      rows.length ? h('ul', { class: 'sources' }, rows) : h('p', { class: 'nothing' }, pick.courseId || pick.itemId ? 'This course has no readings yet. Add a PDF, ebook or text file to it first.' : 'There are no readings yet. Add a PDF, ebook or text file in the Library first.'),
      item && pick.mode !== 'here' ? h('p', { class: 'hint' }, 'The instructions, due date and your notes are always included.') : null,
      chosen.size ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: pick.useHighlights, onchange: (e) => { pick.useHighlights = e.target.checked; } }), h('span', null, 'Include my highlights and reading notes')) : null);
  }

  const titleField = () => field('Title', h('input', { type: 'text', value: pick.title, maxLength: 300, placeholder: 'Named after what you pick', oninput: (e) => { pick.title = e.target.value; } }));

  function hereOptions() {
    return h('div', { class: 'stack' },
      h('fieldset', null, h('legend', null, 'Make'), h('div', { class: 'makes' }, MAKES.map(([v, label, text]) => h('label', { class: `make${pick.make === v ? ' on' : ''}` },
        h('input', { type: 'radio', name: 'make', checked: pick.make === v, onchange: () => { pick.make = v; draw(); } }), h('b', null, label), h('span', null, text))))),
      h('div', { class: 'cols' }, titleField(),
        pick.make === 'cards' ? field('How many', select([['10', 'Up to 10 cards'], ['20', 'Up to 20 cards'], ['40', 'Up to 40 cards']], String(pick.count), (v) => { pick.count = Number(v); }))
          : pick.make === 'quiz' ? field('How many', select([['5', 'Up to 5 questions'], ['10', 'Up to 10 questions'], ['20', 'Up to 20 questions']], String(pick.questions), (v) => { pick.questions = Number(v); })) : null));
  }

  function promptOptions() {
    return h('div', { class: 'stack' },
      h('div', { class: 'cols' }, field('Ask for', select(Object.entries(kinds), pick.kind, (v) => { pick.kind = v; })), pick.mode === 'connector' ? titleField() : null),
      field('Anything to add', h('textarea', { rows: 2, value: pick.extra, placeholder: 'Focus on chapter 3, my exam is mostly dates…', oninput: (e) => { pick.extra = e.target.value; } })));
  }

  function setupNote() {
    return h('div', { class: 'empty' }, h('h3', null, 'No connector yet'), h('p', null, 'If you have a key for an outside study service, add it in Settings. Making material here and copying a prompt both work without one.'),
      button('Open Settings', () => { d.close(); go('settings'); }));
  }

  function actions() {
    if (pick.mode === 'here') {
      const ok = chosen.size > 0 || (pick.itemId && pick.useItem);
      return [button('Cancel', () => d.close(), { style: 'quiet' }), button(`Make ${MAKES.find(([v]) => v === pick.make)[1].toLowerCase()}`, async () => {
        const out = await call('generate', { ...options(), kind: pick.make, count: pick.make === 'cards' ? pick.count : pick.questions });
        d.close();
        await refresh();
        go({ cards: 'studio/deck/', quiz: 'studio/quiz/' }[out.kind] ? `${{ cards: 'studio/deck/', quiz: 'studio/quiz/' }[out.kind]}${out.id}` : `studio/guide/${out.id}`);
      }, { style: 'primary', iconName: 'bolt', disabled: !ok })];
    }
    if (pick.mode === 'prompt') {
      return [button('Import the reply', () => { d.close(); openImport({ courseId: pick.courseId, itemId: pick.itemId }); }, { iconName: 'download' }), button('Copy study prompt', async () => {
        const out = await call('prompt', options());
        await call('copyText', out.prompt);
        toast(`Copied a ${out.words.toLocaleString('en-US')}-word prompt.${out.trimmed ? ' The readings were long, so it holds the most relevant parts.' : ''}`);
      }, { style: 'primary', iconName: 'copy' })];
    }
    if (!connector.ready) return [button('Close', () => d.close(), { style: 'quiet' })];
    if (requestId) return [h('span', { class: 'working' }, 'Waiting for the reply. This can take a few minutes.'), button('Stop', () => call('cancelRequest', requestId))];
    return [button('Cancel', () => d.close(), { style: 'quiet' }), button('Send', async () => {
      requestId = crypto.randomUUID();
      draw();
      try {
        const out = await call('askConnector', { ...options(), requestId });
        requestId = null;
        d.close();
        await showImported(out);
      } finally {
        requestId = null;
        if (d.dialog.open) draw();
      }
    }, { style: 'primary', iconName: 'bolt' })];
  }

  await load(true);
}

async function showImported(out) {
  await refresh();
  const made = [out.guideId && 'a study guide', out.cards && plural(out.cards, 'flashcard'), out.questions && plural(out.questions, 'quiz question')].filter(Boolean);
  toast(`Added ${made.join(', ')}.${out.skipped ? ` Skipped ${out.skipped} that were missing a question or an answer.` : ''}${out.cut ? ' The reply was cut off, so the end may be missing.' : ''}`);
  go(out.guideId ? `studio/guide/${out.guideId}` : out.deckId ? `studio/deck/${out.deckId}` : `studio/quiz/${out.quizId}`);
}

export function openImport({ courseId = null, itemId = null } = {}) {
  const { courses } = state.data;
  const item = state.data.items.find((i) => i.id === itemId);
  const box = h('textarea', { rows: 12, class: 'code', placeholder: 'Paste the whole reply here: JSON or Markdown', 'aria-label': 'Reply to import', spellcheck: false });
  const title = h('input', { type: 'text', maxLength: 300, placeholder: 'Taken from the reply' });
  const course = select([['', 'No course'], ...courses.map((c) => [String(c.id), c.code || c.name])], courseId ?? '');
  const found = h('p', { class: 'found', role: 'status' });
  let timer;
  let ready = false;
  const check = async () => {
    ready = false;
    if (!box.value.trim()) { found.textContent = ''; found.className = 'found'; return; }
    try {
      const p = await call('previewImport', box.value);
      const parts = [p.guide && 'a study guide', p.cards && plural(p.cards, 'flashcard'), p.questions && plural(p.questions, 'quiz question')].filter(Boolean);
      found.className = 'found ok';
      found.replaceChildren(icon('check', 16), `Found ${parts.join(', ')}.${p.skipped ? ` ${p.skipped} will be skipped: no question or answer.` : ''}`);
      if (p.title) title.placeholder = p.title;
      ready = true;
    } catch (err) {
      found.className = 'found bad';
      found.replaceChildren(icon('alert', 16), err.message);
    }
  };
  box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(check, 200); });
  const d = openDialog({
    title: 'Import study material', cls: 'wide',
    body: [
      h('p', { class: 'muted' }, 'Brings in a study guide, flashcards or a quiz as JSON, or a study guide as Markdown.', item ? ` It will be linked to ${item.title}.` : ''),
      box, found, h('div', { class: 'cols' }, field('Title', title), field('Course', course)),
    ],
    footer: [
      button('Choose a file', async () => { const text = await call('chooseStudyFile'); if (text != null) { box.value = text; await check(); } }, { style: 'quiet', iconName: 'file' }), h('span', { class: 'grow' }),
      button('Cancel', () => d.close(), { style: 'quiet' }),
      button('Import', async () => {
        await check();
        if (!ready) { if (!box.value.trim()) toast('Paste the reply first, or choose a file.', { bad: true }); return; }
        const out = await call('importStudy', { text: box.value, title: title.value, courseId: Number(course.value) || null, itemId: item && item.course_id === (Number(course.value) || null) ? itemId : null });
        d.close();
        await showImported(out);
      }, { style: 'primary', iconName: 'download' }),
    ],
  });
}
