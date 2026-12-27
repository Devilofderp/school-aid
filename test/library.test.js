import test from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { decodeText, linesToPages, splitMarkdown, splitPlain } from '../src/main/extract.js';
import { Epub, htmlToText, resolvePath } from '../src/main/epub.js';
import { Library } from '../src/main/library.js';
import { createHandler } from '../src/main/protocol.js';
import { makeApp, makeEpub, makePdf } from './support/samples.js';

test('PDF text: headings, joined lines, no running headers or page numbers', async (t) => {
  const { api, library, store, write } = makeApp(t);
  const { added: [f] } = await api.addFiles([write('scan 04.pdf', await makePdf())], { kind: 'reading' });
  assert.equal(f.text_status, 'pending');
  await library.queue;
  const file = store.file(f.id);
  assert.deepEqual([file.text_status, file.sections, file.title, file.author], ['ready', 4, 'Concepts of Biology', 'R. Alvarez']);
  const [first] = store.sectionsOf(f.id);
  assert.match(first.text, /^## Cells: The Basic Units of Life\n\nCells are the smallest units of life that can carry out all the processes of living things\. The cell theory/);
  assert.doesNotMatch(first.text, /Unit 2|\b41\b/);
  assert.equal(first.text.split('\n\n').length, 4, 'one heading and three paragraphs');
  assert.equal(first.label, 'Page 1');
});

test('damaged and picture-only PDFs say so', async (t) => {
  const { api, library, store, write } = makeApp(t);
  const { PDFDocument } = await import('pdf-lib');
  const blank = await PDFDocument.create();
  blank.addPage();
  const { added } = await api.addFiles([write('bad.pdf', '%PDF-1.7 nothing else'), write('blank.pdf', await blank.save())], { kind: 'reading' });
  await library.queue;
  assert.equal(store.file(added[0].id).text_status, 'failed');
  assert.match(store.file(added[0].id).text_error, /damaged/);
  assert.equal(store.file(added[1].id).text_status, 'empty');
  assert.throws(() => api.generate({ kind: 'guide', files: [{ id: added[1].id }] }), /no text to work with/);
});

test('lines split across a hyphen are joined, list items stay apart', () => {
  const l = (text, y, size = 12) => ({ text, y, x: 72, size });
  const [page] = linesToPages([[l('Heading', 700, 20), l('The mito-', 660), l('chondrion makes energy.', 645), l('1. First step', 620), l('2. Second step', 605)]]);
  assert.equal(page, '## Heading\n\nThe mitochondrion makes energy.\n\n1. First step\n\n2. Second step');
});

test('EPUB: title, chapter names, text and pictures', async (t) => {
  const { api, library, store, write } = makeApp(t);
  const { added: [f] } = await api.addFiles([write('book.epub', makeEpub())], { kind: 'reading' });
  await library.queue;
  const file = store.file(f.id);
  assert.deepEqual([file.title, file.author, file.sections, file.text_status], ['Engines of Change', 'Dana Whitlock', 3, 'ready']);
  const sections = store.sectionsOf(f.id);
  assert.deepEqual(sections.map((s) => s.label), ['1. The Machine Age Begins', '2. Work and Its Critics', '3. New Ideas about Wealth']);
  assert.match(sections[0].text, /^## The Machine Age Begins\n\nThe Industrial Revolution/);
  assert.doesNotMatch(sections[0].text, /window\.broken|color:red/);
  assert.equal(api.chapterIndex(f.id, 'OEBPS/text/chapter2.xhtml'), 1);

  const handle = createHandler({ main: library.folder, roots: new Map(), store, library, prints: new Map() });
  const get = (path) => handle(new Request(`app://school/${path}`));
  const picture = await get(`epub/${f.id}/OEBPS/images/engine%20one.png`);
  assert.deepEqual([picture.status, picture.headers.get('content-type')], [200, 'image/png']);
  assert.equal((await get(`epub/${f.id}/OEBPS/text/chapter1.xhtml`)).status, 404, 'pages of a book are never served as pages of the app');
  assert.equal((await get(`file/${f.id}`)).status, 404);
  assert.equal((await get('..%2f..%2fschool-aid.db')).status, 404);
  assert.equal((await get('%2e%2e/school-aid.db')).status, 404);
});

test('EPUB: copy protection and broken files are explained', () => {
  const locked = makeEpub({ extra: { 'META-INF/encryption.xml': strToU8('<encryption xmlns:enc="e"><enc:CipherReference URI="OEBPS/text/chapter1.xhtml"/></encryption>') } });
  assert.throws(() => new Epub(locked), /copy-protected/);
  const fonts = makeEpub({ extra: { 'META-INF/encryption.xml': strToU8('<encryption xmlns:enc="e"><enc:CipherReference URI="OEBPS/font.otf"/></encryption>') } });
  assert.equal(new Epub(fonts).chapters().length, 3);
  assert.throws(() => new Epub(Buffer.from('PK nope')), /not a readable EPUB/);
  assert.throws(() => new Epub(zipSync({ 'a.txt': strToU8('hi') })), /not a readable EPUB/);
});

test('HTML to text and paths', () => {
  assert.equal(htmlToText('<h2>A &amp; B</h2><p>One<br/>two&nbsp;three &#8212; &#x2019;</p><ul><li>x</li><li>y</li></ul>'), '## A & B\n\nOne\ntwo three — ’\n\nx\n\ny');
  assert.equal(resolvePath('OEBPS/text/a.xhtml', '../images/b%20c.png#x'), 'OEBPS/images/b c.png');
  assert.equal(resolvePath('a.xhtml', '../../../etc/x'), 'etc/x');
});

test('plain text and Markdown are split into sections', () => {
  assert.deepEqual(splitMarkdown('intro\n\n# A\n\ntext\n\n```\n# not a heading\n```\n\n## B\n\nmore').map((s) => s.label), ['Start', 'A', 'B']);
  assert.deepEqual(splitPlain('Chapter 1: Cells\n\nBody one.\n\nChapter 2\n\nBody two.').map((s) => s.label), ['Chapter 1: Cells', 'Chapter 2']);
  assert.ok(splitPlain('word '.repeat(300).concat('\n\n').repeat(30)).length > 3);
  assert.equal(decodeText(Buffer.from([0xff, 0xfe, 0x41, 0x00])).replace(/^\uFEFF/, ''), 'A');
  assert.equal(decodeText(Buffer.from([0x63, 0x61, 0x66, 0xe9])), 'café');
});

test('closing in the middle of a pile of files is clean, and the rest is read next time', async (t) => {
  const { api, library, store, write } = makeApp(t);
  const paths = Array.from({ length: 5 }, (_, i) => write(`n${i}.txt`, `Note number ${i} about osmosis.`));
  await api.addFiles(paths, { kind: 'reading' });
  await library.close();
  const waiting = store.all("SELECT id FROM files WHERE text_status = 'pending'").length;
  assert.ok(waiting >= 4, `${waiting} waiting`);
  library.store = new Proxy({}, { get() { throw new Error('used after closing'); } });
  await library.queue;
  const next = new Library(store, library.folder);
  next.resume();
  await next.queue;
  assert.equal(store.all("SELECT id FROM files WHERE text_status = 'ready'").length, 5);
});
