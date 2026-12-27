// Builds study material from the text itself: no network, no account.
import { STOP, cleanTerm, findDefinition, isBackMatter, keyTerms, sentences, standsAlone, termKey, termPattern, toTopics, wordCount, words } from './text.js';

const MIN_WORDS = 40;
const MAX_TOPICS = 14;
const BLANK = '_____';

export function seededRandom(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// `sections`: [{ source, label, text }]. `highlights`: [{ text, note }], quotes that should weigh more.
export function analyze({ sections, highlights = [] }) {
  const topics = compact(toTopics(sections).filter((t) => !isBackMatter(t.title)));
  const total = topics.reduce((n, t) => n + t.size, 0);
  if (total < MIN_WORDS) throw new Error('There isn’t enough text here to study from. Pick a longer reading, or add notes or instructions first.');

  const definitions = new Map();
  const all = [];
  const seen = new Set();
  topics.forEach((topic, t) => {
    topic.paragraphs.forEach((p, i) => {
      // "Osmosis: movement of water…" is a definition even without a closing period.
      const list = sentences(p.text);
      list.forEach((s, j) => {
        const dupe = s.toLowerCase();
        if (seen.has(dupe)) return;
        seen.add(dupe);
        const alone = standsAlone(s);
        const def = (alone || list.length === 1) && wordCount(s) <= 50 && !/\?$/.test(s) ? findDefinition(s) : null;
        if (def && !definitions.has(termKey(def.term))) definitions.set(termKey(def.term), { ...def, where: p.where, source: topic.source, sentence: s, topic: t });
        if (alone) all.push({ text: s, topic: t, where: p.where, source: topic.source, lead: i === 0 && j === 0 ? 1 : j === 0 ? 0.5 : 0, defines: Boolean(def), order: all.length });
      });
    });
  });

  const defs = [...definitions.values()];
  const terms = keyTerms(topics, defs);
  const weight = new Map();
  for (const t of terms) for (const w of t.key.split(' ')) weight.set(w, Math.max(weight.get(w) ?? 0, Math.log(1 + t.score)));
  const marked = highlights.map((h) => new Set(words(h.text).filter((w) => !STOP.has(w)))).filter((s) => s.size);
  for (const s of all) {
    s.bag = new Set(words(s.text).filter((w) => !STOP.has(w)));
    let score = 0;
    for (const w of s.bag) score += weight.get(w) ?? weight.get(w.replace(/s$/, '')) ?? 0;
    score /= Math.sqrt(Math.max(8, wordCount(s.text)));
    score *= 1 + s.lead * 0.25 + (s.defines ? 0.35 : 0);
    if (marked.some((m) => overlap(m, s.bag) > 0.6)) score *= 2;
    s.score = score;
  }
  return { topics, terms, definitions: defs, sentences: all, words: total };
}

function overlap(a, b) {
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / Math.max(1, Math.min(a.size, b.size));
}

// Very short topics join the one before them so the guide doesn't turn into a list of headings.
function compact(topics) {
  const out = [];
  const join = (into, t) => { into.paragraphs.push(...t.paragraphs); into.size += t.size; };
  for (const topic of topics) {
    const t = { ...topic, paragraphs: [...topic.paragraphs], size: topic.paragraphs.reduce((n, p) => n + wordCount(p.text), 0) };
    const prev = out.at(-1);
    if (prev && prev.source === t.source && (t.size < 35 || !t.title)) join(prev, t);
    else out.push(t);
  }
  while (out.length > MAX_TOPICS) {
    let at = 1;
    for (let k = 2; k < out.length; k++) if (out[k].size + out[k - 1].size < out[at].size + out[at - 1].size) at = k;
    join(out[at - 1], out[at]);
    out.splice(at, 1);
  }
  return out;
}

export function topSentences(list, count) {
  const picked = [];
  for (const s of [...list].sort((a, b) => b.score - a.score || a.order - b.order)) {
    if (picked.length >= count) break;
    if (!picked.some((p) => overlap(p.bag, s.bag) > 0.65)) picked.push(s);
  }
  return picked.sort((a, b) => a.order - b.order);
}

const rankOf = (a) => new Map(a.terms.map((t, i) => [t.key, i]));
function rankedDefinitions(a) {
  const rank = rankOf(a);
  return [...a.definitions].sort((x, y) => (rank.get(termKey(x.term)) ?? 999) - (rank.get(termKey(y.term)) ?? 999));
}
const cell = (s) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ');
const place = (d) => (/^start$/i.test(d.where) ? d.source : `${d.source}, ${d.where}`);

function clozes(a, count, usedTerms = new Set(), usedSentences = new Set()) {
  const out = [];
  const defined = new Set(a.definitions.map((d) => termKey(d.term)));
  // A lone word that only comes up once or twice makes a guessing game, not a question.
  const terms = [...a.terms.filter((t) => t.key.includes(' ') || t.count >= 3 || defined.has(t.key)).map((t) => t.term), ...a.definitions.map((d) => d.term)];
  const perTerm = new Map();
  for (const s of [...a.sentences].sort((x, y) => y.score - x.score || x.order - y.order)) {
    if (out.length >= count) break;
    if (wordCount(s.text) < 8 || usedSentences.has(s.text) || out.some((o) => overlap(o.bag, s.bag) > 0.7)) continue;
    for (const term of terms) {
      const k = termKey(term);
      if (perTerm.has(k) || usedTerms.has(k)) continue;
      const m = termPattern(term).exec(s.text);
      if (!m) continue;
      const prompt = blankOut(s.text, term);
      if (wordCount(prompt.replaceAll(BLANK, '')) < 6) continue;
      perTerm.set(k, true);
      out.push({ prompt, answer: m[0], sentence: s.text, where: place(s), bag: s.bag });
      break;
    }
  }
  return out;
}
const blankOut = (s, term) => s.replace(new RegExp(termPattern(term).source, 'giu'), BLANK);

export function makeFlashcards(a, count = 20) {
  const defs = rankedDefinitions(a).slice(0, Math.ceil(count * 0.7));
  const cards = defs.map((d) => ({ front: d.term, back: d.meaning }));
  const used = new Set(defs.map((d) => termKey(d.term)));
  for (const c of clozes(a, count - cards.length, used)) cards.push({ front: c.prompt, back: c.answer });
  if (cards.length < count) {
    for (const d of rankedDefinitions(a).slice(defs.length)) {
      if (cards.length >= count) break;
      if (!cards.some((c) => termKey(c.back) === termKey(d.term))) cards.push({ front: d.term, back: d.meaning });
    }
  }
  return cards;
}

export function makeQuiz(a, count = 10, { random = seededRandom(a.words) } = {}) {
  const defs = rankedDefinitions(a);
  const names = [...new Map([...defs.map((d) => d.term), ...a.terms.map((t) => cleanTerm(t.term)).filter(Boolean)].map((t) => [termKey(t), t])).values()];
  const wantShort = Math.max(1, Math.round(count * 0.2));
  const wantChoice = names.length >= 4 ? Math.round(count * 0.45) : 0;
  const used = new Set();
  const told = new Set();

  const choice = [];
  for (const d of defs) {
    if (choice.length >= wantChoice) break;
    const own = termKey(d.term);
    const near = names.filter((n) => {
      const k = termKey(n);
      return k !== own && !k.includes(own) && !own.includes(k) && !termPattern(n).test(d.meaning);
    });
    if (near.length < 3) continue;
    const size = wordCount(d.term);
    const wrong = shuffle(near.slice(0, 14), random).sort((x, y) => Math.abs(wordCount(x) - size) - Math.abs(wordCount(y) - size)).slice(0, 3);
    choice.push({
      type: 'choice', prompt: `Which term fits this description?\n${blankOut(d.meaning, d.term)}`,
      options: shuffle([d.term, ...wrong], random), answer: d.term, explanation: `${d.sentence} (${place(d)})`,
    });
    used.add(own);
    told.add(d.sentence);
  }

  const short = [];
  const forShort = [...defs.filter((d) => !used.has(termKey(d.term))), ...defs.filter((d) => used.has(termKey(d.term))).reverse()];
  for (const d of forShort) {
    if (short.length >= wantShort) break;
    const more = topSentences(a.sentences.filter((s) => s.text !== d.sentence && termPattern(d.term).test(s.text)), 1)[0];
    short.push({ type: 'short', prompt: `In your own words, explain: ${d.term}`, options: [], answer: more ? `${d.meaning} ${more.text}` : d.meaning, explanation: place(d) });
    used.add(termKey(d.term));
  }

  const blank = clozes(a, count - choice.length - short.length, used, told)
    .map((c) => ({ type: 'blank', prompt: c.prompt, options: [], answer: c.answer, explanation: `${c.sentence} (${c.where})` }));

  if (choice.length + short.length + blank.length < count) {
    for (const t of a.topics) {
      if (choice.length + short.length + blank.length >= count || !t.title) break;
      const points = topSentences(a.sentences.filter((s) => a.topics[s.topic] === t), 2);
      if (points.length) short.push({ type: 'short', prompt: `Summarize the main points of “${t.title}”.`, options: [], answer: points.map((p) => p.text).join(' '), explanation: place(points[0]) });
    }
  }
  const questions = [...shuffle([...choice, ...blank], random), ...short];
  if (!questions.length) throw new Error('This text has no clear terms or statements to build a quiz from. Try a reading with full paragraphs.');
  return questions;
}

export function makeGuide(a, { title, item = null, highlights = [], sources = [] }) {
  const out = [`# ${title}`];
  if (sources.length) out.push(`*Made from: ${sources.join(', ')}*`);
  if (item) out.push(itemBlock(item));

  const big = topSentences(a.sentences, 6);
  if (big.length) out.push('## Big ideas', big.map((s) => `- ${s.text}`).join('\n'));

  const defs = rankedDefinitions(a).slice(0, 24);
  if (defs.length) out.push('## Key terms', ['| Term | What it means |', '| --- | --- |', ...defs.map((d) => `| **${cell(d.term)}** | ${cell(d.meaning)} |`)].join('\n'));
  else if (a.terms.length) out.push('## Key terms', `Terms that come up most: ${a.terms.slice(0, 14).map((t) => `**${t.term}**`).join(', ')}.`);

  const parts = [];
  a.topics.forEach((t, i) => {
    const points = topSentences(a.sentences.filter((s) => s.topic === i && !big.includes(s)), 4);
    if (points.length) parts.push(`### ${t.title || (t.from ? `${t.source}, from ${t.from}` : t.source)}`, points.map((p) => `- ${p.text}`).join('\n'));
  });
  if (parts.length) out.push('## Section by section', ...parts);
  if (highlights.length) out.push('## Your highlights', highlights.map((h) => `> ${h.text.replace(/\s+/g, ' ')}${h.note ? `\n>\n> **Note:** ${h.note.replace(/\s+/g, ' ')}` : ''}`).join('\n\n'));

  const check = makeQuizOrNone(a, 6).map((q, i) => `${i + 1}. ${q.prompt.replace(/\n/g, ' ')}`);
  if (check.length) out.push('## Check yourself', check.join('\n'));
  return `${out.join('\n\n')}\n`;
}

const makeQuizOrNone = (a, n) => { try { return makeQuiz(a, n); } catch { return []; } };

function itemBlock(item) {
  const facts = [];
  if (item.due_at) facts.push(`**Due:** ${new Date(item.due_at).toLocaleString('en-US', item.all_day ? { dateStyle: 'full' } : { dateStyle: 'full', timeStyle: 'short' })}`);
  if (item.weight) facts.push(`**Worth:** ${item.weight}% of the grade`);
  const todo = (item.subtasks ?? []).map((s) => `- [${s.done ? 'x' : ' '}] ${s.title}`).join('\n');
  return [`## About this ${item.type}`, facts.join('  \n'), item.prompt.trim() && item.prompt.trim().split('\n').map((l) => `> ${l}`).join('\n'), todo].filter(Boolean).join('\n\n');
}

// A packet is made to be printed and written on, with the answers on their own last page.
export function makePacket(a, options) {
  const { title, item = null, highlights = [], sources = [] } = options;
  const out = [`# ${title}`, 'Name: ______________________________    Date: ________________'];
  if (sources.length) out.push(`*Made from: ${sources.join(', ')}*`);
  if (item) out.push(itemBlock(item));

  const big = topSentences(a.sentences, 8);
  if (big.length) out.push('## Part 1: What to know', big.map((s) => `- [ ] ${s.text}`).join('\n'));

  const defs = rankedDefinitions(a).slice(0, 18);
  if (defs.length) out.push('## Part 2: Vocabulary', ['| Term | Meaning | My own example |', '| --- | --- | --- |', ...defs.map((d) => `| **${cell(d.term)}** | ${cell(d.meaning)} |  |`)].join('\n'));

  if (highlights.length) out.push('## Passages to review', highlights.slice(0, 12).map((h) => `> ${h.text.replace(/\s+/g, ' ')}`).join('\n\n'));

  const questions = makeQuizOrNone(a, 14);
  if (questions.length) {
    out.push('## Part 3: Practice');
    questions.forEach((q, i) => {
      out.push(`**${i + 1}.** ${q.prompt.replace(/\n/g, '  \n')}`);
      if (q.type === 'choice') out.push(q.options.map((o, j) => `(${'ABCD'[j]}) ${o}`).join('  \n'));
      if (q.type === 'short') out.push('\\lines 4');
    });
    out.push('\\pagebreak', '## Answer key', questions.map((q, i) => `${i + 1}. ${q.type === 'choice' ? `(${'ABCD'[q.options.indexOf(q.answer)]}) ` : ''}${q.answer}`).join('\n'));
  }
  out.push('## My notes', '\\lines 8');
  return `${out.join('\n\n')}\n`;
}
