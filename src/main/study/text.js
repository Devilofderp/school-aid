// Plain-language tools the offline study generator is built on: sentences, key terms, definitions.

export const STOP = new Set(`a about above across after again against all almost along already also although always am among an and another any
are aren't around as at away back be became because become becomes been before began being below between both but by called came can cannot
can't come could couldn't did didn't do does doesn't doing done don't down during each either else enough especially etc even ever every example
few first for four from further gave get gets give given gives go goes going got had has have haven't having he hence her here hers herself him
himself his how however i if in include includes including indeed instead into is isn't it it's its itself just keep kept known large larger
last later least less let like likely long made mainly make makes making many may maybe me mean means might more moreover most mostly much must
my near nearly need never new next no nor not nothing now of off often on once one ones only onto or other others otherwise our out over own
part particular particularly per perhaps put quite rather really said same say second see seem seen several shall she should show shown shows
simply since small smaller so some something sometimes soon still such take taken takes ten than that that's the their them themselves then
there therefore these they thing things this those though three through throughout thus to together too toward two under unless until up upon
us use used uses using usually various very via was wasn't way ways we well went were what when where whether which while who whole whom whose
why will with within without won't would yes yet you your yours yourself different important common certain able result results form forms
number kind type types term terms process called refers defined figure table chapter section page pages student students course assignment
following previous example examples time times people person year years day days good better best high higher low lower great
occurs occur contains contain consists allow allows help helps cause causes caused lead leads provide provides require requires change changes
found find work works begin begins end ends set sets call calls main due write read reading
control movement amount area substance substances sort purpose role part piece center unit units basic simple single multiple main total whole word words state stated`.split(/\s+/));

const ABBREVIATION = /(?:\b(?:dr|mr|mrs|ms|prof|st|vs|etc|fig|figs|eq|no|vol|ch|sec|pp?|ed|eds|al|approx|dept|e\.g|i\.e|u\.s|u\.k|b\.c|a\.d)|\b[A-Z])\.\s*$/i;
const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });

export function stripMarkdown(s) {
  return s
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|\s)[*_](\S(?:.*?\S)?)[*_](?=[\s.,;:!?)]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1');
}

