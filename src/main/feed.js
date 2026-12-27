import { parseCalendar } from './ics.js';

const MAX_BYTES = 20 * 1024 * 1024;
const TIMEOUT = 30_000;

export function cleanFeedUrl(raw) {
  let url;
  try {
    url = new URL(String(raw).trim().replace(/^webcals?:/i, 'https:'));
  } catch {
    throw new Error('That is not a web address. Copy the whole calendar URL from Moodle and paste it here.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('The calendar address has to start with https://');
  return url.href;
}

// The address carries a private token, so only the site is ever shown.
export const feedHint = (url) => `${new URL(url).host}/…`;

export async function downloadFeed(url, fetcher = fetch) {
  let res;
  try {
    res = await fetcher(url, { headers: { Accept: 'text/calendar, */*;q=0.5' }, signal: AbortSignal.timeout(TIMEOUT) });
  } catch (err) {
    throw new Error(err?.name === 'TimeoutError' ? 'Moodle took too long to answer. Try again in a minute.' : 'Could not reach Moodle. Check your internet connection.');
  }
  const fallback = 'You can also download the .ics file in your browser and import it here.';
  if (res.status === 401 || res.status === 403) throw new Error(`Moodle refused this address (${res.status}). Copy a fresh calendar URL from Moodle. ${fallback}`);
  if (res.status === 404) throw new Error('Moodle has no calendar at this address. Copy a fresh calendar URL from Moodle.');
  if (!res.ok) throw new Error(`Moodle answered with an error (${res.status}). ${fallback}`);
  if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error('That calendar is too large to import.');
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error('That calendar is too large to import.');
  if (!/BEGIN:VCALENDAR/i.test(bytes.subarray(0, 4096).toString('latin1'))) {
    throw new Error(`This address gave a web page instead of a calendar. Copy the calendar URL again. ${fallback}`);
  }
  return bytes;
}

const key = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function matchCourse(courses, event) {
  const tags = event.categories.map(key).filter(Boolean);
  const aliases = (c) => c.moodle_alias.split(',').map(key).filter(Boolean);
  for (const test of [
    (c) => aliases(c).some((a) => tags.includes(a)),
    (c) => key(c.code) && tags.includes(key(c.code)),
    (c) => key(c.name) && tags.includes(key(c.name)),
  ]) {
    const hit = courses.find(test);
    if (hit) return hit;
  }
  // "BIO101-01-F26" still belongs to "BIO 101", but "BIO1012" does not.
  const codes = courses.map((c) => ({ c, code: key(c.code) })).filter((x) => x.code.length >= 4 && /\d/.test(x.code)).sort((a, b) => b.code.length - a.code.length);
  for (const text of event.categories.length ? event.categories : [event.summary]) {
    const hit = codes.find((x) => new RegExp(`(?<!\\p{L})${[...x.code].join('[^\\p{L}\\p{N}]*')}(?!\\d)`, 'iu').test(text));
    if (hit) return hit.c;
  }
  return null;
}

export function describeEvent(summary) {
  const m = /^(.*?)\s+(is due|closes|opens|due|ends|starts)\s*$/i.exec(summary);
  const title = (m?.[1] ?? summary).trim() || summary;
  const verb = m?.[2].toLowerCase() ?? '';
  return { title, opening: verb === 'opens' || verb === 'starts', type: guessType(title, verb) };
}

function guessType(title, verb) {
  const t = title.toLowerCase();
  if (/\b(quiz|quizzes)\b/.test(t)) return 'quiz';
  if (/\b(exam|midterm|mid-term|finals?|test)\b/.test(t) && !/\bfinal (paper|project|essay|draft|report|presentation)\b/.test(t)) return 'exam';
  if (/\b(project|presentation|capstone)\b/.test(t)) return 'project';
  if (/\b(read|reading|readings|chapters?)\b/.test(t) && !/\b(response|reflection|journal|log|worksheet|questions|summary|notes)\b/.test(t)) return 'reading';
  return verb === 'closes' ? 'quiz' : 'assignment';
}

// Idempotent: a field only changes when Moodle's own value changed since the last sync, so a
// title, date, note or status edited here is kept.
export function syncEvents(store, feedId, input) {
  const { events, skipped, name } = parseCalendar(input);
  const feed = store.feedRow(feedId);
  if (!feed) throw new Error('That calendar was removed.');
  const now = store.now();
  const result = { added: 0, updated: 0, unchanged: 0, coursesAdded: 0, dismissed: 0, missing: 0, repeating: 0, skipped, total: events.length, name };

  store.tx(() => {
    // Moodle's event ids are the same in every export, so work first brought in by a file, or by a
    // calendar that was removed since, is picked up here instead of being added twice.
    const dismissed = new Set(store.all('SELECT uid FROM feed_dismissed').map((r) => r.uid));
    const adoptable = new Set([null, ...store.all("SELECT id FROM feeds WHERE kind = 'file'").map((f) => f.id)]);
    const known = new Map(store.all('SELECT * FROM items WHERE feed_uid IS NOT NULL ORDER BY feed_id IS ?', feedId).map((i) => [i.feed_uid, i]));
    const seen = new Set();

    // "Quiz 1 opens" and "Quiz 1 closes" are one quiz with two dates.
    const described = events.map((e) => ({ ...e, ...describeEvent(e.summary) }));
    const pairKey = (e) => `${e.categories.map(key).join()}|${key(e.title)}`;
    const closing = new Map(described.filter((e) => !e.opening).map((e) => [pairKey(e), e]));
    const list = described.filter((e) => {
      const close = e.opening && closing.get(pairKey(e));
      if (!close || close.at < e.at) return true;
      close.opensAt = e.at;
      return false;
    });

    for (const e of list) {
      if (seen.has(e.uid)) continue;
      seen.add(e.uid);
      if (e.repeats) result.repeating++;
      if (dismissed.has(e.uid)) { result.dismissed++; continue; }
      const title = (e.opening ? e.summary : e.title).slice(0, 300);
      const old = known.get(e.uid);
      if (old) {
        const change = {};
        if (e.at !== old.feed_due) Object.assign(change, { feed_due: e.at, due_at: e.at, all_day: e.allDay ? 1 : 0 });
        if (title !== old.feed_title) Object.assign(change, { feed_title: title, title });
        if (e.description !== old.feed_text) {
          change.feed_text = e.description;
          if (old.prompt === old.feed_text) change.prompt = e.description;
        }
        if ((e.opensAt ?? null) !== old.opens_at) change.opens_at = e.opensAt ?? null;
        if (old.feed_missing) change.feed_missing = 0;
        if (old.feed_id !== feedId && adoptable.has(old.feed_id)) store.patch('items', old.id, { feed_id: feedId });
        if (Object.keys(change).length) {
          store.patch('items', old.id, { ...change, updated_at: now });
          result.updated++;
        } else result.unchanged++;
        continue;
      }
      let course = matchCourse(store.courses(), e);
      if (!course && feed.create_courses && e.categories[0]) {
        const tag = e.categories[0].slice(0, 120);
        course = store.saveCourse({ name: tag, code: tag.length <= 20 && !/\s/.test(tag) ? tag : '', moodle_alias: tag });
        result.coursesAdded++;
      }
      store.insert('items', {
        course_id: course?.id ?? null, type: e.type, title, due_at: e.at, all_day: e.allDay ? 1 : 0, opens_at: e.opensAt ?? null,
        prompt: e.description, link: e.url, source: 'moodle', feed_id: feedId, feed_uid: e.uid,
        feed_title: title, feed_due: e.at, feed_text: e.description, created_at: now, updated_at: now,
      });
      result.added++;
    }

    // Moodle only exports a window of dates. Something still ahead, inside that window and gone
    // from the feed was removed by the teacher: it is marked, never deleted.
    const last = Math.max(0, ...events.map((e) => e.at));
    for (const old of known.values()) {
      if (old.feed_id !== feedId || seen.has(old.feed_uid) || old.feed_due == null || old.feed_due < now || old.feed_due > last) continue;
      result.missing++;
      if (!old.feed_missing) store.patch('items', old.id, { feed_missing: 1 });
    }
    store.patch('feeds', feedId, { last_sync_at: now, last_result: JSON.stringify(result), last_error: '' });
  });
  return result;
}
