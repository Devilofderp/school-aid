// Turns an assignment plus reading excerpts into one self-contained prompt, and says exactly
// what shape the answer has to come back in so Import can load it.
import { STOP, toTopics, wordCount, words } from './text.js';

export const PROMPT_KINDS = {
  all: 'Study guide, flashcards and quiz',
  guide: 'Study guide',
  cards: 'Flashcards',
  quiz: 'Practice quiz',
  hints: 'Hints for an assignment',
};
export const DEFAULT_BUDGET = 24_000;

const SHAPES = {
  guide: '  "guide": "The whole study guide as Markdown, with ## headings, short bullets and a key-terms table"',
  cards: '  "flashcards": [\n    { "front": "term or question", "back": "short answer" }\n  ]',
  quiz: `  "quiz": [
    { "type": "choice", "question": "…", "options": ["…", "…", "…", "…"], "answer": "exact text of the right option", "explanation": "why" },
    { "type": "blank", "question": "A sentence with _____ in place of the key word", "answer": "the missing word", "explanation": "the full sentence" },
    { "type": "short", "question": "…", "answer": "a model answer in 1-3 sentences", "explanation": "what a good answer includes" }
  ]`,
};
const ASKS = {
  all: 'Create a study guide, 20 flashcards and a 12-question practice quiz (a mix of the three question types) from the material below.',
  guide: 'Create a clear study guide from the material below.',
  cards: 'Create 25 flashcards from the material below. One fact per card, short backs.',
  quiz: 'Create a 15-question practice quiz from the material below, mixing the three question types. Make the wrong options believable.',
  hints: 'Help me work through this assignment on my own. Explain what it is asking, break it into steps, point to the parts of the readings that matter for each step, and ask me 3 questions that check whether I am on the right track. Give hints, not finished answers.',
};

export function buildPrompt({ kind = 'all', course = null, item = null, sections = [], highlights = [], extra = '', budget = DEFAULT_BUDGET }) {
  if (!ASKS[kind]) throw new Error('Pick what to make first.');
  const focus = [item?.title, item?.prompt, item?.notes, extra].filter(Boolean).join(' ');
  const { text, trimmed } = selectExcerpts(sections, focus, budget);
  if (!text && !item && !highlights.length) throw new Error('Pick a reading or an assignment first.');

  const parts = [ASKS[kind], ''];
  if (extra.trim()) parts.push(`Also: ${extra.trim()}`, '');
  parts.push('Use only the material here. If something needed is missing from it, say so instead of guessing.');
  if (kind !== 'hints') {
    const shape = kind === 'all' ? [SHAPES.guide, SHAPES.cards, SHAPES.quiz] : [SHAPES[kind]];
    parts.push('', 'Reply with one JSON object in a code block and nothing else, in exactly this shape:', '```json', `{\n  "title": "short title",\n${shape.join(',\n')}\n}`, '```');
  } else parts.push('Reply in Markdown.');

  if (course) parts.push('', '=== COURSE ===', [course.name, course.code, course.term].filter(Boolean).join(' · '));
  if (item) {
    parts.push('', `=== ${item.type.toUpperCase()} ===`, item.title);
    if (item.due_at) parts.push(`Due: ${new Date(item.due_at).toLocaleString('en-US', { dateStyle: 'full', ...(item.all_day ? {} : { timeStyle: 'short' }) })}`);
    if (item.weight) parts.push(`Worth ${item.weight}% of the grade`);
    if (item.prompt.trim()) parts.push('', item.prompt.trim());
    if (item.notes.trim()) parts.push('', 'My notes:', item.notes.trim());
    if (item.subtasks?.length) parts.push('', 'My steps:', ...item.subtasks.map((s) => `- [${s.done ? 'x' : ' '}] ${s.title}`));
  }
  if (highlights.length) parts.push('', '=== PASSAGES I HIGHLIGHTED ===', ...highlights.map((h) => `- "${h.text.replace(/\s+/g, ' ')}"${h.note ? ` (my note: ${h.note})` : ''}`));
  if (text) parts.push('', `=== READINGS${trimmed ? ' (the most relevant parts)' : ''} ===`, text);
  const prompt = `${parts.join('\n')}\n`;
  return { prompt, trimmed, words: wordCount(prompt), characters: prompt.length };
}

// Everything goes in when it fits. When it doesn't, the passages closest to the assignment go
// first, and they are put back in reading order.
export function selectExcerpts(sections, focus, budget) {
  const full = render(sections.map((s) => ({ source: s.source, label: s.label, text: s.text })));
  if (full.length <= budget) return { text: full, trimmed: false };

  const want = new Set(words(focus).filter((w) => !STOP.has(w) && w.length > 2));
  const chunks = [];
  for (const topic of toTopics(sections)) {
    let cur = null;
    for (const p of topic.paragraphs) {
      if (!cur || cur.text.length + p.text.length > 1800) chunks.push((cur = { source: topic.source, label: p.where, title: topic.title, text: '', order: chunks.length }));
      cur.text += (cur.text ? '\n' : '') + p.text.slice(0, 3000);
    }
  }
  const n = chunks.length;
  const seenIn = new Map();
  for (const c of chunks) {
    c.bag = new Set(words(`${c.title} ${c.text}`));
    for (const w of want) if (c.bag.has(w)) seenIn.set(w, (seenIn.get(w) ?? 0) + 1);
  }
  for (const c of chunks) {
    c.score = 0;
    for (const w of want) if (c.bag.has(w)) c.score += Math.log(1 + n / seenIn.get(w));
  }
  // With nothing to aim for, sample evenly instead of only taking the first pages.
  const ranked = [...seenIn.values()].length ? [...chunks].sort((a, b) => b.score - a.score || a.order - b.order) : spread(chunks, budget);
  const picked = [];
  let used = 0;
  for (const c of ranked) {
    const size = c.text.length + 80;
    if (used + size > budget) continue;
    picked.push(c);
    used += size;
  }
  return { text: render(picked.sort((a, b) => a.order - b.order)), trimmed: true };
}

function spread(chunks, budget) {
  const average = chunks.reduce((n, c) => n + c.text.length + 80, 0) / chunks.length;
  const step = Math.max(1, chunks.length / Math.max(1, Math.floor(budget / average)));
  const first = [];
  for (let i = 0; i < chunks.length; i += step) first.push(chunks[Math.floor(i)]);
  return [...new Set([...first, ...chunks])];
}

function render(list) {
  const out = [];
  let head = '';
  for (const s of list) {
    if (!s.text.trim()) continue;
    const h = `[${s.source}, ${s.label}]`;
    if (h !== head) out.push(h);
    head = h;
    out.push(s.text.trim(), '');
  }
  return out.join('\n').trim();
}
