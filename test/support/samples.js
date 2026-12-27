// Sample books, calendars and an app instance for tests. Nothing here touches real app data.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { openDatabase } from '../../src/main/db.js';
import { Store } from '../../src/main/store.js';
import { Library } from '../../src/main/library.js';
import { createApi } from '../../src/main/api.js';

export const CELL_CHAPTERS = [
  ['Cells: The Basic Units of Life', [
    'Cells are the smallest units of life that can carry out all the processes of living things. The cell theory states that every organism is made of one or more cells and that all cells come from existing cells. Robert Hooke first described cells in 1665 while looking at thin slices of cork.',
    'A prokaryotic cell is a cell that lacks a nucleus and other membrane-bound organelles. Bacteria and archaea are prokaryotes. A eukaryotic cell is a cell that keeps its DNA inside a membrane-bound nucleus. Plants, animals, fungi and protists are built from eukaryotic cells.',
    'Eukaryotic cells are usually ten to one hundred times larger than prokaryotic cells. Surface area limits how large a cell can grow, because nutrients and waste must cross the cell membrane.',
  ]],
  ['The Cell Membrane', [
    'The cell membrane is a thin, flexible barrier that controls what enters and leaves the cell. The phospholipid bilayer gives the cell membrane its structure, with water-loving heads facing outward and water-fearing tails facing inward.',
    'Selective permeability refers to the ability of the membrane to let some substances through while blocking others. Diffusion is the movement of particles from an area of high concentration to an area of low concentration. The movement of water across a selectively permeable membrane is called osmosis.',
    'Active transport is the movement of substances against their concentration gradient, which requires energy from ATP. The sodium-potassium pump uses active transport to keep nerve cells ready to fire.',
  ]],
  ['Organelles at Work', [
    'The nucleus is the control center of the cell and stores its genetic information. Ribosomes are the structures that build proteins from amino acids. The Golgi apparatus is an organelle that packages proteins and ships them to their destinations.',
    'The mitochondrion is an organelle that releases energy from food through cellular respiration. Cellular respiration produces most of the ATP that a eukaryotic cell uses. Chloroplasts are organelles that capture sunlight and turn it into sugar in plant cells.',
    'Lysosomes are small sacs that break down waste using digestive enzymes. The cytoskeleton is a network of protein fibers that gives the cell its shape and helps it move.',
  ]],
  ['Energy and Photosynthesis', [
    'Photosynthesis is the process that plants use to turn light, water and carbon dioxide into glucose and oxygen. Chlorophyll is the green pigment that absorbs light energy inside chloroplasts. ATP is the molecule that carries energy to the parts of the cell that need it.',
    'The light reactions capture energy from sunlight and store it in ATP. The Calvin cycle uses that stored energy to build glucose from carbon dioxide. Glucose is a simple sugar that cells break down during cellular respiration.',
  ]],
];

export async function makePdf(chapters = CELL_CHAPTERS, { title = 'Concepts of Biology', author = 'R. Alvarez', repeat = 1 } = {}) {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor(author);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const list = Array.from({ length: repeat }, () => chapters).flat();
  list.forEach(([heading, paragraphs], n) => {
    const page = doc.addPage([612, 792]);
    page.drawText(`${title}  |  Unit 2`, { x: 72, y: 748, size: 9, font: serif });
    page.drawText(heading, { x: 72, y: 700, size: 22, font: bold });
    let y = 664;
    for (const p of paragraphs) {
      let current = '';
      const flush = () => { page.drawText(current, { x: 72, y, size: 12, font: serif }); y -= 17; current = ''; };
      for (const word of p.split(' ')) {
        if (serif.widthOfTextAtSize(`${current} ${word}`, 12) > 468) flush();
        current += (current ? ' ' : '') + word;
      }
      flush();
      y -= 12;
    }
    page.drawText(String(n + 41), { x: 300, y: 40, size: 10, font: serif });
  });
  return Buffer.from(await doc.save());
}

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

export const HISTORY_CHAPTERS = [
  ['The Machine Age Begins', 'The Industrial Revolution was a period that changed how goods were made, moving work from homes into factories. The factory system is a method of production that brings workers and machines together under one roof. James Watt improved the steam engine in 1769, which let factories run far from rivers.', 'Urbanization refers to the growth of cities as people move from the countryside. Manchester grew from a market town into a city of three hundred thousand people in less than a century.'],
  ['Work and Its Critics', 'Child labor was common because factory owners could pay children less than adults. The Factory Act of 1833 is a law that limited how many hours children could work in British textile mills. A trade union is an organization of workers that bargains for better pay and safer conditions.', 'The Luddites were textile workers who smashed machines that threatened their jobs. Collective bargaining is a process that lets workers negotiate with owners as a group.'],
  ['New Ideas about Wealth', 'Capitalism is an economic system that relies on private ownership and competition. Socialism is an economic system that calls for shared ownership of major industries. Adam Smith argued in 1776 that open markets would raise the wealth of whole nations.', 'Laissez-faire is a policy that keeps government out of business decisions.'],
];

