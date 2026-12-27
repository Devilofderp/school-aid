// A small Markdown renderer. All text is escaped first, so nothing in a guide can run or load.
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function inline(source) {
  const held = [];
  const hold = (html) => `\uE000${held.push(html) - 1}\uE001`;
  let s = source.replace(/[\uE000\uE001]/g, '')
    .replace(/(`+)([^`]|[^`].*?[^`])\1(?!`)/g, (_, _t, code) => hold(`<code>${esc(code.trim())}</code>`))
    .replace(/\\([\\`*_{}[\]()#+\-.!|~>$])/g, (_, c) => hold(esc(c)));
  s = esc(s)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)(?:\s+&quot;.*?&quot;)?\)/g, (_, t, url) => `${hold(`<a href="${url}" target="_blank" rel="noreferrer">`)}${t}${hold('</a>')}`)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*\*(?=\S)(.+?)(?<=\S)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<![\w_])__(?=[^\s_])(.+?)(?<=[^\s_])__(?![\w_])/g, '<strong>$1</strong>')
    .replace(/\*(?=[^\s*])(.+?)(?<=[^\s*])\*/g, '<em>$1</em>')
    .replace(/(?<![\w_])_(?=[^\s_])([^_]+?)(?<=[^\s_])_(?![\w_])/g, '<em>$1</em>')
    .replace(/~~(?=\S)(.+?)(?<=\S)~~/g, '<s>$1</s>')
    .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
    .replace(/ {2,}\n|\\\n/g, '<br>')
    .replace(/\n/g, ' ');
  return s.replace(/\uE000(\d+)\uE001/g, (_, n) => held[Number(n)]);
}

const LIST = /^(\s*)([-*+•]|\d{1,3}[.)])\s+(.*)$/;
const cells = (row) => row.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
const isRule = (l) => /^\s*([-*_])(\s*\1){2,}\s*$/.test(l);
const isTableRule = (l) => l !== undefined && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l) && l.includes('|');

export function renderMarkdown(source) {
  return blocks(String(source ?? '').replace(/\r\n?/g, '\n').split('\n'));
}

function blocks(lines) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }

    const fence = /^\s*(```+|~~~+)/.exec(l);
    if (fence) {
      const body = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(fence[1]); i++) body.push(lines[i]);
      i++;
      out.push(`<pre><code>${esc(body.join('\n'))}</code></pre>`);
      continue;
    }
    const h = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if (h) {
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
      i++;
      continue;
    }
    if (l.trim() === '\\pagebreak') { out.push('<div class="page-break"></div>'); i++; continue; }
    const write = /^\s*\\lines\s+(\d{1,2})\s*$/.exec(l);
    if (write) { out.push(`<div class="write-lines">${'<i></i>'.repeat(Math.min(40, Number(write[1])))}</div>`); i++; continue; }
    if (isRule(l)) { out.push('<hr>'); i++; continue; }

    if (l.includes('|') && isTableRule(lines[i + 1])) {
      const head = cells(l);
      const rows = [];
      for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim(); i++) rows.push(cells(lines[i]));
      const row = (list, tag) => `<tr>${head.map((_, c) => `<${tag}>${inline(list[c] ?? '')}</${tag}>`).join('')}</tr>`;
      out.push(`<table><thead>${row(head, 'th')}</thead><tbody>${rows.map((r) => row(r, 'td')).join('')}</tbody></table>`);
      continue;
    }
    if (/^\s*>/.test(l)) {
      const body = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) body.push(lines[i].replace(/^\s*> ?/, ''));
      out.push(`<blockquote>${blocks(body)}</blockquote>`);
      continue;
    }
    const li = LIST.exec(l);
    if (li) {
      const base = li[1].length;
      const ordered = /\d/.test(li[2]);
      const items = [];
      let gap = false;
      for (; i < lines.length; i++) {
        const cur = lines[i];
        if (!cur.trim()) {
          const next = lines[i + 1];
          if (next === undefined || !(LIST.test(next) || /^\s{2,}\S/.test(next))) break;
          gap = true;
          items.at(-1).push('');
          continue;
        }
        const m = LIST.exec(cur);
        if (m && m[1].length <= base + 1) {
          if (/\d/.test(m[2]) !== ordered || m[1].length < base) break;
          items.push([m[3]]);
        } else if (/^\s{2,}/.test(cur) || m) items.at(-1).push(cur.replace(new RegExp(`^\\s{0,${base + (ordered ? 3 : 2)}}`), ''));
        else if (gap || /^\s*(#{1,6}\s|>|```|\\)/.test(cur)) break;
        else items.at(-1).push(cur);
      }
      const start = ordered ? Number.parseInt(li[2], 10) : 1;
      const html = items.map((body) => {
        const box = /^\[([ xX])\]\s+/.exec(body[0]);
        if (box) body[0] = body[0].slice(box[0].length);
        const inside = blocks(body).replace(/^<p>([\s\S]*?)<\/p>/, '$1');
        return box ? `<li class="task"><span class="box${box[1] === ' ' ? '' : ' on'}"></span><div>${inside}</div></li>` : `<li>${inside}</li>`;
      }).join('');
      out.push(ordered ? `<ol${start !== 1 ? ` start="${start}"` : ''}>${html}</ol>` : `<ul>${html}</ul>`);
      continue;
    }
    const para = [l];
    for (i++; i < lines.length && lines[i].trim(); i++) {
      if (/^\s{0,3}#{1,6}\s|^\s*(>|```|~~~|\\pagebreak|\\lines\s)/.test(lines[i]) || LIST.test(lines[i]) || isRule(lines[i]) || (lines[i].includes('|') && isTableRule(lines[i + 1]))) break;
      para.push(lines[i]);
    }
    out.push(`<p>${inline(para.join('\n').trim())}</p>`);
  }
  return out.join('\n');
}
