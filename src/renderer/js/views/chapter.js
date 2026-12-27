// Rebuilds an ebook chapter from a short list of safe tags. Scripts, styles, forms, frames and
// every event handler are left behind, and pictures only load from the book itself.
const KEEP = new Set('p div span h1 h2 h3 h4 h5 h6 ul ol li dl dt dd blockquote pre code em strong b i u s sub sup small br hr table thead tbody tfoot tr th td caption figure figcaption section article aside header footer nav cite q abbr mark a img ruby rt rp time del ins kbd samp var'.split(' '));
const DROP = new Set('script style iframe object embed form input button select textarea link meta base audio video canvas template noscript head title'.split(' '));
const NUMBERS = { td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'], ol: ['start'] };

function join(from, href) {
  let path = href.split('#')[0].split('?')[0];
  try { path = decodeURIComponent(path); } catch { /* use it as written */ }
  const parts = path.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const p of path.split('/')) {
    if (p === '..') parts.pop();
    else if (p && p !== '.') parts.push(p);
  }
  return parts.join('/');
}

export function cleanChapter(source, fileId, path) {
  let doc = new DOMParser().parseFromString(source, 'application/xhtml+xml');
  if (doc.querySelector('parsererror')) doc = new DOMParser().parseFromString(source, 'text/html');
  const out = document.createDocumentFragment();
  const image = (href, alt) => {
    if (!href || /^[a-z]+:/i.test(href)) return null;
    const img = document.createElement('img');
    img.src = `/epub/${fileId}/${join(path, href).split('/').map(encodeURIComponent).join('/')}`;
    img.alt = alt ?? '';
    return img;
  };
  const copy = (node, into) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3 || n.nodeType === 4) { into.append(n.data); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.localName.toLowerCase();
      if (DROP.has(tag)) continue;
      if (tag === 'svg') {
        for (const im of n.getElementsByTagName('*')) {
          if (im.localName !== 'image') continue;
          const img = image(im.getAttribute('href') ?? im.getAttributeNS('http://www.w3.org/1999/xlink', 'href'), '');
          if (img) into.append(img);
        }
        continue;
      }
      if (tag === 'img') {
        const img = image(n.getAttribute('src'), n.getAttribute('alt'));
        if (img) into.append(img);
        continue;
      }
      if (!KEEP.has(tag)) { copy(n, into); continue; }
      const el = document.createElement(tag);
      const id = n.getAttribute('id');
      if (id) el.dataset.id = id;
      for (const a of NUMBERS[tag] ?? []) if (/^\d{1,4}$/.test(n.getAttribute(a) ?? '')) el.setAttribute(a, n.getAttribute(a));
      if (tag === 'a') link(n, el);
      copy(n, el);
      into.append(el);
    }
  };
  const link = (n, el) => {
    const href = n.getAttribute('href');
    if (!href) return;
    if (/^https?:\/\//i.test(href)) { el.href = href; el.target = '_blank'; el.rel = 'noreferrer'; return; }
    if (/^[a-z]+:/i.test(href)) return;
    el.href = '#';
    el.dataset.to = href.startsWith('#') ? path : join(path, href);
    el.dataset.anchor = href.split('#')[1] ?? '';
  };
  copy(doc.body ?? doc.documentElement, out);
  return out;
}
