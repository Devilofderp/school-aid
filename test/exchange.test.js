import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, selectExcerpts } from '../src/main/study/prompt.js';
import { parseStudyText } from '../src/main/study/importer.js';
import { buildRequest, maskKey, readReply, requestUrl, scrub } from '../src/main/connector.js';
import { CELL_CHAPTERS, makeApp, makeIcs } from './support/samples.js';

const sections = CELL_CHAPTERS.map(([t, p], i) => ({ source: 'Biology', label: `Page ${i + 1}`, text: `## ${t}\n\n${p.join('\n\n')}` }));
const KEY = 'sk-test-0123456789abcdefWXYZ';
const STUDY = {
  title: 'Membranes', guide: '## Diffusion\n\nMoves *down* a gradient.',
  flashcards: [{ front: 'Osmosis', back: 'Water moving across a membrane' }, { front: 'No back' }],
  quiz: [
    { type: 'choice', question: 'Which needs ATP?', options: ['Diffusion', 'Osmosis', 'Active transport', 'None'], answer: 'Active transport', explanation: 'It goes uphill.' },
    { type: 'blank', question: 'Water moves by ____.', answer: 'osmosis' },
    { type: 'short', question: 'Why do cells need membranes?', answer: 'To control what enters and leaves.' },
  ],
};

test('a study prompt carries the assignment, the readings and the reply format', () => {
  const item = { type: 'exam', title: 'Unit 2 exam', due_at: Date.UTC(2027, 0, 20, 18), all_day: 0, weight: 20, prompt: 'Covers membranes.', notes: 'Ask about ATP', subtasks: [{ title: 'Reread', done: 0 }] };
  const { prompt, trimmed } = buildPrompt({ kind: 'all', item, course: { name: 'Biology', code: 'BIO 101', term: '' }, sections, highlights: [{ text: 'All cells come from existing cells.', note: 'key' }], extra: 'Focus on osmosis' });
  assert.equal(trimmed, false);
  for (const part of ['=== EXAM ===', 'Unit 2 exam', 'Worth 20%', 'Covers membranes.', 'Ask about ATP', '- [ ] Reread', 'Focus on osmosis', 'Biology · BIO 101', '[Biology, Page 2]', 'Selective permeability refers to', '"flashcards"', '"quiz"', '"guide"', 'All cells come from existing cells.']) assert.ok(prompt.includes(part), part);
  assert.ok(!buildPrompt({ kind: 'cards', sections }).prompt.includes('"quiz"'));
  assert.match(buildPrompt({ kind: 'hints', item, sections }).prompt, /hints, not finished answers/);
  assert.throws(() => buildPrompt({ kind: 'all' }), /Pick a reading/);
});

test('long readings are cut to the parts that matter, in reading order', () => {
  const filler = Array.from({ length: 60 }, (_, i) => ({ source: 'Book', label: `Page ${i + 1}`, text: `## Topic ${i}\n\n${'Weather patterns shift slowly over the plains. '.repeat(20)}` }));
  filler[41].text = `## Membranes\n\n${CELL_CHAPTERS[1][1].join('\n\n')}`;
  filler[9].text = '## Osmosis\n\nOsmosis moves water through the membrane.';
  const { text, trimmed } = selectExcerpts(filler, 'osmosis membrane exam', 6000);
  assert.ok(trimmed && text.length <= 6500);
  assert.ok(text.indexOf('Page 10]') >= 0 && text.indexOf('Page 10]') < text.indexOf('Page 42]'));
  const even = selectExcerpts(filler, '', 6000).text;
  assert.ok(even.includes('Page 1]') && /Page [45]\d\]/.test(even), 'without a focus it samples the whole book');
});

