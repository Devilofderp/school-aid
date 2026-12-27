import { renderMarkdown } from '../shared/markdown.js';

const CSS = `
@font-face { font-family: Literata; src: url(/fonts/literata-latin-wght-normal.woff2); font-weight: 200 900; }
@font-face { font-family: Literata; src: url(/fonts/literata-latin-wght-italic.woff2); font-weight: 200 900; font-style: italic; }
@font-face { font-family: "Hanken Grotesk"; src: url(/fonts/hanken-grotesk-latin-wght-normal.woff2); font-weight: 100 900; }
@page { size: letter; margin: 0.8in 0.85in; }
* { box-sizing: border-box; }
body { font: 11pt/1.5 Literata, Georgia, serif; color: #111; margin: 0; }
h1, h2, h3, h4 { font-family: "Hanken Grotesk", sans-serif; line-height: 1.2; break-after: avoid; }
h1 { font-size: 21pt; margin: 0 0 8pt; }
h2 { font-size: 14pt; margin: 20pt 0 6pt; padding-bottom: 3pt; border-bottom: 1pt solid #999; }
h3 { font-size: 11.5pt; margin: 13pt 0 3pt; }
p { margin: 0 0 7pt; orphans: 3; widows: 3; }
ul, ol { margin: 0 0 8pt; padding-left: 18pt; }
li { margin-bottom: 3pt; break-inside: avoid; }
li.task { list-style: none; margin-left: -18pt; display: flex; gap: 7pt; }
.box { flex: none; width: 10pt; height: 10pt; border: 1pt solid #333; margin-top: 3.2pt; border-radius: 2pt; }
.box.on { background: #333; }
table { width: 100%; border-collapse: collapse; margin: 0 0 10pt; font-size: 10pt; }
th, td { border: 0.75pt solid #999; padding: 4pt 6pt; text-align: left; vertical-align: top; }
th { font-family: "Hanken Grotesk", sans-serif; background: #eee; -webkit-print-color-adjust: exact; }
th:nth-child(3):last-child { width: 27%; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
blockquote { margin: 0 0 9pt; padding: 1pt 0 1pt 10pt; border-left: 2pt solid #888; color: #333; }
blockquote p { margin-bottom: 3pt; }
pre { white-space: pre-wrap; font-size: 9pt; border: 0.75pt solid #bbb; padding: 6pt; }
hr { border: 0; border-top: 0.75pt solid #999; margin: 12pt 0; }
a { color: inherit; }
.page-break { break-before: page; }
.page-break + h2 { margin-top: 0; }
.write-lines i { display: block; height: 22pt; border-bottom: 0.75pt solid #aaa; }
.write-lines { margin-bottom: 14pt; break-inside: avoid; }
`;

export function printPage(title, markdown) {
  const safe = title.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${safe}</title><style>${CSS}</style></head><body>${renderMarkdown(markdown)}</body></html>`;
}

export const pdfName = (title) => `${title.replace(/[<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100).replace(/[. ]+$/, '') || 'Study guide'}.pdf`;
