import { button, call, empty, h, icon, iconButton, plural, run, tabs, toast } from '../ui.js';
import { go, refresh } from '../app.js';
import { renderMarkdown } from '/shared/markdown.js';
import { cleanChapter } from './chapter.js';
import { openPdf } from './pdf.js';
import { openBuilder } from './builder.js';

const COLORS = [['yellow', 'Yellow'], ['green', 'Green'], ['blue', 'Blue'], ['pink', 'Pink']];

// Address: read/<file>/<section>/<highlight>
export async function readerView([id, wantSection, wantMark]) {
  const fileId = Number(id);
  let book = await call('openReading', fileId);
  const { file } = book;
  if (file.format !== 'pdf' && file.text_status !== 'ready' && file.text_status !== 'empty') {
    const waiting = file.text_status === 'pending';
    return h('div', { class: 'page' }, empty(waiting ? 'Getting this ready' : 'This can’t be opened', waiting ? 'The text is being read for the first time. It opens here in a moment.' : file.text_error, button('Back', () => back(file))));
  }

  const isPdf = file.format === 'pdf';
  const stage = h('div', { class: `stage ${isPdf ? 'pdf' : 'text'}`, tabIndex: -1 });
  const panel = h('aside', { class: 'reader-panel' });
  const position = h('input', { type: 'number', min: 1, 'aria-label': isPdf ? 'Page' : 'Chapter', onchange: () => show(Number(position.value) - 1) });
  const total = h('span', { class: 'muted' });
  const mark = iconButton('bookmark', 'Bookmark this page', toggleBookmark, { pressed: false });
  const picker = h('div', { class: 'picker', popover: 'manual', role: 'toolbar', 'aria-label': 'Highlight' });
  let view;
  let section = -1;
  let tab = 'contents';
  let closed = false;
  let outline = null;

  const label = (i) => book.sections[i]?.label ?? `Page ${i + 1}`;
  const head = h('header', { class: 'reader-head' },
    h('div', { class: 'row head-title' }, iconButton('left', 'Back', () => back(file)), h('div', { class: 'reader-title' }, h('b', null, file.title), file.course_name && h('span', { class: 'muted' }, file.course_name))),
    h('div', { class: 'row' }, iconButton('left', isPdf ? 'Previous page' : 'Previous chapter', () => show(section - 1)), position, total, iconButton('right', isPdf ? 'Next page' : 'Next chapter', () => show(section + 1))),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'icon-btn size', title: 'Smaller', 'aria-label': 'Smaller', onclick: () => view.zoom(-1) }, 'A−'), h('button', { type: 'button', class: 'icon-btn size', title: 'Larger', 'aria-label': 'Larger', onclick: () => view.zoom(1) }, 'A+'),
      mark, iconButton('bolt', 'Make study material from this', () => openBuilder({ courseId: file.course_id ?? null, itemId: file.item_id ?? null, fileId })), iconButton('panel', 'Show or hide the side panel', (e) => { const off = el.classList.toggle('no-panel'); e.currentTarget?.setAttribute('aria-pressed', String(!off)); view.resize?.(); }, { pressed: true })));
  const el = h('div', { class: 'reader' }, head, h('div', { class: 'reader-body' }, stage, panel), picker);

  function show(i, options = {}) {
    if (!view || !Number.isFinite(i)) return undefined;
    return view.show(Math.min(Math.max(0, i), view.count - 1), options);
  }
  function moved(i) {
    if (i === section) return;
    section = i;
    position.value = i + 1;
    drawBookmark();
    if (tab === 'contents') drawPanel();
  }

  // Remembers the place, at most once a second.
  let timer = null;
  const savePlace = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; call('setPlace', fileId, section, view.scroll()).catch(() => {}); }, 1000);
  };

  async function toggleBookmark() {
    book.bookmarks = await call('toggleBookmark', fileId, section, label(section));
    drawBookmark();
    drawPanel();
  }
  function drawBookmark() {
    const on = book.bookmarks.some((b) => b.section === section);
    mark.setAttribute('aria-pressed', String(on));
    mark.title = on ? 'Remove bookmark' : isPdf ? 'Bookmark this page' : 'Bookmark this chapter';
  }

  // Highlights are painted by the browser over the text, so the page itself is never changed.
  function paint(i, root) {
    const ranges = [];
    for (const m of book.highlights) {
      if (m.section !== i) continue;
      const range = findRange(root, m.text, m.start_offset);
      if (range) ranges.push([m, range]);
    }
    root.marks = ranges;
    drawMarks();
  }
  function drawMarks() {
    for (const [color] of COLORS) {
      const list = [...stage.querySelectorAll('.markable')].flatMap((r) => (r.marks ?? []).filter(([m]) => m.color === color).map(([, range]) => range));
      CSS.highlights.set(`mark-${color}`, new Highlight(...list));
    }
  }
  const repaint = () => stage.querySelectorAll('.markable').forEach((r) => paint(Number(r.dataset.section), r));

  async function reloadMarks() {
    book.highlights = await call('highlights', { fileId });
    repaint();
    drawPanel();
  }

  let pending = null;
  const hidePicker = () => { if (picker.matches(':popover-open')) picker.hidePopover(); };
  function selected() {
    const sel = getSelection();
    if (!sel.rangeCount || sel.isCollapsed) { hidePicker(); return; }
    const range = sel.getRangeAt(0);
    const root = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement)?.closest('.markable');
    if (!root || !stage.contains(root)) { hidePicker(); return; }
    const part = range.cloneRange();
    // A selection that runs onto the next page is kept to the page it started on.
    if (!root.contains(range.endContainer)) part.setEnd(root, root.childNodes.length);
    const text = textOf(part);
    if (text.trim().length < 2) { hidePicker(); return; }
    const before = document.createRange();
    before.setStart(root, 0);
    before.setEnd(part.startContainer, part.startOffset);
    pending = { file_id: fileId, section: Number(root.dataset.section), start_offset: squeeze(textOf(before)).length, text };
    const box = part.getBoundingClientRect();
    picker.showPopover();
    const w = picker.offsetWidth;
    picker.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, box.left + box.width / 2 - w / 2))}px`;
    picker.style.top = `${box.top > 110 ? box.top - picker.offsetHeight - 8 : Math.min(innerHeight - picker.offsetHeight - 8, box.bottom + 8)}px`;
  }
  picker.append(...COLORS.map(([color, name]) => h('button', { type: 'button', class: `dot-btn ${color}`, title: `${name} highlight`, 'aria-label': `${name} highlight`, onpointerdown: (e) => e.preventDefault(), onclick: () => run(null, async () => {
    if (!pending) return;
    await call('saveHighlight', { ...pending, color });
    pending = null;
    getSelection().removeAllRanges();
    hidePicker();
    tab = 'highlights';
    await reloadMarks();
  }) })), h('button', { type: 'button', class: 'icon-btn', title: 'Copy', 'aria-label': 'Copy', onpointerdown: (e) => e.preventDefault(), onclick: () => run(null, async () => { await call('copyText', pending.text); hidePicker(); toast('Copied.'); }) }, icon('copy', 16)));
  const pointerUp = () => setTimeout(() => { if (!closed) selected(); }, 0);
  stage.addEventListener('pointerup', pointerUp);
  stage.addEventListener('scroll', hidePicker, { passive: true });

  function drawPanel() {
    const bodies = { contents, bookmarks, highlights, notes };
    if (tab === 'notes' && panel.dataset.tab === 'notes') return;
    const kept = panel.dataset.tab === tab ? panel.querySelector('.panel-body')?.scrollTop ?? 0 : 0;
    panel.dataset.tab = tab;
    panel.replaceChildren(tabs([['contents', 'Contents'], ['bookmarks', 'Bookmarks'], ['highlights', 'Highlights'], ['notes', 'Notes']], tab, (t) => { tab = t; drawPanel(); }, 'Reading tools'), h('div', { class: 'panel-body' }, bodies[tab]()));
    const body = panel.querySelector('.panel-body');
    body.scrollTop = kept;
    if (tab === 'contents') body.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }
  function contents() {
    const list = isPdf ? outline : book.sections.map((s, i) => ({ title: s.label, section: i, level: 0 }));
    if (isPdf && !list) return h('p', { class: 'nothing' }, 'Loading…');
    if (!list.length) return h('p', { class: 'nothing' }, `This PDF has no table of contents. Type a page number above to jump around its ${plural(view.count, 'page')}.`);
    let here = -1;
    list.forEach((x, i) => { if (x.section <= section) here = i; });
    return h('ul', { class: 'toc' }, list.map((x, i) => h('li', null, h('button', { type: 'button', style: `--level:${x.level}`, 'aria-current': i === here ? 'true' : null, onclick: () => show(x.section) }, h('span', null, x.title), isPdf && h('span', { class: 'muted' }, String(x.section + 1))))));
  }
  function bookmarks() {
    if (!book.bookmarks.length) return h('p', { class: 'nothing' }, `Press the bookmark button above to keep ${isPdf ? 'a page' : 'a chapter'} here.`);
    return h('ul', { class: 'toc' }, book.bookmarks.map((b) => h('li', { class: 'row' }, h('button', { type: 'button', class: 'grow', onclick: () => show(b.section) }, b.label), iconButton('close', `Remove bookmark ${b.label}`, async () => { book.bookmarks = await call('toggleBookmark', fileId, b.section, b.label); drawBookmark(); drawPanel(); }))));
  }
  function highlights() {
    if (!book.highlights.length) return h('p', { class: 'nothing' }, 'Select some text and pick a color. Highlights are saved here and to the course.');
    return h('ul', { class: 'quotes' }, book.highlights.map((m) => {
      const note = h('textarea', { rows: 1, value: m.note, placeholder: 'Add a note', 'aria-label': 'Note', onchange: () => run(null, async () => { m.note = note.value; await call('saveHighlight', { id: m.id, note: note.value }); }) });
      return h('li', { class: `quote ${m.color}` }, h('button', { type: 'button', class: 'quote-text', onclick: () => show(m.section, { mark: m }) }, m.text), note,
        h('div', { class: 'row' }, h('span', { class: 'muted grow' }, label(m.section)), iconButton('trash', 'Delete highlight', async () => { await call('deleteHighlight', m.id); await reloadMarks(); })));
    }));
  }
  let notesBox = null;
  const saveNotes = async () => { if (notesBox && notesBox.value !== file.notes) { file.notes = notesBox.value; await call('saveFile', { id: fileId, notes: file.notes }); } };
  let notesTimer;
  function notes() {
    notesBox = h('textarea', { class: 'reading-notes', value: file.notes, placeholder: 'Notes on this reading. Saved as you type.', 'aria-label': 'Reading notes', oninput: () => { clearTimeout(notesTimer); notesTimer = setTimeout(() => run(null, saveNotes), 600); } });
    return notesBox;
  }

  const hooks = { stage, moved, savePlace, paint, drawMarks };
  view = isPdf ? await openPdf(file, hooks) : chapters(file, book, hooks);
  position.max = view.count;
  total.textContent = `of ${view.count}`;
  if (isPdf) view.outline().then((o) => { outline = o; if (!closed && tab === 'contents') drawPanel(); });

  const keys = (e) => {
    if (document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowRight') show(section + 1);
    else if (e.key === 'ArrowLeft') show(section - 1);
    else return;
    e.preventDefault();
  };
  window.addEventListener('keydown', keys);

  return {
    el, hold: true,
    shown: async () => {
      const target = book.highlights.find((m) => m.id === Number(wantMark));
      const start = wantSection != null ? Number(wantSection) : file.last_section;
      drawPanel();
      await show(start, target ? { mark: target } : { scroll: wantSection == null ? file.last_scroll : 0 });
      stage.focus();
    },
    leave: () => {
      closed = true;
      window.removeEventListener('keydown', keys);
      hidePicker();
      clearTimeout(timer);
      if (section >= 0) call('setPlace', fileId, section, view.scroll()).then(refresh).catch(() => {});
      clearTimeout(notesTimer);
      run(null, saveNotes);
      for (const [color] of COLORS) CSS.highlights.delete(`mark-${color}`);
      view.close?.();
    },
  };
}

function back(file) {
  if (file.kind === 'attachment' || !file.course_id) go(file.kind === 'attachment' ? 'work' : 'library');
  else go(`course/${file.course_id}/readings`);
}

// EPUB, Markdown and plain text: one chapter at a time.
const SIZES = [15, 16.5, 18, 20, 22.5, 25.5];
let size = 2;
function chapters(file, book, { stage, moved, savePlace, paint, drawMarks }) {
  let turn = 0;
  let current = -1;
  const setSize = () => stage.style.setProperty('--reading-size', `${SIZES[size]}px`);
  setSize();
  stage.addEventListener('scroll', savePlace, { passive: true });
  const view = {
    count: Math.max(1, book.sections.length),
    scroll: () => (stage.scrollHeight > stage.clientHeight ? stage.scrollTop / (stage.scrollHeight - stage.clientHeight) : 0),
    zoom(step) {
      const at = view.scroll();
      size = Math.min(SIZES.length - 1, Math.max(0, size + step));
      setSize();
      stage.scrollTop = at * (stage.scrollHeight - stage.clientHeight);
    },
    async show(i, { scroll = 0, mark = null, anchor = '' } = {}) {
      const mine = ++turn;
      if (i !== current) {
        let article;
        try {
          const c = await call('chapter', file.id, i);
          article = h('article', { class: 'prose reading-text-body markable', data: { section: String(i) } });
          if (c.kind === 'epub') article.append(cleanChapter(c.html, file.id, c.path));
          else if (c.kind === 'md') article.innerHTML = renderMarkdown(c.text);
          else article.append(...c.text.split(/\n{2,}/).map((p) => (p.startsWith('## ') ? h('h2', null, p.slice(3)) : h('p', { class: 'plain' }, p))));
          if (!article.textContent.trim() && !article.querySelector('img')) article.append(h('p', { class: 'nothing' }, 'This part of the book is blank.'));
        } catch (err) {
          article = empty('This chapter could not open', err.message);
        }
        if (mine !== turn) return;
        current = i;
        article.addEventListener('click', (e) => followLink(e, book, view));
        const nav = h('nav', { class: 'chapter-nav' }, i > 0 ? button(book.sections[i - 1].label, () => view.show(i - 1), { style: 'quiet', iconName: 'left' }) : h('span'), i < view.count - 1 ? button(book.sections[i + 1].label, () => view.show(i + 1), { iconName: 'right' }) : h('span', { class: 'muted' }, 'The end'));
        stage.replaceChildren(article, nav);
        moved(i);
        if (article.classList.contains('markable')) paint(i, article); else drawMarks();
        await Promise.all([...article.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
        if (mine !== turn) return;
      }
      const root = stage.querySelector('.markable');
      const hit = mark && root?.marks?.find(([m]) => m.id === mark.id)?.[1];
      const target = anchor && root?.querySelector(`[data-id="${CSS.escape(anchor)}"]`);
      if (hit) stage.scrollTop += hit.getBoundingClientRect().top - stage.getBoundingClientRect().top - stage.clientHeight / 3;
      else if (target) target.scrollIntoView({ block: 'start' });
      else stage.scrollTop = scroll * (stage.scrollHeight - stage.clientHeight);
      savePlace();
    },
  };
  return view;
}

function followLink(e, book, view) {
  const a = e.target.closest('a[data-to]');
  if (!a) return;
  e.preventDefault();
  call('chapterIndex', book.file.id, a.dataset.to).then((i) => { if (i >= 0) view.show(i, { anchor: a.dataset.anchor }); }, () => {});
}

// Text helpers. Positions ignore white space, because line breaks differ between a selection and
// the page.
const squeeze = (s) => s.replace(/\s+/g, '');
const textOf = (range) => {
  // PDF lines are separate elements, so words at the ends of lines would run together.
  const box = range.cloneContents();
  let out = '';
  const walk = (node) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) out += n.data;
      else if (n.nodeName === 'BR') out += '\n';
      else {
        const block = /^(P|DIV|LI|H[1-6]|TR|BLOCKQUOTE)$/.test(n.nodeName);
        if (block && out && !/\s$/.test(out)) out += '\n';
        walk(n);
      }
    }
  };
  walk(box);
  return out.replace(/(\p{Ll})-\n(?=\p{Ll})/gu, '$1').replace(/[ \t]*\n[ \t]*/g, ' ').replace(/ {2,}/g, ' ');
};

export function findRange(root, quote, near = 0) {
  const nodes = [];
  let all = '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const { data } = walker.currentNode;
    for (let i = 0; i < data.length; i++) {
      if (/\s/.test(data[i])) continue;
      nodes.push([walker.currentNode, i]);
      all += data[i];
    }
  }
  const want = squeeze(quote);
  if (!want) return null;
  let best = -1;
  for (let i = all.indexOf(want); i >= 0; i = all.indexOf(want, i + 1)) if (best < 0 || Math.abs(i - near) < Math.abs(best - near)) best = i;
  let length = want.length;
  if (best < 0) {
    // Words joined across a line-end hyphen no longer match letter for letter: fall back to where it was.
    const head = want.slice(0, 24);
    best = all.indexOf(head, Math.max(0, near - 40));
    if (best < 0) return null;
    const tail = all.indexOf(want.slice(-24), best);
    length = tail > best ? tail + 24 - best : Math.min(want.length, all.length - best);
  }
  const range = document.createRange();
  range.setStart(...nodes[best]);
  const [node, offset] = nodes[Math.min(nodes.length, best + length) - 1];
  range.setEnd(node, offset + 1);
  return range;
}
