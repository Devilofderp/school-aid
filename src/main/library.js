import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { Epub } from './epub.js';

export const READING_FORMATS = { '.pdf': 'pdf', '.epub': 'epub', '.txt': 'txt', '.text': 'txt', '.md': 'md', '.markdown': 'md' };
const IMAGE = /^\.(png|jpe?g|gif|webp|bmp|avif)$/;
const MAX_READING = 1024 * 1024 * 1024;

export class Library {
  constructor(store, folder, { onChange = () => {}, worker = new URL('./extract-worker.js', import.meta.url) } = {}) {
    this.store = store;
    this.folder = folder;
    this.onChange = onChange;
    this.worker = worker;
    this.copying = new Set();
    this.queue = Promise.resolve();
    this.running = null;
    this.closed = false;
    this.books = new Map();
    fs.mkdirSync(folder, { recursive: true });
  }

  pathOf(file) { return path.join(this.folder, file.stored_name); }

  async add(source, { kind, courseId = null, itemId = null, title = '' }) {
    const ext = path.extname(source).toLowerCase();
    const name = path.basename(source);
    const info = await fs.promises.stat(source).catch(() => null);
    if (!info?.isFile()) throw new Error(`${name} could not be found.`);
    const format = READING_FORMATS[ext];
    if (kind === 'reading') {
      if (!format) throw new Error(`${name} can’t be opened as a reading. Use a PDF, EPUB, TXT or Markdown file.`);
      if (info.size > MAX_READING) throw new Error(`${name} is too large. Readings can be up to 1 GB.`);
      await checkSignature(source, format, name);
    }
    const stored = `${randomUUID()}${/^\.[a-z0-9]{1,8}$/.test(ext) ? ext : ''}`;
    this.copying.add(stored);
    try {
      await fs.promises.copyFile(source, path.join(this.folder, stored));
      return this.register({ stored, name, ext, size: info.size, kind, courseId, itemId, title });
    } catch (err) {
      await fs.promises.rm(path.join(this.folder, stored), { force: true });
      throw err.code === 'ENOSPC' ? new Error('There isn’t enough disk space to copy this file.') : err;
    } finally {
      this.copying.delete(stored);
    }
  }

  // Pasted screenshots arrive as bytes instead of a path.
  addImage(bytes, { itemId, name = 'Screenshot' }) {
    const png = bytes[0] === 0x89 && bytes[1] === 0x50;
    const jpg = bytes[0] === 0xff && bytes[1] === 0xd8;
    if (!png && !jpg) throw new Error('Only PNG and JPEG pictures can be pasted.');
    const ext = png ? '.png' : '.jpg';
    const stored = `${randomUUID()}${ext}`;
    fs.writeFileSync(path.join(this.folder, stored), bytes);
    return this.register({ stored, name: `${name}${ext}`, ext, size: bytes.length, kind: 'attachment', itemId });
  }

  register({ stored, name, ext, size, kind, courseId = null, itemId = null, title = '' }) {
    const format = READING_FORMATS[ext] ?? (IMAGE.test(ext) ? 'image' : 'other');
    const file = this.store.addFile({
      kind, course_id: courseId, item_id: itemId, title: title || name.replace(/\.[^.]+$/, ''), file_name: name, format, size,
      stored_name: stored, text_status: READING_FORMATS[ext] ? 'pending' : 'none',
    });
    if (READING_FORMATS[ext]) this.index(file.id, !title);
    return file;
  }

  index(fileId, takeTitle = false) {
    this.queue = this.queue.then(async () => {
      const file = this.closed ? null : this.store.file(fileId);
      if (!file) return;
      try {
        const result = await this.extract(this.pathOf(file), file.format);
        if (this.closed || !this.store.file(fileId)) return;
        this.store.setFileText(fileId, { ...result, title: takeTitle ? result.title : '' });
      } catch (err) {
        if (this.closed || !this.store.file(fileId)) return;
        this.store.setFileFailed(fileId, err.message);
      }
      this.onChange(fileId);
    });
    return this.queue;
  }

  extract(file, format) {
    return new Promise((resolve, reject) => {
      const w = (this.running = new Worker(this.worker, { workerData: { file, format }, stdout: true, stderr: true }));
      this.started = new Promise((ready) => { w.once('online', ready); w.once('exit', ready); });
      w.once('message', (m) => { (m.ok ? resolve(m.result) : reject(new Error(m.error))); w.terminate(); });
      w.once('error', (err) => reject(new Error(err.code === 'ERR_WORKER_OUT_OF_MEMORY' ? 'This file is too large to read.' : 'The text in this file could not be read.')));
      w.once('exit', () => reject(new Error('Reading this file was interrupted.')));
    });
  }

  // Anything still waiting when the app closed is picked up again.
  resume() {
    for (const f of this.store.all("SELECT id FROM files WHERE text_status = 'pending'")) this.index(f.id);
  }

  book(fileId) {
    let book = this.books.get(fileId);
    if (!book) {
      book = new Epub(fs.readFileSync(this.pathOf(this.store.file(fileId))));
      this.books.clear();
      this.books.set(fileId, book);
    }
    return book;
  }
  chapter(fileId, index) {
    const book = this.book(fileId);
    const file = book.spine[index];
    if (!file) throw new Error('That chapter doesn’t exist.');
    return { html: book.text(file), path: file };
  }

  // Removes stored files that nothing points to anymore.
  sweep() {
    const used = new Set(this.store.all('SELECT stored_name FROM files').map((f) => f.stored_name));
    for (const name of fs.readdirSync(this.folder)) {
      if (used.has(name) || this.copying.has(name)) continue;
      fs.rmSync(path.join(this.folder, name), { force: true });
    }
    for (const id of this.books.keys()) if (!this.store.file(id)) this.books.delete(id);
  }

  async close() {
    this.closed = true;
    // Stopping a worker that is still starting makes Electron log an error.
    await this.started;
    await this.running?.terminate();
  }
}

async function checkSignature(source, format, name) {
  if (format !== 'pdf' && format !== 'epub') return;
  const handle = await fs.promises.open(source);
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(1024), 0, 1024, 0);
    const head = buffer.subarray(0, bytesRead).toString('latin1');
    const ok = format === 'pdf' ? head.includes('%PDF-') : head.startsWith('PK');
    if (!ok) throw new Error(`${name} isn’t a real ${format.toUpperCase()} file. It may not have finished downloading.`);
  } finally {
    await handle.close();
  }
}
