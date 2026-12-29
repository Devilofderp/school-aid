import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanFeedUrl, downloadFeed, feedHint, syncEvents } from './feed.js';
import { askService, buildRequest, checkEndpoint, FORMATS, maskKey, parseHeaders, scrub } from './connector.js';
import { analyze, makeFlashcards, makeGuide, makePacket, makeQuiz } from './study/generate.js';
import { buildPrompt, PROMPT_KINDS } from './study/prompt.js';
import { parseStudyText } from './study/importer.js';
import { DEFAULT_THEME, THEMES } from '../shared/themes.js';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const LEGAL_DOCS = {
  privacy: { title: 'Privacy Notice', file: 'PRIVACY.md' },
  terms: { title: 'Terms of Use & Disclaimers', file: 'TERMS.md' },
  notices: { title: 'Third-Party Notices', file: 'THIRD_PARTY_NOTICES.md' },
  license: { title: 'MIT License', file: 'LICENSE' },
};
const CONNECTOR_DEFAULTS = { endpoint: '', format: 'chat-completions', model: '', keyHeader: '', extraHeaders: '', key: '' };
export { DEFAULT_THEME, THEMES };
const LEGACY_THEMES = { nocturne: 'midnight', devilhex: 'crimson' };
const RESYNC_AFTER = 2 * 60 * 60_000;

export function resolveTheme(value) {
  const key = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (THEMES.includes(key)) return key;
  if (Object.hasOwn(LEGACY_THEMES, key)) return LEGACY_THEMES[key];
  return DEFAULT_THEME;
}

