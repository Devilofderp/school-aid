// SM-2 spaced repetition. Again / Hard / Good / Easy map to recall quality 1 / 3 / 4 / 5.
const MINUTE = 60_000;
const DAY = 86_400_000;
const QUALITY = { again: 1, hard: 3, good: 4, easy: 5 };
const MIN_EASE = 1.3;
const MAX_INTERVAL = 365 * 5;

export const RATINGS = ['again', 'hard', 'good', 'easy'];

export function review(card, rating, now = Date.now()) {
  const q = QUALITY[rating];
  if (!q) throw new Error(`Unknown rating: ${rating}`);
  const ease = Math.max(MIN_EASE, card.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));

  if (rating === 'again') {
    return {
      ease,
      reps: 0,
      interval_days: 0,
      lapses: card.lapses + (card.reps > 0 ? 1 : 0),
      due_at: now + 10 * MINUTE,
      reviewed_at: now,
    };
  }

  const reps = card.reps + 1;
  let days;
  if (reps === 1) days = { hard: 1, good: 2, easy: 4 }[rating];
  else if (reps === 2) days = { hard: 3, good: 6, easy: 8 }[rating];
  else {
    const factor = { hard: 1.2, good: ease, easy: ease * 1.3 }[rating];
    days = Math.max(card.interval_days + 1, Math.round(card.interval_days * factor));
  }
  days = Math.min(days, MAX_INTERVAL);
  return { ease, reps, interval_days: days, lapses: card.lapses, due_at: now + days * DAY, reviewed_at: now };
}

export function previewIntervals(card, now = Date.now()) {
  return Object.fromEntries(RATINGS.map((r) => [r, describeInterval(review(card, r, now).due_at - now)]));
}

export function describeInterval(ms) {
  if (ms < DAY) return `${Math.round(ms / MINUTE)} min`;
  const days = Math.round(ms / DAY);
  if (days < 31) return `${days} ${days === 1 ? 'day' : 'days'}`;
  if (days < 365) return `${Math.round(days / 30.4)} mo`;
  return `${(days / 365).toFixed(1)} yr`;
}
