import { unzipSync } from 'fflate';

const MAX_UNPACKED = 800 * 1024 * 1024;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', copy: '©', reg: '®', deg: '°', times: '×', divide: '÷', plusmn: '±', micro: 'µ', middot: '·', bull: '•', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ntilde: 'ñ', uuml: 'ü', ouml: 'ö', auml: 'ä', shy: '', ensp: ' ', emsp: ' ', thinsp: ' ' };

export const decodeEntities = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) => {
  if (e[0] === '#') {
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  }
  return NAMED[e] ?? all;
});

const attrs = (tag) => {
  const out = {};
  for (const m of tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) out[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? '');
  return out;
};
const tags = (xml, name) => [...xml.matchAll(new RegExp(`<(?:[\\w-]+:)?${name}\\b([^>]*)>`, 'gi'))].map((m) => attrs(m[1]));
const inner = (xml, name) => decodeEntities((new RegExp(`<(?:[\\w-]+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'i').exec(xml)?.[1] ?? '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

export function resolvePath(from, href) {
  const clean = href.split('#')[0].split('?')[0];
  let path;
  try { path = decodeURIComponent(clean); } catch { path = clean; }
  const parts = path.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const p of path.split('/')) {
    if (p === '..') parts.pop();
    else if (p && p !== '.') parts.push(p);
  }
  return parts.join('/');
}

// Headings become "## " lines so later steps can see the structure.
export function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(head|script|style|svg|math)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/\s+/g, ' ')
      .replace(/<h[1-6]\b[^>]*>(.*?)<\/h[1-6]>/gi, (_, t) => `\n\n## ${t.replace(/<br\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, '').trim()}\n\n`)
      .replace(/<br\b[^>]*>/gi, '\n')
      .replace(/<\/?(p|div|section|article|blockquote|ul|ol|table|tr|figure|figcaption|header|footer|aside|dl|dd|dt|pre)\b[^>]*>/gi, '\n\n')
      .replace(/<li\b[^>]*>/gi, '\n\n')
      .replace(/<\/t[dh]>/gi, ' ')
      .replace(/<[^>]+>/g, ''),
  ).replace(/^## *$/gm, '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export class Epub {
  constructor(bytes) {
    let total = 0;
    try {
      this.files = unzipSync(new Uint8Array(bytes), {
        filter: (f) => {
          total += f.originalSize;
          if (total > MAX_UNPACKED) throw new Error('too large');
          return !f.name.endsWith('/');
        },
      });
    } catch (err) {
      throw new Error(err.message === 'too large' ? 'This ebook is too large to open.' : 'This file is not a readable EPUB.');
    }
    const container = this.text('META-INF/container.xml');
    this.opfPath = tags(container, 'rootfile').map((r) => r['full-path']).find(Boolean) ?? Object.keys(this.files).find((f) => f.endsWith('.opf'));
    if (!this.opfPath || !this.files[this.opfPath]) throw new Error('This file is not a readable EPUB.');
    if (tags(this.text('META-INF/encryption.xml'), 'CipherReference').some((r) => /\.x?html?$/i.test(r.uri ?? ''))) {
      throw new Error('This ebook is copy-protected, so it can only be read in the app it came from.');
    }
    const opf = this.text(this.opfPath);
    this.title = inner(opf, 'title');
    this.author = inner(opf, 'creator');
    const manifest = new Map(tags(opf, 'item').map((i) => [i.id, { ...i, path: resolvePath(this.opfPath, i.href ?? '') }]));
    this.types = new Map([...manifest.values()].map((i) => [i.path, i['media-type']]));
    this.spine = tags(opf, 'itemref').map((r) => manifest.get(r.idref)?.path).filter((p) => p && this.files[p]);
    if (!this.spine.length) throw new Error('This ebook has no chapters to read.');
    this.labels = this.readLabels(manifest, opf);
  }

  text(path) {
    const bytes = this.files[path];
    return bytes ? new TextDecoder().decode(bytes).replace(/^\uFEFF/, '') : '';
  }

  readLabels(manifest, opf) {
    const labels = new Map();
    const add = (from, href, label) => {
      const path = resolvePath(from, href);
      const clean = decodeEntities(label.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
      if (clean && !labels.has(path)) labels.set(path, clean);
    };
    const nav = [...manifest.values()].find((i) => /\bnav\b/.test(i.properties ?? ''));
    if (nav) {
      const html = this.text(nav.path);
      const toc = /<nav\b[^>]*toc[^>]*>([\s\S]*?)<\/nav>/i.exec(html)?.[1] ?? html;
      for (const m of toc.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) add(nav.path, attrs(m[1]).href ?? '', m[2]);
    }
    const ncx = manifest.get(tags(opf, 'spine')[0]?.toc) ?? [...manifest.values()].find((i) => i['media-type'] === 'application/x-dtbncx+xml');
    if (!labels.size && ncx) {
      for (const m of this.text(ncx.path).matchAll(/<text>([\s\S]*?)<\/text>[\s\S]*?<content\b([^>]*)>/gi)) add(ncx.path, attrs(m[2]).src ?? '', m[1]);
    }
    return labels;
  }

  chapters() {
    return this.spine.map((path, i) => {
      const text = htmlToText(this.text(path));
      const heading = /^## (.+)$/m.exec(text)?.[1];
      return { path, label: (this.labels.get(path) ?? heading ?? `Section ${i + 1}`).slice(0, 200), text };
    });
  }
}