export function makeEpub({ title = 'Engines of Change', author = 'Dana Whitlock', chapters = HISTORY_CHAPTERS, picture = PIXEL, extra = {} } = {}) {
  const id = (i) => `chapter${i + 1}`;
  const page = ([heading, ...paragraphs], i) => [
    '<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head>',
    `<title>${heading}</title><style>p{color:red}</style><script>window.broken = true;</script></head><body onload="window.broken = true"><h1>${heading}</h1>`,
    i === 0 ? '<figure><img src="../images/engine%20one.png" alt="A steam engine" onerror="window.broken = true"/></figure>' : '',
    ...paragraphs.map((p) => `<p>${p.replace(/&/g, '&amp;')}</p>`),
    i === 0 ? '<p>More in <a href="chapter2.xhtml">the next chapter</a>.</p>' : '',
    '</body></html>',
  ].join('');
  const manifest = chapters.map((_, i) => `<item id="${id(i)}" href="text/${id(i)}.xhtml" media-type="application/xhtml+xml"/>`).join('');
  const spine = chapters.map((_, i) => `<itemref idref="${id(i)}"/>`).join('');
  const toc = chapters.map(([t], i) => `<li><a href="text/${id(i)}.xhtml">${i + 1}. ${t}</a></li>`).join('');
  return Buffer.from(zipSync({
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
    'OEBPS/book.opf': strToU8(`<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title><dc:creator>${author}</dc:creator></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="pic" href="images/engine%20one.png" media-type="image/png"/>${manifest}</manifest><spine>${spine}</spine></package>`),
    'OEBPS/nav.xhtml': strToU8(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>${toc}</ol></nav></body></html>`),
    'OEBPS/images/engine one.png': new Uint8Array(picture),
    ...Object.fromEntries(chapters.map((c, i) => [`OEBPS/text/${id(i)}.xhtml`, strToU8(page(c, i))])),
    ...extra,
  }));
}

const two = (n) => String(n).padStart(2, '0');
export const icsUtc = (t) => {
  const d = new Date(t);
  return `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}T${two(d.getUTCHours())}${two(d.getUTCMinutes())}${two(d.getUTCSeconds())}Z`;
};
const icsText = (s) => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');

// Folds at 75 bytes the way Moodle does, even through the middle of a character.
function fold(line) {
  const bytes = Buffer.from(line, 'utf8');
  const parts = [bytes.subarray(0, 75)];
  for (let i = 75; i < bytes.length; i += 74) parts.push(Buffer.from('\r\n '), bytes.subarray(i, i + 74));
  return Buffer.concat([...parts, Buffer.from('\r\n')]);
}
export function makeIcs(events) {
  const lines = ['BEGIN:VCALENDAR', 'METHOD:PUBLISH', 'PRODID:-//Moodle Pty Ltd//NONSGML Moodle Version 2024042204//EN', 'VERSION:2.0'];
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT', `UID:${e.uid}@moodle.example.edu`, `SUMMARY:${icsText(e.title)}`, `DESCRIPTION:${icsText(e.text ?? '')}`,
      'CLASS:PUBLIC', 'LAST-MODIFIED:20260901T120000Z', 'DTSTAMP:20260901T120000Z', `DTSTART:${icsUtc(e.at)}`,
    );
    if (e.course) lines.push(`CATEGORIES:${icsText(e.course)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return Buffer.concat(lines.map(fold));
}

export function tempFolder(name = 'test') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `school-aid-${name}-`));
  return { dir, remove: () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
}

// The whole app behind the window, on a throwaway folder.
export function makeApp(t, { fetcher = async () => { throw new Error('No network in tests'); }, now } = {}) {
  const temp = tempFolder();
  const db = openDatabase(path.join(temp.dir, 'school-aid.db'));
  const store = new Store(db, now ? { now } : {});
  const library = new Library(store, path.join(temp.dir, 'library'));
  const secrets = {
    encrypt: (s) => Buffer.from([...s].reverse().join('')).toString('base64'),
    decrypt: (s) => [...Buffer.from(s, 'base64').toString()].reverse().join(''),
  };
  const events = [];
  const api = createApi({ store, library, secrets, fetcher, notify: (...e) => events.push(e) });
  t.after(async () => { await library.close(); db.close(); temp.remove(); });
  const write = (name, bytes) => { const file = path.join(temp.dir, name); fs.writeFileSync(file, bytes); return file; };
  return { api, store, library, secrets, dir: temp.dir, write, events, db };
}
