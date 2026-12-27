import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanFeedUrl, describeEvent, matchCourse } from '../src/main/feed.js';
import { makeApp, makeIcs } from './support/samples.js';

const DAY = 86_400_000;
const now = Date.UTC(2027, 0, 10, 12);
const ADDRESS = 'https://moodle.example.edu/calendar/export_execute.php?userid=9&authtoken=s3cr3tt0k3nvalue&preset_what=all';
const base = [
  { uid: 1, title: 'Essay 1 is due', text: 'Five pages.', at: now + 3 * DAY, course: 'ENG210-S27' },
  { uid: 2, title: 'Quiz 1 opens', at: now + 1 * DAY, course: 'BIO101-01-S27' },
  { uid: 3, title: 'Quiz 1 closes', at: now + 2 * DAY, course: 'BIO101-01-S27' },
  { uid: 4, title: 'Midterm Exam', at: now + 9 * DAY, course: 'BIO101-01-S27' },
  { uid: 5, title: 'Advising day', at: now + 20 * DAY },
];
const change = (uid, more) => base.map((e) => (e.uid === uid ? { ...e, ...more } : e));

function setup(t) {
  const feed = { events: base, calls: 0, reply: null };
  const fetcher = async () => { feed.calls++; return feed.reply?.() ?? new Response(makeIcs(feed.events)); };
  const app = makeApp(t, { now: () => now, fetcher });
  const find = (title) => app.store.items().find((i) => i.title === title);
  return { ...app, feed, find };
}

test('first sync adds work, joins quiz dates and creates missing courses', async (t) => {
  const { api, store, find } = setup(t);
  store.saveCourse({ name: 'Biology', code: 'BIO 101' });
  const { result } = await api.addFeedUrl({ url: ADDRESS });
  assert.deepEqual([result.added, result.coursesAdded], [4, 1]);
  assert.equal(find('Quiz 1').type, 'quiz');
  assert.equal(find('Quiz 1').opens_at, now + DAY);
  assert.equal(find('Quiz 1').course_name, 'Biology', 'BIO101-01-S27 is matched to BIO 101');
  assert.equal(find('Midterm Exam').type, 'exam');
  assert.equal(find('Essay 1').course_code, 'ENG210-S27');
  assert.equal(find('Essay 1').prompt, 'Five pages.');
  assert.equal(find('Advising day').course_id, null);
});

test('syncing again changes nothing, and never touches notes, status or steps', async (t) => {
  const { api, store, feed, find } = setup(t);
  const { feedId } = await api.addFeedUrl({ url: ADDRESS });
  const { id } = find('Essay 1');
  store.saveItem({ id, notes: 'Use the library source', status: 'doing', priority: 'high', subtasks: [{ title: 'Outline' }], title: 'Essay 1 (Hamlet)', prompt: 'My own summary' });
  const again = await api.syncFeed(feedId);
  assert.deepEqual([again.added, again.updated, again.unchanged], [0, 0, 4]);

  feed.events = change(1, { at: now + 5 * DAY, text: 'Six pages.' });
  const moved = await api.syncFeed(feedId);
  assert.deepEqual([moved.added, moved.updated], [0, 1]);
  const after = store.item(id);
  assert.equal(after.due_at, now + 5 * DAY, 'a new date from Moodle comes through');
  assert.deepEqual([after.notes, after.status, after.priority, after.title, after.prompt], ['Use the library source', 'doing', 'high', 'Essay 1 (Hamlet)', 'My own summary']);
  assert.equal(after.subtasks.length, 1);
  assert.equal(store.items().length, 4);
});

test('a date changed by hand stays until Moodle itself changes it', async (t) => {
  const { api, store, feed, find } = setup(t);
  const { feedId } = await api.addFeedUrl({ url: ADDRESS });
  const { id } = find('Essay 1');
  store.saveItem({ id, due_at: now + 2 * DAY });
  await api.syncFeed(feedId);
  assert.equal(store.item(id).due_at, now + 2 * DAY);
  feed.events = change(1, { at: now + 6 * DAY });
  await api.syncFeed(feedId);
  assert.equal(store.item(id).due_at, now + 6 * DAY);
});

test('deleted items stay deleted; items gone from Moodle are marked, not removed', async (t) => {
  const { api, feed, find } = setup(t);
  const { feedId } = await api.addFeedUrl({ url: ADDRESS });
  api.deleteItem(find('Midterm Exam').id);
  feed.events = base.filter((e) => e.uid !== 1);
  const r = await api.syncFeed(feedId);
  assert.deepEqual([r.added, r.dismissed, r.missing], [0, 1, 1]);
  assert.equal(find('Essay 1').feed_missing, 1);
  feed.events = base;
  await api.syncFeed(feedId);
  assert.equal(find('Essay 1').feed_missing, 0);
  assert.equal(find('Midterm Exam'), undefined);
});

