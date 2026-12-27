// Answer checking, shared by the quiz runner (instant feedback) and the store (saved scores).
export function normalize(s) {
  return String(s ?? '')
    .normalize('NFKD').replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}%.+\-/ ]/gu, ' ')
    .replace(/(^|\s)(the|a|an)(?=\s)/g, ' ')
    .replace(/[.\-]+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

const singular = (s) => s.replace(/ies$/, 'y').replace(/(ch|sh|x|ss)es$/, '$1').replace(/([^s])s$/, '$1');

// Forgives case, articles, plurals and one small typo in longer words, but never in numbers.
export function blankMatches(given, answer) {
  const g = normalize(given);
  if (!g) return false;
  return String(answer).split('|').some((option) => {
    const a = normalize(option);
    if (!a) return false;
    if (g === a || singular(g) === singular(a)) return true;
    if (/\d/.test(a) || /\d/.test(g) || a.length < 6) return false;
    return editDistance(g, a) <= (a.length > 11 ? 2 : 1);
  });
}

export function isCorrect(question, given, self) {
  if (question.type === 'choice') return given === question.answer;
  if (question.type === 'blank') return blankMatches(given, question.answer);
  return self === true;
}

export function gradeQuiz(questions, answers) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const scored = answers.filter((a) => byId.has(a.question_id)).map((a) => ({
    question_id: a.question_id,
    given: String(a.given ?? '').slice(0, 8000),
    correct: isCorrect(byId.get(a.question_id), a.given, a.self),
  }));
  return { correct: scored.filter((a) => a.correct).length, total: scored.length, answers: scored };
}