export const words = (s) => s.toLowerCase().match(/\p{L}[\p{L}\p{N}'’-]*/gu) ?? [];
export const wordCount = (s) => s.match(/\S+/g)?.length ?? 0;

export function sentences(paragraph) {
  const out = [];
  for (const { segment } of segmenter.segment(paragraph.replace(/\s+/g, ' ').trim())) {
    if (out.length && (ABBREVIATION.test(out.at(-1)) || /^[a-z(]/.test(segment))) out[out.length - 1] += segment;
    else out.push(segment);
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

// A sentence that still makes sense once it's lifted out of its paragraph.
export function standsAlone(s) {
  const n = wordCount(s);
  if (n < 6 || n > 45 || !/^["“'(]?[\p{Lu}\d]/u.test(s) || !/[.!]["”')\]]?$/.test(s)) return false;
  if (/^(this|that|these|those|it|its|they|their|he|she|his|her|we|you|here|there|such|but|and|or|so|however|thus|therefore|hence|then|also|for example|for instance|in addition|moreover|furthermore|as a result|in contrast|similarly|instead|both|another|finally|next)\b/i.test(s)) return false;
  if (/https?:|www\.|@|©|\bisbn\b|\bdoi\b|\b(figure|fig\.|table|exhibit|equation)\s*\d|\b(see|shown in|refer to) (the )?(page|chapter|section|figure|table|appendix)|all rights reserved|\bet al\b/i.test(s)) return false;
  const letters = s.match(/\p{L}/gu)?.length ?? 0;
  return letters / s.length > 0.68;
}

// Splits marked-up section text into topics that each have a heading and paragraphs.
export function toTopics(sections) {
  const topics = [];
  let cur = null;
  for (const s of sections) {
    const generic = /^(page|part|section)\s+\d+$/i.test(s.label);
    if (!cur || !generic || cur.source !== s.source) {
      cur = { title: generic ? '' : s.label, source: s.source, from: s.label, paragraphs: [] };
      topics.push(cur);
    }
    for (const block of s.text.split(/\n\s*\n|\n(?=#{1,6}\s)|\n(?=\s*(?:[-*+•▪]|\d{1,2}[.)])\s)/)) {
      const h = /^\s*#{1,6}\s+([^\n]+?)\s*#*\s*(?:\n([\s\S]*))?$/.exec(block);
      if (h) {
        const title = stripMarkdown(h[1]).trim();
        if (cur.paragraphs.length || (cur.title && cur.title !== title)) {
          cur = { title, source: s.source, from: s.label, paragraphs: [] };
          topics.push(cur);
        } else cur.title = title;
        if (h[2]?.trim()) cur.paragraphs.push({ text: stripMarkdown(h[2]).replace(/\s+/g, ' ').trim(), where: s.label });
        continue;
      }
      const clean = stripMarkdown(block).replace(/^\s*(?:[-*+•▪>]+|\d{1,2}[.)])\s+/, '').replace(/\s+/g, ' ').trim();
      if (clean) cur.paragraphs.push({ text: clean, where: s.label });
    }
  }
  return topics.filter((t) => t.paragraphs.length);
}

// Reference lists, contents pages and the like hold no study material.
export const isBackMatter = (title) => /^(references|bibliography|works cited|index|contents|table of contents|acknowledge?ments?|copyright.*|about the authors?|further reading|glossary index|title page|cover|dedication|list of (figures|tables))$/i.test(title.trim());

const BAD_TERM = /^(this|that|these|those|it|there|here|one|some|most|many|other|others|another|such|each|all|both|what|which|who|they|we|you|he|she|his|her|their|our|its|my|your|if|when|while|because|although|as|in|on|at|by|for|from|with|however|thus|no|not|every|any|several|few|first|second|third|finally|and|but|or|so|to|how|why|where|today|now|goal|key|note|only|even|perhaps|example|answer|result|reason|purpose|point|idea|author|rest|following)\b/i;

export function cleanTerm(raw) {
  const t = raw.replace(/^["“'‘(]+|["”'’),.;:]+$/g, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/^(?:the|an?|another)\s+/i, '').trim();
  const n = wordCount(t);
  if (n < 1 || n > 5 || t.length < 3 || t.length > 60 || BAD_TERM.test(t) || !/\p{L}{3}/u.test(t)) return null;
  if (/[,;:!?]|\b(is|are|was|were|has|have|that|which|who|can|will|may|and then|said)\b/i.test(t)) return null;
  const list = words(t);
  if (list.every((w) => STOP.has(w))) return null;
  if (/^(of|with|from|by)$/i.test(t.split(' ').at(-1))) return null;
  return /^\p{Lu}\p{Ll}/u.test(t) ? t : t.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}

const cap = (s) => s.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
// "The nucleus is the control center of the cell and stores its genetic information": what
// follows "and" is a second statement, not part of the meaning.
const oneFact = (s) => s.replace(/^(.{18,}?),? and [a-z]+s (?:its|their|it|them|the|an?) .*$/, '$1');
const stop = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);

export function findDefinition(sentence) {
  const s = sentence.replace(/\s+/g, ' ').trim();
  let m = /^(.{3,220}?),?\s+(?:is|are)\s+(?:called|known as|termed|referred to as)\s+(?:the |an? )?([^.,;:()]{3,60})[.,;]/i.exec(s);
  if (m && wordCount(m[1]) >= 4 && !/^(this|it|these|they|that|which)\b/i.test(m[1])) {
    const term = cleanTerm(m[2]);
    if (term) return { term, meaning: stop(cap(m[1].trim())) };
  }
  m = /^((?:The |An? )?[^,;:]{3,70}?)\s+(refers? to|(?:is|are) defined as|means?|describes?|(?:is|are) (?:when|where|the|an?|any|one of|made up of|composed of|responsible for))\s+(.{12,})$/i.exec(s);
  if (m) {
    const term = cleanTerm(m[1]);
    const link = m[2].toLowerCase();
    if (term) {
      const article = /^(?:is|are) (the|an?|any|one of|made up of|composed of|responsible for)$/.exec(link)?.[1];
      return { term, meaning: stop(cap(article ? oneFact(`${article} ${m[3]}`) : m[3])) };
    }
  }
  // "Lysosomes are small sacs that break down waste."
  m = /^((?:The |An? )?[^,;:]{3,60}?)\s+(?:is|are)\s+((?:[\p{L}-]+,?\s+){1,5}?(?:that|which|who|where|used (?:to|for|in)|found in|made (?:of|by))\s+.{8,})$/iu.exec(s);
  if (m) {
    const term = cleanTerm(m[1]);
    if (term && !/^(?:\p{L}+(?:ed|ing)|not|very|so|often|usually|also|believed|thought|said|known|important|likely|clear|true|possible)\b/iu.test(m[2])) return { term, meaning: stop(cap(m[2])) };
  }
  m = /^([^:–—]{3,50}?)\s*(?::|\s[–—-])\s+(.{15,})$/.exec(s);
  if (m && wordCount(m[1]) <= 4 && !/^(https?|note|warning|tip|example|hint|figure|table|step|question|answer|due|part|chapter|section|page|objective|summary)\b/i.test(m[1])) {
    const term = cleanTerm(m[1]);
    if (term) return { term, meaning: stop(cap(m[2])) };
  }
  return null;
}

const stem = (w) => w.replace(/['’]s$/, '').replace(/ies$/, 'y').replace(/(ss|sh|ch|x)es$/, '$1').replace(/([^su])s$/, '$1');
export const termKey = (t) => words(t).map(stem).join(' ');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function termPattern(term) {
  const body = term.split(/\s+/).map(escapeRe);
  const last = body.pop();
  const tail = /y$/i.test(last) ? `${last.slice(0, -1)}(?:y|ies)` : /s$/i.test(last) ? last : `${last}(?:es|s)?`;
  return new RegExp(`(?<![\\p{L}\\p{N}-])${[...body, tail].join('[\\s-]+')}(?![\\p{L}\\p{N}-])`, 'iu');
}

// Ranks words and short phrases by how often they come up, how widely, and whether the text
// itself defines them or uses them as a heading.
export function keyTerms(topics, definitions, limit = 40) {
  const seen = new Map();
  topics.forEach((topic, t) => {
    const count = (sourceText, boost) => {
      for (const run of sourceText.split(/[^\p{L}\p{N}'’\- ]+/u)) {
        const tokens = run.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
        for (let i = 0; i < tokens.length; i++) {
          for (let n = 1; n <= 3 && i + n <= tokens.length; n++) {
            const part = tokens.slice(i, i + n);
            const low = part.map((w) => w.toLowerCase());
            if (low.some((w) => STOP.has(w) || w.length < 3 || /^\d/.test(w))) break;
            if (n === 1 && (low[0].length < 5 || /(?:ly|ing|ed)$/.test(low[0]))) continue;
            if (n > 1 && /(?:ly|ed)$/.test(low.at(-1))) continue;
            const k = low.map(stem).join(' ');
            const e = seen.get(k) ?? { key: k, n, count: 0, topics: new Set(), boost: 0, forms: new Map() };
            e.count++;
            e.topics.add(t);
            e.boost = Math.max(e.boost, boost);
            const form = part.join(' ');
            e.forms.set(form, (e.forms.get(form) ?? 0) + 1);
            seen.set(k, e);
          }
        }
      }
    };
    count(topic.title, 1);
    for (const p of topic.paragraphs) count(p.text, 0);
  });
  const defined = new Set(definitions.map((d) => termKey(d.term)));
  const ranked = [...seen.values()]
    .filter((e) => e.count >= 2 || defined.has(e.key))
    .map((e) => ({ ...e, score: e.count * (e.n > 1 ? 1.9 : 1) * (1 + Math.log(e.topics.size)) * (1 + e.boost * 0.5) * (defined.has(e.key) ? 3 : 1) }))
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));

  const picked = [];
  for (const e of ranked) {
    if (picked.length >= limit) break;
    // "cell" adds little next to "cell membrane" unless it is used far more, and the reverse.
    if (picked.some((p) => (` ${p.key} `.includes(` ${e.key} `) && e.score < p.score * 1.5 && !defined.has(e.key)) || (` ${e.key} `.includes(` ${p.key} `) && e.count < p.count * 0.4 && !defined.has(e.key)))) continue;
    picked.push(e);
  }
  const best = (e) => [...e.forms].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  return picked.map((e) => ({ term: best(e), key: e.key, score: e.score, count: e.count }));
}