test('the address is encrypted, shown only as a site name, and never in an error', async (t) => {
  const { api, store, feed } = setup(t);
  const { feedId } = await api.addFeedUrl({ url: ADDRESS.replace('https:', 'webcal:') });
  assert.ok(!JSON.stringify(store.all('SELECT * FROM feeds')).includes('s3cr3t'));
  assert.ok(!/s3cr3t|url_secret/.test(JSON.stringify(api.overview())));
  assert.equal(api.feeds()[0].url_hint, 'moodle.example.edu/…');
  feed.reply = () => new Response('<html>Just a moment</html>');
  await assert.rejects(api.syncFeed(feedId), (e) => /web page instead of a calendar/.test(e.message) && /download the \.ics/.test(e.message) && !e.message.includes('s3cr3t'));
  assert.match(api.feeds()[0].last_error, /web page/);
  assert.equal(store.items().length, 4, 'a failed sync loses nothing');
  feed.reply = () => new Response('', { status: 403 });
  await assert.rejects(api.syncFeed(feedId), /refused/);
  feed.reply = null;
  await api.syncFeed(feedId);
  assert.equal(api.feeds()[0].last_error, '');
});

test('a bad first address saves nothing, and the same address twice is one calendar', async (t) => {
  const { api, feed } = setup(t);
  await assert.rejects(api.addFeedUrl({ url: 'my moodle' }), /not a web address/);
  await assert.rejects(api.addFeedUrl({ url: 'file:///c:/x' }), /https/);
  feed.reply = () => new Response('', { status: 404 });
  await assert.rejects(api.addFeedUrl({ url: ADDRESS }), /no calendar/);
  assert.equal(api.feeds().length, 0);
  feed.reply = null;
  await api.addFeedUrl({ url: ADDRESS });
  await api.addFeedUrl({ url: ` ${ADDRESS} ` });
  assert.equal(api.feeds().length, 1);
  assert.equal(cleanFeedUrl('webcal://a.edu/x'), 'https://a.edu/x');
});

test('importing a newer file updates the same calendar', (t) => {
  const { api, store, find } = setup(t);
  api.addFeedFile({ bytes: makeIcs(base), fileName: 'icalexport.ics', createCourses: false });
  const more = [...base, { uid: 6, title: 'Reading: Chapter 4', at: now + DAY }];
  const { result } = api.addFeedFile({ bytes: makeIcs(more), fileName: 'icalexport (1).ics', createCourses: false });
  assert.deepEqual([result.added, result.unchanged, api.feeds().length, store.courses().length], [1, 4, 1, 0]);
  assert.equal(find('Reading: Chapter 4').type, 'reading');
});

test('removing a calendar keeps its work, and connecting again does not double it', async (t) => {
  const { api, store, find } = setup(t);
  const { feedId } = await api.addFeedUrl({ url: ADDRESS });
  store.saveItem({ id: find('Essay 1').id, notes: 'Keep me' });
  api.deleteFeed(feedId);
  assert.equal(store.items().length, 4);
  const second = await api.addFeedUrl({ url: ADDRESS });
  assert.equal(store.items().length, 4, 'the same Moodle events are picked up again');
  assert.equal(find('Essay 1').notes, 'Keep me');
  api.deleteFeed(second.feedId, { removeItems: true });
  assert.equal(store.items().length, 0);
});

test('background sync waits two hours between tries and respects the switch', async (t) => {
  const { api, feed } = setup(t);
  const { feedId } = await api.addFeedUrl({ url: ADDRESS });
  await api.syncDue();
  assert.equal(feed.calls, 1);
  await api.syncDue(true);
  assert.equal(feed.calls, 2);
  api.setFeedAutoSync(feedId, false);
  await api.syncDue(true);
  assert.equal(feed.calls, 2);
});

test('course matching and event names', () => {
  const courses = [{ id: 1, name: 'Biology', code: 'BIO 101', moodle_alias: '' }, { id: 2, name: 'Micro', code: 'BIO 1012', moodle_alias: '' }, { id: 3, name: 'Art', code: '', moodle_alias: 'X-9, ART_F' }];
  const match = (tag, summary = '') => matchCourse(courses, { categories: tag ? [tag] : [], summary })?.id ?? null;
  assert.deepEqual([match('BIO101-S27'), match('BIO1012-S27'), match('art-f'), match('Biology'), match('CHEM200'), match('', 'BIO 101 lab')], [1, 2, 3, 1, null, 1]);
  assert.deepEqual(describeEvent('Final paper is due'), { title: 'Final paper', opening: false, type: 'assignment' });
  assert.equal(describeEvent('Unit 3 test closes').type, 'exam');
  assert.equal(describeEvent('Group project is due').type, 'project');
});
