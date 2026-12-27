import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Epub } from './epub.js';

const require = createRequire(import.meta.url);
const HEADING_MAX = 120;

let pdfjs;
async function loadPdfjs() {
  // Reading text never draws, so empty stand-ins for the drawing classes are enough here.
  globalThis.DOMMatrix ??= class DOMMatrix {};
  globalThis.Path2D ??= class Path2D {};
  globalThis.ImageData ??= class ImageData {};
  if (!pdfjs) {
    pdfjs = await import('pdfjs-dist/legacy/build/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs';
  }
  return pdfjs;
}

export async function extractFile(file, format) {
  const bytes = await fs.readFile(file);
  if (format === 'pdf') return extractPdf(bytes);
  if (format === 'epub') return extractEpub(bytes);
  if (format === 'md') return { sections: splitMarkdown(decodeText(bytes)) };
  return { sections: splitPlain(decodeText(bytes)) };
}

export function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function extractEpub(bytes) {
  const book = new Epub(bytes);
  return { title: book.title, author: book.author, sections: book.chapters().map(({ label, text }) => ({ label, text })) };
}

export function splitMarkdown(source) {
  const sections = [];
  let current = { label: 'Start', lines: [] };
  let fenced = false;
  for (const l of source.replace(/\r\n?/g, '\n').split('\n')) {
    if (/^\s*(```|~~~)/.test(l)) fenced = !fenced;
    const h = !fenced && /^#{1,2}\s+(.+?)\s*#*$/.exec(l);
    if (h) {
      if (current.lines.some((x) => x.trim())) sections.push(current);
      current = { label: h[1].replace(/[*_`]/g, ''), lines: [] };
    }
    current.lines.push(l);
  }
  sections.push(current);
  return sections.map((s) => ({ label: s.label.slice(0, 200), text: s.lines.join('\n').trim() })).filter((s) => s.text || sections.length === 1);
}

export function splitPlain(source, size = 9000) {
  const paragraphs = source.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const sections = [];
  let current = null;
  const start = (label) => sections.push((current = { label, parts: [], size: 0 }));
  for (const p of paragraphs) {
    const heading = /^(chapter|section|part|unit|lesson|week|module)\s+[\dIVXLC]+\b.{0,80}$/i.test(p);
    if (heading) {
      start(p.replace(/\s+/g, ' '));
      current.parts.push(`## ${p.replace(/\s+/g, ' ')}`);
      continue;
    }
    if (!current || current.size + p.length > size * 1.4) start(`Part ${sections.length + 1}`);
    current.parts.push(p);
    current.size += p.length;
  }
  if (!sections.length) return [{ label: 'Part 1', text: '' }];
  return sections.map((s) => ({ label: s.label.slice(0, 200), text: s.parts.join('\n\n') }));
}

async function extractPdf(bytes) {
  const { getDocument } = await loadPdfjs();
  // pdf.js insists on forward slashes, also for folders on disk.
  const root = path.dirname(require.resolve('pdfjs-dist/package.json')).replaceAll('\\', '/');
  const task = getDocument({
    data: new Uint8Array(bytes), verbosity: 0, useSystemFonts: false, disableFontFace: true,
    cMapUrl: `${root}/cmaps/`, cMapPacked: true,
    standardFontDataUrl: `${root}/standard_fonts/`,
    wasmUrl: `${root}/wasm/`,
  });
  let doc;
  try {
    doc = await task.promise;
  } catch (err) {
    throw new Error(err?.name === 'PasswordException' ? 'This PDF needs a password, so its text can’t be read.' : 'This PDF is damaged or not a real PDF.');
  }
  try {
    const meta = await doc.getMetadata().catch(() => null);
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      pages.push(toLines(content.items));
      page.cleanup();
    }
    const title = String(meta?.info?.Title ?? '').trim();
    return {
      title: /^(untitled|microsoft word|.*\.(docx?|pptx?|indd|pdf|tex|qxd))\b/i.test(title) ? '' : title,
      author: String(meta?.info?.Author ?? '').trim(),
      count: doc.numPages,
      sections: linesToPages(pages).map((text, i) => ({ label: `Page ${i + 1}`, text })),
    };
  } finally {
    await task.destroy();
  }
}

function toLines(items) {
  const lines = [];
  let cur = null;
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const size = Math.hypot(it.transform[2], it.transform[3]) || it.height;
    const x = it.transform[4];
    const y = it.transform[5];
    if (it.str) {
      if (cur && Math.abs(cur.y - y) > Math.max(cur.size, size) * 0.6) cur = null;
      if (!cur) lines.push((cur = { y, x, size, text: '', end: x }));
      const gap = x - cur.end;
      if (cur.text && gap > size * 0.15 && !/\s$/.test(cur.text) && !/^\s/.test(it.str)) cur.text += ' ';
      cur.text += it.str;
      cur.end = x + it.width;
      if (it.str.trim()) cur.size = Math.max(cur.size, size);
    }
    if (it.hasEOL) cur = null;
  }
  return lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter((l) => l.text);
}

// Joins printed lines back into paragraphs, marks headings, and drops running headers, footers
// and page numbers.
export function linesToPages(pages) {
  const sizes = new Map();
  for (const l of pages.flat()) {
    const s = Math.round(l.size * 2) / 2;
    sizes.set(s, (sizes.get(s) ?? 0) + l.text.length);
  }
  const body = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 12;

  const shape = (t) => t.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ');
  const edges = new Map();
  if (pages.length >= 4) {
    for (const p of pages) {
      const near = new Set([...p.slice(0, 2), ...p.slice(-2)].map((l) => shape(l.text)));
      for (const s of near) edges.set(s, (edges.get(s) ?? 0) + 1);
    }
  }
  const repeated = (l) => (edges.get(shape(l.text)) ?? 0) >= Math.max(3, pages.length * 0.3);

  return pages.map((page) => {
    const kept = page.filter((l, i) => {
      const edge = i < 2 || i >= page.length - 2;
      return !(edge && (repeated(l) || /^(page\s*)?[\divxlc]{1,6}(\s*(of|\/)\s*\d+)?$/i.test(l.text)));
    });
    const out = [];
    let prev = null;
    for (const l of kept) {
      const heading = l.size >= body * 1.15 && l.text.length <= HEADING_MAX && /\p{L}{2}/u.test(l.text) && !/[.,;]$/.test(l.text);
      const last = out.at(-1);
      const gap = prev ? prev.y - l.y : 0;
      if (heading) {
        if (last?.heading && Math.abs(last.size - l.size) < 1 && gap < l.size * 1.8 && gap > 0) last.text += ` ${l.text}`;
        else out.push({ heading: true, size: l.size, text: l.text });
      } else if (last && !last.heading && gap > -1 && gap <= l.size * 1.75 && !/^[•▪‣◦*]|^\(?\d{1,2}[.)]\s/.test(l.text)) {
        if (/\p{L}[-\u00ad]$/u.test(last.text) && /^\p{Ll}/u.test(l.text)) last.text = last.text.replace(/[-\u00ad]$/, '') + l.text;
        else last.text += ` ${l.text}`;
      } else out.push({ heading: false, text: l.text });
      prev = l;
    }
    return out.map((p) => (p.heading ? `## ${p.text}` : p.text)).join('\n\n');
  });
}