test('what the prompt asks for is exactly what import reads', () => {
  const p = parseStudyText(`Here you go!\n\n\`\`\`json\n${JSON.stringify(STUDY, null, 2)}\n\`\`\`\nGood luck {on the exam}!`);
  assert.deepEqual([p.title, p.cards.length, p.questions.length, p.skipped], ['Membranes', 1, 3, 1]);
  assert.match(p.guide, /^## Diffusion/);
  assert.equal(p.questions[1].prompt, 'Water moves by _____.');
});

test('import copes with other shapes and small mistakes', () => {
  const q = (o) => parseStudyText(JSON.stringify({ quiz: [o] })).questions[0];
  assert.equal(q({ question: 'x', options: ['A) one', 'B) two'], answer: 'B' }).answer, 'two');
  assert.equal(q({ question: 'x', options: ['one', 'two'], answer: 1 }).answer, 'two');
  assert.equal(q({ question: 'x', options: ['one', 'two'], correct_index: 0 }).answer, 'one');
  assert.equal(q({ question: 'x', options: { a: 'one', b: 'two' }, answer: 'b' }).answer, 'two');
  assert.equal(q({ question: 'x', choices: [{ text: 'one' }, { text: 'Two' }], answer: 'two.' }).answer, 'Two');
  assert.deepEqual(q({ question: 'x', answer: true }).options, ['True', 'False']);
  assert.equal(q({ type: 'fill_in_the_blank', question: 'Water moves by', answer: ['osmosis', 'diffusion'] }).answer, 'osmosis|diffusion');
  assert.equal(parseStudyText('{"cards":[{"term":"a","definition":"b",},],}').cards.length, 1, 'trailing commas');
  assert.match(parseStudyText('{"title":"T","guide":"line one\nline two is here"}').guide, /one\nline two/, 'raw line breaks');
  assert.equal(parseStudyText('[{"question":"a","answer":"b"},{"question":"c","answer":"d"}]').cards.length, 2);
  assert.match(parseStudyText('{"study_guide":{"sections":[{"heading":"H","points":["p1","p2"]}]}}').guide, /## H\n\n- p1\n- p2/);
});

test('import: Markdown becomes a guide; cut-off JSON is explained', () => {
  const p = parseStudyText('# Cell review\n\n- one\n- two');
  assert.deepEqual([p.title, p.guide, p.cards.length], ['Cell review', '# Cell review\n\n- one\n- two', 0]);
  assert.throws(() => parseStudyText(JSON.stringify(STUDY).slice(0, 300)), /cut off/);
  assert.throws(() => parseStudyText('  '), /Paste the reply/);
});

test('imported material lands in the library, linked to its course', (t) => {
  const { api, store } = makeApp(t);
  const c = store.saveCourse({ name: 'Biology' });
  const item = store.saveItem({ title: 'Unit 2 exam', course_id: c.id });
  const text = JSON.stringify(STUDY);
  assert.deepEqual(api.previewImport(text), { title: 'Membranes', guide: true, cards: 1, questions: 3, skipped: 1 });
  const out = api.importStudy({ text, itemId: item.id });
  assert.equal(api.guide(out.guideId).course_id, c.id);
  assert.equal(api.quiz(out.quizId).questions.length, 3);
  assert.equal(api.deck(out.deckId).item_id, item.id);
});

test('request addresses: a base address or the full one both work', () => {
  const url = (endpoint, format, model = 'm-1') => requestUrl({ endpoint, format, model }).href;
  assert.equal(url('https://x.example/v1', 'messages'), 'https://x.example/v1/messages');
  assert.equal(url('https://x.example/v1/messages/', 'messages'), 'https://x.example/v1/messages');
  assert.equal(url('https://x.example/v1', 'chat-completions'), 'https://x.example/v1/chat/completions');
  assert.equal(url('https://x.example/v1beta', 'generate-content'), 'https://x.example/v1beta/models/m-1:generateContent');
  assert.equal(url('https://x.example/v1beta/models/{model}:generateContent', 'generate-content', 'z'), 'https://x.example/v1beta/models/z:generateContent');
  assert.equal(url('http://localhost:8080/v1', 'chat-completions'), 'http://localhost:8080/v1/chat/completions');
  assert.throws(() => url('http://x.example/v1', 'messages'), /https/);
  assert.throws(() => url('nope', 'messages'), /full endpoint address/);
});

test('each format sends the key where it belongs and reads its own reply', () => {
  const base = { endpoint: 'https://x.example/v1', model: 'm-1', key: KEY, keyHeader: '', extraHeaders: 'X-Version: 2023-06-01' };
  const a = buildRequest({ ...base, format: 'messages' }, 'hi');
  assert.equal(a.headers['x-api-key'], KEY);
  assert.equal(a.headers['X-Version'], '2023-06-01');
  assert.deepEqual(JSON.parse(a.body).messages, [{ role: 'user', content: 'hi' }]);
  assert.equal(buildRequest({ ...base, format: 'chat-completions' }, 'hi').headers.authorization, `Bearer ${KEY}`);
  const g = buildRequest({ ...base, format: 'generate-content' }, 'hi');
  assert.equal(new URL(g.url).searchParams.get('key'), KEY);
  assert.deepEqual(JSON.parse(g.body).contents[0].parts, [{ text: 'hi' }]);
  const h = buildRequest({ ...base, format: 'generate-content', keyHeader: 'x-key' }, 'hi');
  assert.ok(h.headers['x-key'] === KEY && !h.url.includes(KEY));

  assert.deepEqual(readReply('messages', { content: [{ type: 'thinking', thinking: 'hm' }, { type: 'text', text: 'A' }], stop_reason: 'end_turn' }), { text: 'A', cut: false });
  assert.deepEqual(readReply('chat-completions', { choices: [{ message: { content: 'B' }, finish_reason: 'length' }] }), { text: 'B', cut: true });
  assert.deepEqual(readReply('generate-content', { candidates: [{ content: { parts: [{ text: 'x', thought: true }, { text: 'C' }] }, finishReason: 'STOP' }] }), { text: 'C', cut: false });
  assert.throws(() => readReply('messages', { choices: [] }), /format matches/);
});

const reply = (text) => new Response(JSON.stringify({ choices: [{ message: { content: text }, finish_reason: 'stop' }] }));
function connected(t, handler) {
  const seen = [];
  const app = makeApp(t, { fetcher: async (url, options) => { seen.push({ url, options }); return handler(url, options); } });
  app.api.saveConnector({ endpoint: 'https://x.example/v1', format: 'chat-completions', model: 'm-1', key: KEY });
  const item = app.store.saveItem({ title: 'Unit 2 exam', type: 'exam', prompt: 'Covers membranes.' });
  return { ...app, seen, item };
}

test('connector: generate study material and hints through a mocked service', async (t) => {
  let text = `\`\`\`json\n${JSON.stringify(STUDY)}\n\`\`\``;
  const { api, seen, item, store } = connected(t, () => reply(text));
  const out = await api.askConnector({ requestId: '1', promptKind: 'all', itemId: item.id });
  assert.deepEqual([out.cards, out.questions, out.cut], [1, 3, false]);
  assert.ok(JSON.parse(seen[0].options.body).messages[0].content.includes('Covers membranes.'));
  assert.equal(seen[0].options.redirect, 'manual');
  text = '## Step 1\n\nLook at chapter 2.';
  const hints = await api.askConnector({ requestId: '2', promptKind: 'hints', itemId: item.id });
  assert.equal(store.guide(hints.guideId).title, 'Hints: Unit 2 exam');
  assert.equal(await api.testConnector(), text);
});

test('connector: the key is encrypted, masked, kept when not retyped, and forgotten on request', (t) => {
  const { api, store } = connected(t, () => reply('ok'));
  assert.equal(api.connector().keyHint, '••••WXYZ');
  assert.ok(!JSON.stringify([api.connector(), api.overview(), store.all('SELECT * FROM settings')]).includes(KEY));
  api.saveConnector({ ...api.connector(), model: 'm-2' });
  assert.deepEqual([api.connector().hasKey, api.connector().model], [true, 'm-2']);
  api.saveConnector({ ...api.connector(), key: '' });
  assert.equal(api.connector().hasKey, false);
  assert.throws(() => api.saveConnector({ ...api.connector(), key: 'two words' }), /spaces/);
  assert.throws(() => api.saveConnector({ ...api.connector(), extraHeaders: 'no colon here' }), /Name: value/);
  assert.equal(maskKey('short'), '••••');
});

test('connector: failures are explained and never repeat the key', async (t) => {
  let answer;
  const { api, item } = connected(t, () => answer());
  const fails = async (pattern) => assert.rejects(api.askConnector({ requestId: 'x', promptKind: 'all', itemId: item.id }), (e) => {
    assert.match(e.message, pattern);
    assert.ok(!e.message.includes(KEY) && !e.message.includes(encodeURIComponent(KEY)), e.message);
    return true;
  });
  answer = () => new Response(JSON.stringify({ error: { message: `Incorrect key provided: ${KEY}` } }), { status: 401 });
  await fails(/key was not accepted.*••••/);
  answer = () => new Response('oops', { status: 503 });
  await fails(/having trouble/);
  answer = () => new Response(null, { status: 302, headers: { location: 'https://evil.example/' } });
  await fails(/somewhere else/);
  answer = () => { throw new TypeError(`fetch failed for https://x.example/?key=${KEY}`); };
  await fails(/Could not reach/);
  answer = () => new Response('<html>');
  await fails(/did not answer with JSON/);
  answer = () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(STUDY).slice(0, 400) }, finish_reason: 'length' }] }));
  await fails(/too long and got cut off/);
  assert.equal(scrub(`a Bearer abcdefghijkl b ?key=zzz&x`, []), 'a Bearer •••• b ?key=••••&x');
});

