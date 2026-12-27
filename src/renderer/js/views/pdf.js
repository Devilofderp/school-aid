import * as pdfjs from '/pdfjs/legacy/build/pdf.min.mjs';
import { h } from '../ui.js';

pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/legacy/build/pdf.worker.min.mjs';
const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const GAP = 14;
let zoom = 4; // 1 fits the width of the window

// Every page has a placeholder of the right size; only the pages near the window are drawn.
export async function openPdf(file, { stage, moved, savePlace, paint, drawMarks }) {
  const res = await fetch(`/file/${file.id}`);
  if (!res.ok) throw new Error('School Aid’s copy of this PDF is missing.');
  const task = pdfjs.getDocument({
    data: new Uint8Array(await res.arrayBuffer()), verbosity: 0, isEvalSupported: false,
    cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/', iccUrl: '/pdfjs/iccs/',
  });
  task.onPassword = () => { task.destroy(); };
  let doc;
  try {
    doc = await task.promise;
  } catch {
    throw new Error('This PDF needs a password or is damaged, so it can’t be opened here.');
  }
  const first = (await doc.getPage(1)).getViewport({ scale: 1 });
  const pages = Array.from({ length: doc.numPages }, (_, i) => ({ i, width: first.width, height: first.height, el: h('div', { class: 'pdf-page', data: { page: String(i) } }), drawn: null, job: null }));
  stage.replaceChildren(h('div', { class: 'pdf-pages' }, pages.map((p) => p.el)));
  let scale = 1;
  let current = 0;
  let closed = false;

  const place = () => {
    const width = Math.max(320, stage.clientWidth - 48);
    scale = (Math.min(width, 980) / first.width) * ZOOMS[zoom];
    for (const p of pages) {
      p.el.style.width = `${Math.floor(p.width * scale)}px`;
      p.el.style.height = `${Math.floor(p.height * scale)}px`;
    }
  };

  function clear(p) {
    p.job?.cancel();
    p.job = null;
    if (!p.drawn) return;
    p.drawn = null;
    p.el.replaceChildren();
    p.page?.cleanup();
  }

  async function draw(p) {
    const key = scale;
    if (p.drawn === key || closed) return;
    clear(p);
    p.drawn = key;
    const page = (p.page ??= await doc.getPage(p.i + 1));
    if (p.drawn !== key || closed) return;
    const base = page.getViewport({ scale: 1 });
    if (Math.abs(base.width - p.width) > 0.5 || Math.abs(base.height - p.height) > 0.5) {
      Object.assign(p, { width: base.width, height: base.height });
      const before = p.el.offsetHeight;
      p.el.style.width = `${Math.floor(p.width * scale)}px`;
      p.el.style.height = `${Math.floor(p.height * scale)}px`;
      if (p.el.offsetTop < stage.scrollTop) stage.scrollTop += p.el.offsetHeight - before;
    }
    const viewport = page.getViewport({ scale });
    // Very large pages are drawn a little softer instead of running out of memory.
    const dpr = Math.min(devicePixelRatio || 1, Math.sqrt(24_000_000 / (viewport.width * viewport.height)));
    const canvas = h('canvas', { width: Math.floor(viewport.width * dpr), height: Math.floor(viewport.height * dpr) });
    const layer = h('div', { class: 'textLayer markable', data: { section: String(p.i) } });
    layer.style.setProperty('--total-scale-factor', scale);
    p.el.replaceChildren(canvas, layer);
    p.job = page.render({ canvas, viewport, transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0] });
    try {
      await p.job.promise;
      const text = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport });
      await text.render();
    } catch (err) {
      if (err?.name === 'RenderingCancelledException' || closed || p.drawn !== key) return;
      p.el.append(h('p', { class: 'nothing' }, 'This page could not be drawn.'));
      return;
    }
    if (p.drawn === key) paint(p.i, layer);
  }

  function update() {
    if (closed) return;
    const top = stage.scrollTop;
    const bottom = top + stage.clientHeight;
    const near = stage.clientHeight * 1.2;
    let seen = current;
    let most = -1;
    let dropped = false;
    for (const p of pages) {
      const from = p.el.offsetTop;
      const to = from + p.el.offsetHeight;
      if (to > top - near && from < bottom + near) draw(p);
      else if (p.drawn && (to < top - near * 3 || from > bottom + near * 3)) { clear(p); dropped = true; }
      const visible = Math.min(to, bottom) - Math.max(from, top);
      if (visible > most) { most = visible; seen = p.i; }
    }
    if (dropped) drawMarks();
    current = seen;
    moved(current);
  }
  let queued = false;
  const onScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; update(); savePlace(); });
  };
  stage.addEventListener('scroll', onScroll, { passive: true });
  const relayout = () => {
    const at = view.scroll();
    const page = current;
    place();
    view.show(page, { scroll: at });
  };
  let resizeTimer;
  const watcher = new ResizeObserver(() => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (!closed) relayout(); }, 120); });

  const view = {
    count: doc.numPages,
    // How far down the current page the window is.
    scroll: () => (stage.scrollTop - pages[current].el.offsetTop + GAP) / Math.max(1, pages[current].el.offsetHeight),
    zoom(step) {
      zoom = Math.min(ZOOMS.length - 1, Math.max(0, zoom + step));
      relayout();
    },
    async show(i, { scroll = 0, mark = null } = {}) {
      if (!watcher.on) { watcher.on = true; place(); watcher.observe(stage); }
      const p = pages[i];
      stage.scrollTop = p.el.offsetTop - GAP + scroll * p.el.offsetHeight;
      current = i;
      update();
      if (!mark) return;
      for (let tries = 0; tries < 60 && !closed; tries++) {
        const hit = p.el.querySelector('.textLayer')?.marks?.find(([m]) => m.id === mark.id)?.[1];
        if (hit) {
          stage.scrollTop += hit.getBoundingClientRect().top - stage.getBoundingClientRect().top - stage.clientHeight / 3;
          return;
        }
        await new Promise((r) => { setTimeout(r, 50); });
      }
    },
    async outline() {
      const out = [];
      const walk = async (list, level) => {
        for (const o of list ?? []) {
          if (closed || out.length > 600) return;
          try {
            const dest = typeof o.dest === 'string' ? await doc.getDestination(o.dest) : o.dest;
            const ref = dest?.[0];
            const index = typeof ref === 'number' ? ref : ref ? await doc.getPageIndex(ref) : null;
            if (index != null) out.push({ title: o.title, section: index, level });
          } catch { /* a broken entry is left out */ }
          if (level < 2) await walk(o.items, level + 1);
        }
      };
      await walk(await doc.getOutline().catch(() => null), 0);
      return out;
    },
    close() {
      closed = true;
      clearTimeout(resizeTimer);
      watcher.disconnect();
      stage.removeEventListener('scroll', onScroll);
      pages.forEach((p) => p.job?.cancel());
      task.destroy();
    },
  };
  return view;
}
