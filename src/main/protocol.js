import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif',
  '.bmp': 'image/bmp', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.wasm': 'application/wasm',
};
const CSP = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "font-src 'self' data: blob:", "worker-src 'self'", "connect-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

const typeOf = (name) => TYPES[path.extname(name).toLowerCase()] ?? 'application/octet-stream';
const notFound = () => new Response('Not found', { status: 404 });
const headers = (type) => ({ 'content-type': type, 'content-security-policy': CSP, 'x-content-type-options': 'nosniff' });

// Serves the app's own pages, the readings and ebook pictures. `roots` maps the first part of
// the address to a folder; everything else comes from `main`.
export function createHandler({ main, roots, store, library, prints }) {
  return async (request) => {
    const url = new URL(request.url);
    if (url.host !== 'school') return notFound();
    try {
      const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      const [first = 'index.html', ...rest] = parts;

      if (first === 'print') {
        const page = prints.get(rest[0]);
        return page ? new Response(page, { headers: headers(TYPES['.html']) }) : notFound();
      }
      if (first === 'file') {
        const file = store.file(Number(rest[0]));
        if (!file || !['pdf', 'image'].includes(file.format)) return notFound();
        const where = library.pathOf(file);
        const { size } = await fs.promises.stat(where);
        return new Response(Readable.toWeb(fs.createReadStream(where)), { headers: { ...headers(typeOf(where)), 'content-length': String(size) } });
      }
      if (first === 'epub') {
        const name = rest.slice(1).join('/');
        const book = library.book(Number(rest[0]));
        const type = book.types.get(name) ?? typeOf(name);
        if (!book.files[name] || !type.startsWith('image/')) return notFound();
        return new Response(book.files[name], { headers: headers(type) });
      }
      const base = roots.get(first) ?? main;
      const file = path.resolve(base, ...(roots.has(first) ? rest : [first, ...rest]));
      if (!file.startsWith(base + path.sep)) return notFound();
      return new Response(await fs.promises.readFile(file), { headers: headers(typeOf(file)) });
    } catch {
      return notFound();
    }
  };
}