test('connector: a request can be stopped', async (t) => {
  const { api, item } = connected(t, (_url, { signal }) => new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); }));
  const waiting = api.askConnector({ requestId: 'stop', promptKind: 'all', itemId: item.id });
  api.cancelRequest('stop');
  await assert.rejects(waiting, /Canceled/);
  assert.equal(api.overview().guides.length, 0);
});

test('without a connector nothing is ever sent', async (t) => {
  let calls = 0;
  const { api } = makeApp(t, { fetcher: async () => { calls++; } });
  await assert.rejects(api.askConnector({ requestId: '1', promptKind: 'all' }), /Set up a connector/);
  assert.equal(calls, 0);
});

test('a data folder copied from another PC still works; its secrets are just asked for again', async (t) => {
  const calendar = makeIcs([{ uid: 1, title: 'Lab is due', at: Date.UTC(2027, 1, 1), course: 'BIO101' }]);
  const { api, store, secrets } = makeApp(t, { fetcher: async () => new Response(calendar) });
  const url = 'https://moodle.a.edu/calendar/export_execute.php?userid=1&authtoken=abc';
  await api.addFeedUrl({ url });
  api.saveConnector({ endpoint: 'https://x.example/v1', format: 'chat-completions', model: 'm-1', key: KEY });
  const { decrypt } = secrets;
  secrets.decrypt = () => { throw new Error('Error while decrypting the ciphertext'); };
  assert.deepEqual([api.connector().hasKey, api.connector().model], [false, 'm-1']);
  const [feed] = api.overview().feeds;
  await assert.rejects(api.syncFeed(feed.id), /another PC.*paste the address again/);
  secrets.decrypt = decrypt;
  api.saveConnector({ ...api.connector(), key: KEY });
  assert.equal(api.connector().hasKey, true);
  api.deleteFeed(feed.id);
  await api.addFeedUrl({ url });
  assert.equal(store.items().length, 1, 'reconnecting does not double anything');
});
