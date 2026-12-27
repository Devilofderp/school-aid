// Loads study material that came back from another tool, as JSON or as Markdown.

const pick = (o, ...keys) => { for (const k of keys) if (o?.[k] != null && o[k] !== '') return o[k]; };
const str = (v) => (v == null ? '' : typeof v === 'string' ? v.trim() : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '');

const CUT_OFF = 'This JSON is cut off or has a mistake in it. Copy the whole reply, from the first { to the last }, and try again.';

// Every balanced {…} or […] in the text, ignoring braces inside strings.
function* jsonBlocks(source) {
  for (let i = 0; i < source.length; i++) {
    if (source[i] !== '{' && source[i] !== '[') continue;
    let level = 0;
    let quoted = false;
    let closed = false;
    for (let j = i; j < source.length; j++) {
      const c = source[j];
      if (quoted) {
        if (c === '\\') j++;
        else if (c === '"') quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === '{' || c === '[') level++;
      else if ((c === '}' || c === ']') && --level === 0) {
        yield source.slice(i, j + 1);
        i = j;
        closed = true;
        break;
      }
    }
    // Whatever is still readable inside would be only part of the material.
    if (!closed && /^(\{\s*"|\[\s*\{)/.test(source.slice(i, i + 40))) throw new Error(CUT_OFF);
  }
}

function parseLoose(block) {
  const noCommas = block.replace(/("(?:\\.|[^"\\])*")|,(\s*[}\]])/g, (_, s, end) => s ?? end);
  // Raw line breaks inside strings are the most common way copied JSON is broken.
  const escaped = noCommas.replace(/"(?:\\.|[^"\\])*"/gs, (s) => s.replace(/\r?\n/g, '\\n').replace(/\t/g, '\\t'));
  for (const attempt of [block, noCommas, escaped]) {
    try { return JSON.parse(attempt); } catch { /* try the next repair */ }
  }
  return undefined;
}

export function parseStudyText(input) {
  const source = String(input ?? '').replace(/^\uFEFF/, '').trim();
  if (!source) throw new Error('Paste the reply first, or choose a file.');
  for (const block of jsonBlocks(source)) {
    if (block.length < 12) continue;
    const data = parseLoose(block);
    if (data === undefined) continue;
    const out = readStudy(data);
    if (out) return out;
  }
  if (/^\s*(```(json)?\s*)?[{[]\s*("|\{)/.test(source)) {
    throw new Error(CUT_OFF);
  }
  const markdown = source.replace(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/, '$1');
  const title = /^#{1,3}\s+(.+)$/m.exec(markdown)?.[1].replace(/[*_`#]/g, '').trim() ?? '';
  return { title, guide: markdown, cards: [], questions: [], skipped: 0 };
}

function readStudy(data) {
  let skipped = 0;
  const root = Array.isArray(data) ? { items: data } : data;
  if (!root || typeof root !== 'object') return null;
  const nested = pick(root, 'study', 'data', 'result');
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    const inner = readStudy(nested);
    if (inner) return { ...inner, title: inner.title || str(root.title) };
  }

  const loose = Array.isArray(root.items) ? root.items : [];
  const looksLikeQuiz = (o) => o && typeof o === 'object' && (pick(o, 'options', 'choices') || /choice|blank|short|cloze/i.test(str(o.type)));
  const list = (v) => (Array.isArray(v) ? v : Array.isArray(v?.questions) ? v.questions : Array.isArray(v?.cards) ? v.cards : []);
  const rawCards = [...list(pick(root, 'flashcards', 'cards', 'deck')), ...loose.filter((o) => !looksLikeQuiz(o))];
  const rawQuestions = [...list(pick(root, 'quiz', 'questions', 'practice_quiz', 'practiceQuiz')), ...loose.filter(looksLikeQuiz)];

  const cards = [];
  for (const c of rawCards) {
    const front = str(pick(c, 'front', 'term', 'question', 'prompt', 'q'));
    const back = str(pick(c, 'back', 'definition', 'answer', 'meaning', 'a'));
    if (front && back) cards.push({ front, back });
    else skipped++;
  }
  const questions = [];
  for (const q of rawQuestions) {
    const clean = readQuestion(q);
    if (clean) questions.push(clean);
    else skipped++;
  }
  const guide = readGuide(pick(root, 'guide', 'study_guide', 'studyGuide', 'markdown', 'sections'));
  if (!cards.length && !questions.length && !guide) return null;
  return { title: str(pick(root, 'title', 'name')), guide, cards, questions, skipped };
}

function readGuide(g) {
  if (typeof g === 'string') return g.trim();
  const sections = Array.isArray(g) ? g : g?.sections;
  if (Array.isArray(sections)) {
    return sections.map((s) => {
      if (typeof s === 'string') return s;
      const body = pick(s, 'content', 'body', 'text', 'points', 'bullets');
      return `## ${str(pick(s, 'heading', 'title')) || 'Section'}\n\n${Array.isArray(body) ? body.map((b) => `- ${str(b)}`).join('\n') : str(body)}`;
    }).join('\n\n');
  }
  return str(pick(g, 'markdown', 'body', 'content'));
}

function readQuestion(q) {
  if (!q || typeof q !== 'object') return null;
  let prompt = str(pick(q, 'question', 'prompt', 'q', 'text', 'sentence'));
  const explanation = str(pick(q, 'explanation', 'why', 'rationale', 'feedback'));
  const rawOptions = pick(q, 'options', 'choices');
  const label = (o) => str(typeof o === 'object' && o ? pick(o, 'text', 'label', 'value', 'option') : o);
  const pairs = Array.isArray(rawOptions) ? rawOptions.map((o, i) => ['ABCDEFGHIJ'[i], label(o)]) : rawOptions && typeof rawOptions === 'object' ? Object.entries(rawOptions).map(([k, v]) => [k.toUpperCase(), label(v)]) : [];
  const bare = (s) => s.replace(/^\(?[A-J][.):]\s+/, '').trim();
  const lettered = pairs.length > 1 && pairs.every(([, o]) => /^\(?[A-J][.):]\s+/.test(o));
  const options = [...new Set(pairs.map(([, o]) => (lettered ? bare(o) : o)).filter(Boolean))];
  const raw = pick(q, 'answer', 'correct', 'correct_answer', 'correctAnswer', 'answers', 'solution');
  const index = pick(q, 'answer_index', 'answerIndex', 'correct_index', 'correctIndex');
  const type = str(q.type).toLowerCase();
  if (!prompt) return null;

  if (options.length >= 2) {
    let answer = null;
    const value = str(Array.isArray(raw) ? raw[0] : raw);
    const at = Number.isInteger(index) ? index : typeof raw === 'number' ? raw : null;
    const same = (a, b) => a.toLowerCase().replace(/[\s.]+$/, '') === b.toLowerCase().replace(/[\s.]+$/, '');
    answer = options.find((o) => o === value) ?? options.find((o) => same(o, value) || same(o, bare(value))) ?? null;
    if (!answer && at != null) answer = options[at] ?? null;
    if (!answer) {
      const letter = /^\(?([A-J])\)?[.):]?(\s|$)/i.exec(value)?.[1]?.toUpperCase();
      const byLetter = letter && pairs.find(([k]) => k === letter)?.[1];
      if (byLetter) answer = lettered ? bare(byLetter) : byLetter;
    }
    return answer ? { type: 'choice', prompt, options, answer, explanation } : null;
  }

  if (/^(true|false)$/i.test(str(raw)) || typeof raw === 'boolean') {
    return { type: 'choice', prompt, options: ['True', 'False'], answer: /^true$/i.test(String(raw)) ? 'True' : 'False', explanation };
  }
  const blank = /_{2,}|\[(?:blank|\.\.\.)\]|\.{4,}/i;
  const answer = Array.isArray(raw) ? raw.map(str).filter(Boolean).join('|') : str(raw);
  if (!answer) return null;
  if (/blank|cloze|fill/.test(type) || (!type && blank.test(prompt))) {
    prompt = blank.test(prompt) ? prompt.replace(new RegExp(blank.source, 'gi'), '_____') : `${prompt} _____`;
    return { type: 'blank', prompt, options: [], answer, explanation };
  }
  return { type: 'short', prompt, options: [], answer: answer.replaceAll('|', '; '), explanation };
}