// Everything the window can ask for. `secrets` encrypts what must not be readable on disk.
export function createApi({ store, library, secrets, fetcher, updates = null, notify = () => {}, docsDir = APP_ROOT }) {
  const running = new Map();
  const syncing = new Map();
  const fallbackUpdate = () => ({
    status: 'unpackaged', currentVersion: '0.0.0', availableVersion: null, progress: null, error: null, packaged: false,
  });

  // Windows ties saved secrets to one account, so in a data folder copied from another PC they
  // can't be opened. They count as not entered, and typing them again fixes it.
  const reveal = (secret) => {
    if (!secret) return '';
    try { return secrets.decrypt(secret); } catch { return ''; }
  };
  const connector = () => {
    const saved = store.setting('connector', {});
    return {
      ...CONNECTOR_DEFAULTS, ...saved,
      key: reveal(saved.key),
      extraHeaders: reveal(saved.extraHeaders),
    };
  };
  const connectorView = () => {
    const c = connector();
    return {
      endpoint: c.endpoint, format: c.format, model: c.model, keyHeader: c.keyHeader, extraHeaders: c.extraHeaders,
      hasKey: Boolean(c.key), keyHint: maskKey(c.key), ready: Boolean(c.endpoint && c.model), formats: FORMATS,
    };
  };

  // Gathers what the user ticked: page ranges of readings, instructions, highlights, notes.
  function material({ courseId = null, itemId = null, files = [], useItem = false, useHighlights = true }) {
    const item = itemId ? store.item(itemId) : null;
    const course = store.course(courseId ?? item?.course_id ?? 0);
    const sections = [];
    const highlights = [];
    const sources = [];
    for (const pick of files) {
      const file = store.file(pick.id);
      if (!file) continue;
      if (file.text_status !== 'ready') throw new Error(`${file.title} has no text to work with${file.text_status === 'pending' ? ' yet. It is still being read.' : '.'}`);
      const from = Math.max(0, pick.from ?? 0);
      const to = Math.min(pick.to ?? Infinity, file.sections - 1);
      if (from > to) throw new Error(`Check the range picked for ${file.title}.`);
      const all = store.sectionsOf(file.id).filter((s) => s.idx >= from && s.idx <= to);
      sections.push(...all.map((s) => ({ source: file.title, label: s.label, text: s.text })));
      const whole = from === 0 && to === file.sections - 1;
      sources.push(whole ? file.title : `${file.title} (${all[0]?.label}${from === to ? '' : ` to ${all.at(-1)?.label}`})`);
      if (useHighlights) {
        highlights.push(...store.highlights({ fileId: file.id }).filter((h) => h.section >= from && h.section <= to));
        if (file.notes.trim()) sections.push({ source: `My notes on ${file.title}`, label: 'Notes', text: file.notes });
      }
    }
    if (useItem && item) {
      const text = [item.prompt, item.notes].filter((t) => t.trim()).join('\n\n');
      if (text) {
        sections.push({ source: item.title, label: 'Instructions and notes', text });
        sources.push(item.title);
      }
    }
    return { item, course, sections, highlights, sources };
  }

  const nameFor = (m, title) => title?.trim() || m.item?.title || (m.sources.length === 1 ? m.sources[0] : m.course?.name) || 'Study material';
  const links = (m) => ({ course_id: m.course?.id ?? null, item_id: m.item?.id ?? null });

  function saveStudy(parsed, m, title) {
    const name = title?.trim() || parsed.title || nameFor(m);
    const saved = store.tx(() => {
      const out = { guideId: null, deckId: null, quizId: null };
      if (parsed.guide) out.guideId = store.saveGuide({ title: name, body: parsed.guide, ...links(m) }).id;
      if (parsed.cards.length) out.deckId = store.saveDeck({ title: name, cards: parsed.cards, ...links(m) }).id;
      if (parsed.questions.length) out.quizId = store.saveQuiz({ title: name, questions: parsed.questions, ...links(m) }).id;
      return out;
    });
    return { ...saved, title: name, cards: parsed.cards.length, questions: parsed.questions.length, skipped: parsed.skipped };
  }

  function runSync(feedId) {
    if (!syncing.has(feedId)) syncing.set(feedId, syncNow(feedId).finally(() => syncing.delete(feedId)));
    return syncing.get(feedId);
  }
  async function syncNow(feedId) {
    const feed = store.feedRow(feedId);
    if (!feed) throw new Error('That calendar was removed.');
    if (feed.kind !== 'url') throw new Error('This calendar came from a file. Import the newer file to update it.');
    let url = '';
    try {
      url = reveal(feed.url_secret);
      if (!url) throw new Error('This calendar’s address was saved on another PC and can’t be opened here. Remove it, then paste the address again.');
      const result = syncEvents(store, feedId, await downloadFeed(url, fetcher));
      notify('data');
      return result;
    } catch (err) {
      const message = scrub(err.message, [url, url && new URL(url).searchParams.get('authtoken')]);
      if (store.feedRow(feedId)) store.patch('feeds', feedId, { last_error: message });
      notify('data');
      throw new Error(message);
    }
  }

  const sameFeed = (href) => store.all("SELECT id, url_secret FROM feeds WHERE kind = 'url'").find((f) => reveal(f.url_secret) === href);

  const api = {
    // Everything the lists and dashboard need, in one go.
    overview: () => ({
      courses: store.courses(), items: store.items(), feeds: store.feeds(), decks: store.decks(),
      quizzes: store.quizzes(), guides: store.guides(), readings: store.readings(),
    }),

    settings() {
      const raw = store.setting('theme', DEFAULT_THEME);
      const theme = resolveTheme(raw);
      if (raw !== theme) store.setSetting('theme', theme);
      return { theme };
    },
    setTheme(theme) {
      if (!THEMES.includes(theme)) throw new Error('Unknown theme.');
      store.setSetting('theme', theme);
      notify('theme', theme);
    },
    updateState: () => (updates ? updates.snapshot() : fallbackUpdate()),
    checkForUpdates: () => (updates ? updates.check({ manual: true }) : Promise.resolve(fallbackUpdate())),
    installUpdate: () => (updates ? updates.install() : false),
    legalDoc(id) {
      const entry = Object.hasOwn(LEGAL_DOCS, id) ? LEGAL_DOCS[id] : null;
      if (!entry) throw new Error('Unknown legal document.');
      try {
        const body = fs.readFileSync(path.join(docsDir, entry.file), 'utf8');
        return { id, title: entry.title, file: entry.file, body };
      } catch {
        throw new Error(`Could not read ${entry.title}.`);
      }
    },

    saveCourse: (data) => store.saveCourse(data),
    deleteCourse(id) { store.deleteCourse(id); library.sweep(); },

    item: (id) => store.item(id),
    saveItem: (data) => store.saveItem(data),
    deleteItem(id) { store.deleteItem(id); library.sweep(); },
    toggleSubtask: (id, done) => store.toggleSubtask(id, done),

    async addFiles(paths, target) {
      const added = [];
      const failed = [];
      for (const p of paths) {
        try { added.push(await library.add(p, target)); } catch (err) { failed.push(err.message); }
      }
      return { added, failed };
    },
    pasteImage: (bytes, itemId) => library.addImage(Buffer.from(bytes), { itemId }),
    file: (id) => store.file(id),
    saveFile: (data) => store.saveFile(data),
    deleteFile(id) { store.deleteFile(id); library.sweep(); },
    retryFile(id) {
      store.patch('files', id, { text_status: 'pending', text_error: '' });
      library.index(id);
    },
    searchReadings: (query, courseId) => store.searchReadings(query, courseId),

    openReading(id) {
      const file = store.file(id);
      if (!file) throw new Error('That reading no longer exists.');
      return { file, sections: store.sectionList(id), bookmarks: store.bookmarks(id), highlights: store.highlights({ fileId: id }) };
    },
    chapter(id, index) {
      const file = store.file(id);
      if (!file) throw new Error('That reading no longer exists.');
      if (file.format === 'epub') return { kind: 'epub', ...library.chapter(id, index) };
      return { kind: file.format, text: store.sectionsOf(id)[index]?.text ?? '' };
    },
    // Finds the chapter a link inside an ebook points to.
    chapterIndex: (id, target) => library.book(id).spine.indexOf(target),
    setPlace: (id, section, scroll) => store.setPlace(id, section, scroll),
    toggleBookmark: (id, section, label) => store.toggleBookmark(id, section, label),
    highlights: (query) => store.highlights(query),
    saveHighlight: (data) => store.saveHighlight(data),
    deleteHighlight: (id) => store.deleteHighlight(id),

    guide: (id) => store.guide(id),
    saveGuide: (data) => store.saveGuide(data),
    deleteGuide: (id) => store.deleteGuide(id),
    deck: (id) => store.deck(id),
    saveDeck: (data) => store.saveDeck(data),
    deleteDeck: (id) => store.deleteDeck(id),
    saveCard: (data) => store.saveCard(data),
    deleteCard: (id) => store.deleteCard(id),
    reviewCard: (id, rating) => store.reviewCard(id, rating),
    quiz: (id) => store.quiz(id),
    saveQuiz: (data) => store.saveQuiz(data),
    deleteQuiz: (id) => store.deleteQuiz(id),
    finishAttempt: (id, answers) => store.finishAttempt(id, answers),

    // Files that can be studied from: a course's readings plus anything attached to the item.
    studySources({ courseId = null, itemId = null }) {
      const item = itemId ? store.item(itemId) : null;
      const course = courseId ?? item?.course_id ?? null;
      const readings = course || !itemId ? store.readings(course) : [];
      const attached = (item?.files ?? []).filter((f) => f.text_status !== 'none');
      return { item, files: [...attached, ...readings] };
    },
    promptKinds: () => PROMPT_KINDS,
    generate(options) {
      const m = material(options);
      const analysis = analyze(m);
      const title = nameFor(m, options.title);
      if (options.kind === 'guide' || options.kind === 'packet') {
        const make = options.kind === 'guide' ? makeGuide : makePacket;
        return { kind: options.kind, id: store.saveGuide({ kind: options.kind, title, body: make(analysis, { ...m, title }), ...links(m) }).id };
      }
      if (options.kind === 'cards') {
        const cards = makeFlashcards(analysis, options.count ?? 20);
        if (!cards.length) throw new Error('This text has no clear terms or statements to make cards from. Try a reading with full paragraphs.');
        return { kind: 'cards', id: store.saveDeck({ title, cards, ...links(m) }).id, count: cards.length };
      }
      const questions = makeQuiz(analysis, options.count ?? 10);
      return { kind: 'quiz', id: store.saveQuiz({ title, questions, ...links(m) }).id, count: questions.length };
    },
    prompt(options) {
      const m = material({ ...options, useItem: false });
      return buildPrompt({ kind: options.promptKind, extra: options.extra ?? '', ...m });
    },
    previewImport(text) {
      const p = parseStudyText(text);
      return { title: p.title, guide: Boolean(p.guide), cards: p.cards.length, questions: p.questions.length, skipped: p.skipped };
    },
    importStudy: ({ text, courseId = null, itemId = null, title = '' }) => saveStudy(parseStudyText(text), material({ courseId, itemId }), title),
    async askConnector(options) {
      const config = connector();
      if (!config.endpoint || !config.model) throw new Error('Set up a connector in Settings first.');
      const m = material({ ...options, useItem: false });
      const { prompt } = buildPrompt({ kind: options.promptKind, extra: options.extra ?? '', ...m });
      const control = new AbortController();
      running.set(options.requestId, control);
      try {
        const { text, cut } = await askService(config, prompt, { fetcher, signal: control.signal });
        if (options.promptKind === 'hints') {
          const guide = store.saveGuide({ title: `Hints: ${nameFor(m, options.title)}`, body: text, ...links(m) });
          return { guideId: guide.id, deckId: null, quizId: null, title: guide.title, cards: 0, questions: 0, skipped: 0, cut };
        }
        let parsed;
        try {
          parsed = parseStudyText(text);
        } catch (err) {
          throw cut ? new Error('The reply was too long and got cut off. Pick fewer pages or a single kind of material.') : err;
        }
        return { ...saveStudy(parsed, m, options.title), cut };
      } finally {
        running.delete(options.requestId);
      }
    },
    cancelRequest(requestId) { running.get(requestId)?.abort(); },

    connector: connectorView,
    // `key` is only sent when it was typed; leaving it out keeps the saved one.
    saveConnector({ endpoint, format, model, keyHeader = '', extraHeaders = '', key }) {
      const next = {
        endpoint: String(endpoint ?? '').trim(), format, model: String(model ?? '').trim(),
        keyHeader: String(keyHeader).trim(), extraHeaders: String(extraHeaders).trim(),
        key: key === undefined ? connector().key : String(key).trim(),
      };
      if (!FORMATS[next.format]) throw new Error('Pick a request format.');
      if (next.endpoint) checkEndpoint(next.endpoint);
      if (/[^!-~]/.test(next.key)) throw new Error('That key has spaces or unusual characters in it. Copy it again.');
      if (next.keyHeader && !/^[\w-]+$/.test(next.keyHeader)) throw new Error('A key header name can only have letters, numbers and dashes.');
      parseHeaders(next.extraHeaders);
      if (next.endpoint && next.model) buildRequest(next, 'check');
      store.setSetting('connector', {
        ...next,
        key: next.key ? secrets.encrypt(next.key) : '',
        extraHeaders: next.extraHeaders ? secrets.encrypt(next.extraHeaders) : '',
      });
      return connectorView();
    },
    async testConnector() {
      const { text } = await askService({ ...connector(), timeout: 60_000 }, 'Reply with the single word: ready', { fetcher });
      return text.trim().slice(0, 200);
    },

    feeds: () => store.feeds(),
    async addFeedUrl({ url, autoSync = true, createCourses = true }) {
      const href = cleanFeedUrl(url);
      const known = sameFeed(href);
      if (known) return { feedId: known.id, result: await runSync(known.id) };
      const bytes = await downloadFeed(href, fetcher);
      const out = store.tx(() => {
        const feedId = store.insert('feeds', {
          name: 'Moodle calendar', kind: 'url', url_secret: secrets.encrypt(href), url_hint: feedHint(href),
          auto_sync: autoSync ? 1 : 0, create_courses: createCourses ? 1 : 0, created_at: store.now(),
        });
        return { feedId, result: syncEvents(store, feedId, bytes) };
      });
      notify('data');
      return out;
    },
    // Importing a newer file updates the same calendar instead of adding everything twice.
    addFeedFile({ bytes, fileName, createCourses = true }) {
      const out = store.tx(() => {
        const old = store.get("SELECT id FROM feeds WHERE kind = 'file' ORDER BY id LIMIT 1");
        const feedId = old?.id ?? store.insert('feeds', { name: 'Imported calendar file', kind: 'file', created_at: store.now() });
        store.patch('feeds', feedId, { url_hint: fileName, create_courses: createCourses ? 1 : 0 });
        return { feedId, result: syncEvents(store, feedId, bytes) };
      });
      notify('data');
      return out;
    },
    syncFeed: runSync,
    setFeedAutoSync(feedId, on) { store.patch('feeds', feedId, { auto_sync: on ? 1 : 0 }); },
    deleteFeed(feedId, options) { store.deleteFeed(feedId, options); library.sweep(); },
    async syncDue(force = false) {
      for (const f of store.feeds()) {
        if (f.kind !== 'url' || !f.auto_sync) continue;
        if (!force && store.now() - (f.last_sync_at ?? 0) < RESYNC_AFTER) continue;
        await runSync(f.id).catch(() => { /* saved on the feed and shown in the Moodle window */ });
      }
    },
  };
  return api;
}
