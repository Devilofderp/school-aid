import { transaction } from './db.js';
import { review } from '../shared/sm2.js';
import { gradeQuiz } from '../shared/quiz.js';

export const ITEM_TYPES = ['assignment', 'exam', 'quiz', 'reading', 'project'];
const PALETTE = ['#8b7cf6', '#4fb3a5', '#e0a458', '#e8788a', '#5b9bf0', '#8fbf5f', '#c57be0', '#d98452'];

const text = (v, max = 200_000) => (v == null ? '' : String(v).slice(0, max));
const line = (v, max = 300) => text(v, max).replace(/\s+/g, ' ').trim();
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const time = (v) => (num(v) == null ? null : Math.round(num(v)));
const id = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const flag = (v) => (v ? 1 : 0);
const oneOf = (list, fallback) => (v) => (list.includes(v) ? v : fallback);

const COURSE_FIELDS = {
  name: line, code: line, term: line, instructor: line, syllabus: text, moodle_alias: line,
  color: (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v : PALETTE[0]),
};
const ITEM_FIELDS = {
  course_id: id, type: oneOf(ITEM_TYPES, 'assignment'), title: line, due_at: time, all_day: flag,
  priority: oneOf(['low', 'normal', 'high'], 'normal'), status: oneOf(['todo', 'doing', 'done'], 'todo'),
  grade: num, grade_max: num, weight: num, prompt: text, notes: text,
};

function clean(fields, data) {
  const out = {};
  for (const [key, fix] of Object.entries(fields)) if (key in data) out[key] = fix(data[key]);
  return out;
}

export class Store {
  constructor(db, { now = Date.now } = {}) {
    this.db = db;
    this.now = now;
    this.statements = new Map();
  }

  sql(query) {
    let s = this.statements.get(query);
    if (!s) this.statements.set(query, (s = this.db.prepare(query)));
    return s;
  }
  all(query, ...args) { return this.sql(query).all(...args).map((r) => ({ ...r })); }
  get(query, ...args) { const r = this.sql(query).get(...args); return r ? { ...r } : null; }
  run(query, ...args) { return this.sql(query).run(...args); }
  tx(fn) { return transaction(this.db, fn); }

  insert(table, row) {
    const keys = Object.keys(row);
    const q = `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`;
    return Number(this.run(q, ...Object.values(row)).lastInsertRowid);
  }
  patch(table, rowId, row) {
    const keys = Object.keys(row);
    if (keys.length) this.run(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...Object.values(row), rowId);
  }

  // Settings
  setting(key, fallback = null) {
    const r = this.get('SELECT value FROM settings WHERE key = ?', key);
    return r ? JSON.parse(r.value) : fallback;
  }
  setSetting(key, value) {
    this.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
  }

  // Courses
  courses() {
    return this.all(`
      SELECT c.*,
        (SELECT COUNT(*) FROM items i WHERE i.course_id = c.id) AS item_count,
        (SELECT COUNT(*) FROM items i WHERE i.course_id = c.id AND i.status = 'done') AS done_count,
        (SELECT COUNT(*) FROM files f WHERE f.course_id = c.id AND f.kind = 'reading') AS reading_count
      FROM courses c ORDER BY c.name COLLATE NOCASE`);
  }
  course(courseId) { return this.get('SELECT * FROM courses WHERE id = ?', courseId); }
  nextColor() {
    const used = new Set(this.all('SELECT color FROM courses').map((c) => c.color));
    return PALETTE.find((c) => !used.has(c)) ?? PALETTE[used.size % PALETTE.length];
  }
  saveCourse(data) {
    const row = clean(COURSE_FIELDS, data);
    if ('name' in row && !row.name) throw new Error('Give the course a name.');
    const now = this.now();
    if (id(data.id)) {
      this.patch('courses', data.id, { ...row, updated_at: now });
      return this.course(data.id);
    }
    if (!row.name) throw new Error('Give the course a name.');
    row.color ??= this.nextColor();
    return this.course(this.insert('courses', { ...row, created_at: now, updated_at: now }));
  }
  deleteCourse(courseId) {
    const files = this.all(`SELECT stored_name FROM files WHERE course_id = ?1 OR item_id IN (SELECT id FROM items WHERE course_id = ?1)`, courseId);
    this.tx(() => {
      this.dismissSynced('course_id = ?', courseId);
      this.run('DELETE FROM courses WHERE id = ?', courseId);
    });
    return files.map((f) => f.stored_name);
  }

  // Assignments, exams, quizzes, readings, projects
  items() {
    return this.all(`
      SELECT i.*, c.name AS course_name, c.code AS course_code, c.color AS course_color,
        (SELECT COUNT(*) FROM subtasks s WHERE s.item_id = i.id) AS subtask_count,
        (SELECT COUNT(*) FROM subtasks s WHERE s.item_id = i.id AND s.done = 1) AS subtask_done,
        (SELECT COUNT(*) FROM files f WHERE f.item_id = i.id) AS file_count
      FROM items i LEFT JOIN courses c ON c.id = i.course_id
      ORDER BY i.due_at IS NULL, i.due_at, i.id`);
  }
  item(itemId) {
    const item = this.get(`
      SELECT i.*, c.name AS course_name, c.code AS course_code, c.color AS course_color
      FROM items i LEFT JOIN courses c ON c.id = i.course_id WHERE i.id = ?`, itemId);
    if (!item) return null;
    item.subtasks = this.all('SELECT * FROM subtasks WHERE item_id = ? ORDER BY position, id', itemId);
    item.files = this.all('SELECT * FROM files WHERE item_id = ? ORDER BY id', itemId);
    return item;
  }
  saveItem(data) {
    const row = clean(ITEM_FIELDS, data);
    if ('title' in row && !row.title) throw new Error('Give it a title.');
    const now = this.now();
    return this.tx(() => {
      let itemId = id(data.id);
      if (itemId) {
        const before = this.get('SELECT status FROM items WHERE id = ?', itemId);
        if (!before) throw new Error('That item no longer exists.');
        if ('status' in row && row.status !== before.status) row.completed_at = row.status === 'done' ? now : null;
        this.patch('items', itemId, { ...row, updated_at: now });
      } else {
        if (!row.title) throw new Error('Give it a title.');
        if (row.status === 'done') row.completed_at = now;
        itemId = this.insert('items', { ...row, created_at: now, updated_at: now });
      }
      if (Array.isArray(data.subtasks)) this.replaceSubtasks(itemId, data.subtasks);
      return this.item(itemId);
    });
  }
  replaceSubtasks(itemId, list) {
    const existing = new Set(this.all('SELECT id FROM subtasks WHERE item_id = ?', itemId).map((s) => s.id));
    list.forEach((s, position) => {
      const title = line(s.title);
      if (!title) return;
      const row = { title, done: flag(s.done), position };
      if (existing.delete(s.id)) this.patch('subtasks', s.id, row);
      else this.insert('subtasks', { item_id: itemId, ...row });
    });
    for (const old of existing) this.run('DELETE FROM subtasks WHERE id = ?', old);
  }
  toggleSubtask(subtaskId, done) { this.run('UPDATE subtasks SET done = ? WHERE id = ?', flag(done), subtaskId); }
  // A synced item that was deleted on purpose stays deleted on the next sync.
  dismissSynced(where, value) {
    this.run(`INSERT OR IGNORE INTO feed_dismissed (feed_id, uid)
      SELECT feed_id, feed_uid FROM items WHERE ${where} AND feed_id IS NOT NULL AND feed_uid IS NOT NULL`, value);
  }
  deleteItem(itemId) {
    const files = this.all('SELECT stored_name FROM files WHERE item_id = ?', itemId);
    this.tx(() => {
      this.dismissSynced('id = ?', itemId);
      this.run('DELETE FROM items WHERE id = ?', itemId);
    });
    return files.map((f) => f.stored_name);
  }

  // Readings and attachments
  addFile(row) { return this.file(this.insert('files', { ...row, created_at: this.now() })); }
  file(fileId) {
    return this.get(`SELECT f.*, c.name AS course_name, c.code AS course_code, c.color AS course_color
      FROM files f LEFT JOIN courses c ON c.id = f.course_id WHERE f.id = ?`, fileId);
  }
  readings(courseId = null) {
    return this.all(`
      SELECT f.*, c.name AS course_name, c.code AS course_code, c.color AS course_color,
        (SELECT COUNT(*) FROM highlights h WHERE h.file_id = f.id) AS highlight_count,
        (SELECT COUNT(*) FROM bookmarks b WHERE b.file_id = f.id) AS bookmark_count
      FROM files f LEFT JOIN courses c ON c.id = f.course_id
      WHERE f.kind = 'reading' AND (?1 IS NULL OR f.course_id = ?1)
      ORDER BY COALESCE(f.opened_at, f.created_at) DESC`, id(courseId));
  }
  saveFile(data) {
    this.patch('files', data.id, clean({ title: line, author: line, notes: text }, data));
    return this.file(data.id);
  }
  setPlace(fileId, section, scroll) {
    this.run('UPDATE files SET last_section = ?, last_scroll = ?, opened_at = ? WHERE id = ?', Math.max(0, time(section) ?? 0), num(scroll) ?? 0, this.now(), fileId);
  }
  setFileText(fileId, { sections, title, author, count }) {
    const words = sections.reduce((n, s) => n + (s.text.match(/\S+/g)?.length ?? 0), 0);
    this.tx(() => {
      this.run('DELETE FROM file_sections WHERE file_id = ?', fileId);
      sections.forEach((s, idx) => this.insert('file_sections', { file_id: fileId, idx, label: line(s.label) || `Section ${idx + 1}`, text: s.text }));
      const row = { sections: count ?? sections.length, words, text_status: words ? 'ready' : 'empty', text_error: '' };
      if (title) row.title = line(title);
      if (author) row.author = line(author);
      this.patch('files', fileId, row);
    });
  }
  setFileFailed(fileId, message) { this.patch('files', fileId, { text_status: 'failed', text_error: line(message) }); }
  sectionsOf(fileId) { return this.all('SELECT idx, label, text FROM file_sections WHERE file_id = ? ORDER BY idx', fileId); }
  sectionList(fileId) {
    return this.all('SELECT idx, label, LENGTH(text) AS size FROM file_sections WHERE file_id = ? ORDER BY idx', fileId);
  }
  deleteFile(fileId) {
    const f = this.file(fileId);
    this.run('DELETE FROM files WHERE id = ?', fileId);
    return f?.stored_name;
  }
  searchReadings(query, courseId = null, limit = 60) {
    const q = line(query);
    if (q.length < 2) return [];
    const like = `%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
    return this.all(`
      SELECT s.file_id, s.idx, s.label, s.text, f.title, f.format, c.code AS course_code, c.name AS course_name, c.color AS course_color
      FROM file_sections s JOIN files f ON f.id = s.file_id LEFT JOIN courses c ON c.id = f.course_id
      WHERE s.text LIKE ?1 ESCAPE '\\' AND f.kind = 'reading' AND (?2 IS NULL OR f.course_id = ?2)
      ORDER BY f.title, s.idx LIMIT ?3`, like, id(courseId), limit)
      .map(({ text: body, ...hit }) => ({ ...hit, snippet: snippet(body, q) }));
  }

  bookmarks(fileId) { return this.all('SELECT * FROM bookmarks WHERE file_id = ? ORDER BY section', fileId); }
  toggleBookmark(fileId, section, label) {
    const old = this.get('SELECT id FROM bookmarks WHERE file_id = ? AND section = ?', fileId, section);
    if (old) this.run('DELETE FROM bookmarks WHERE id = ?', old.id);
    else this.insert('bookmarks', { file_id: fileId, section, label: line(label) || `Page ${section + 1}`, created_at: this.now() });
    return this.bookmarks(fileId);
  }
  highlights({ fileId = null, courseId = null } = {}) {
    return this.all(`
      SELECT h.*, f.title AS file_title, f.course_id, s.label AS section_label
      FROM highlights h JOIN files f ON f.id = h.file_id
      LEFT JOIN file_sections s ON s.file_id = h.file_id AND s.idx = h.section
      WHERE (?1 IS NULL OR h.file_id = ?1) AND (?2 IS NULL OR f.course_id = ?2)
      ORDER BY f.title, h.section, h.start_offset`, id(fileId), id(courseId));
  }
  saveHighlight(data) {
    const row = clean({ note: text, color: oneOf(['yellow', 'green', 'blue', 'pink'], 'yellow') }, data);
    if (id(data.id)) { this.patch('highlights', data.id, row); return data.id; }
    const quote = text(data.text, 8000).trim();
    if (!quote) throw new Error('Select some text first.');
    return this.insert('highlights', { ...row, file_id: data.file_id, section: time(data.section) ?? 0, start_offset: time(data.start_offset) ?? 0, text: quote, created_at: this.now() });
  }
  deleteHighlight(highlightId) { this.run('DELETE FROM highlights WHERE id = ?', highlightId); }

  // Study guides and packets
  guides() {
    return this.all(`SELECT g.*, c.name AS course_name, c.code AS course_code, c.color AS course_color
      FROM guides g LEFT JOIN courses c ON c.id = g.course_id ORDER BY g.updated_at DESC`);
  }
  guide(guideId) { return this.get('SELECT * FROM guides WHERE id = ?', guideId); }
  saveGuide(data) {
    const now = this.now();
    const row = clean({ title: line, body: text, course_id: id, item_id: id, kind: oneOf(['guide', 'packet'], 'guide') }, data);
    if ('title' in row && !row.title) row.title = 'Untitled guide';
    if (id(data.id)) { this.patch('guides', data.id, { ...row, updated_at: now }); return this.guide(data.id); }
    return this.guide(this.insert('guides', { ...row, created_at: now, updated_at: now }));
  }
  deleteGuide(guideId) { this.run('DELETE FROM guides WHERE id = ?', guideId); }

  // Flashcards
  decks() {
    return this.all(`
      SELECT d.*, c.name AS course_name, c.code AS course_code, c.color AS course_color,
        (SELECT COUNT(*) FROM cards k WHERE k.deck_id = d.id) AS card_count,
        (SELECT COUNT(*) FROM cards k WHERE k.deck_id = d.id AND k.due_at <= ?1) AS due_count,
        (SELECT COUNT(*) FROM cards k WHERE k.deck_id = d.id AND k.reviewed_at IS NULL) AS new_count,
        (SELECT MIN(k.due_at) FROM cards k WHERE k.deck_id = d.id AND k.due_at > ?1) AS next_due
      FROM decks d LEFT JOIN courses c ON c.id = d.course_id ORDER BY d.created_at DESC, d.id DESC`, this.now());
  }
  deck(deckId) {
    const deck = this.get('SELECT * FROM decks WHERE id = ?', deckId);
    if (deck) deck.cards = this.all('SELECT * FROM cards WHERE deck_id = ? ORDER BY id', deckId);
    return deck;
  }
  saveDeck(data) {
    return this.tx(() => {
      const row = clean({ title: line, course_id: id, item_id: id }, data);
      if ('title' in row && !row.title) row.title = 'Untitled deck';
      let deckId = id(data.id);
      if (deckId) this.patch('decks', deckId, row);
      else deckId = this.insert('decks', { ...row, created_at: this.now() });
      for (const card of data.cards ?? []) this.saveCard({ ...card, id: null, deck_id: deckId });
      return this.deck(deckId);
    });
  }
  deleteDeck(deckId) { this.run('DELETE FROM decks WHERE id = ?', deckId); }
  saveCard(data) {
    const row = { front: text(data.front, 5000).trim(), back: text(data.back, 5000).trim() };
    if (!row.front || !row.back) throw new Error('A card needs both a front and a back.');
    if (id(data.id)) { this.patch('cards', data.id, row); return this.get('SELECT * FROM cards WHERE id = ?', data.id); }
    return this.get('SELECT * FROM cards WHERE id = ?', this.insert('cards', { deck_id: data.deck_id, ...row, due_at: this.now() }));
  }
  deleteCard(cardId) { this.run('DELETE FROM cards WHERE id = ?', cardId); }
  reviewCard(cardId, rating) {
    const card = this.get('SELECT * FROM cards WHERE id = ?', cardId);
    if (!card) throw new Error('That card no longer exists.');
    this.patch('cards', cardId, review(card, rating, this.now()));
    return this.get('SELECT * FROM cards WHERE id = ?', cardId);
  }

  // Quizzes
  quizzes() {
    return this.all(`
      SELECT q.*, c.name AS course_name, c.code AS course_code, c.color AS course_color,
        (SELECT COUNT(*) FROM questions n WHERE n.quiz_id = q.id) AS question_count,
        (SELECT COUNT(*) FROM attempts a WHERE a.quiz_id = q.id) AS attempt_count,
        (SELECT MAX(CAST(a.correct AS REAL) / a.total) FROM attempts a WHERE a.quiz_id = q.id AND a.total > 0) AS best
      FROM quizzes q LEFT JOIN courses c ON c.id = q.course_id ORDER BY q.created_at DESC, q.id DESC`);
  }
  quiz(quizId) {
    const quiz = this.get('SELECT * FROM quizzes WHERE id = ?', quizId);
    if (!quiz) return null;
    quiz.questions = this.all('SELECT * FROM questions WHERE quiz_id = ? ORDER BY position, id', quizId).map((q) => ({ ...q, options: JSON.parse(q.options) }));
    quiz.attempts = this.all('SELECT * FROM attempts WHERE quiz_id = ? ORDER BY finished_at DESC, id DESC', quizId).map((a) => ({ ...a, answers: JSON.parse(a.answers) }));
    return quiz;
  }
  saveQuiz(data) {
    return this.tx(() => {
      const row = clean({ title: line, course_id: id, item_id: id }, data);
      if ('title' in row && !row.title) row.title = 'Untitled quiz';
      let quizId = id(data.id);
      if (quizId) this.patch('quizzes', quizId, row);
      else quizId = this.insert('quizzes', { ...row, created_at: this.now() });
      if (Array.isArray(data.questions)) {
        this.run('DELETE FROM questions WHERE quiz_id = ?', quizId);
        data.questions.forEach((q, position) => {
          const type = oneOf(['choice', 'blank', 'short'], 'short')(q.type);
          const options = type === 'choice' ? (q.options ?? []).map((o) => line(o, 1000)).filter(Boolean) : [];
          const answer = line(q.answer, 4000);
          const prompt = text(q.prompt, 4000).trim();
          if (!prompt || !answer) throw new Error(`Question ${position + 1} needs a question and an answer.`);
          if (type === 'choice' && !options.includes(answer)) throw new Error(`Question ${position + 1}: the answer has to be one of the choices.`);
          this.insert('questions', { quiz_id: quizId, position, type, prompt, options: JSON.stringify(options), answer, explanation: text(q.explanation, 4000) });
        });
      }
      return this.quiz(quizId);
    });
  }
  deleteQuiz(quizId) { this.run('DELETE FROM quizzes WHERE id = ?', quizId); }
  // `answers` is [{ question_id, given, self }]. Only the questions listed are scored, so a
  // wrong-answers-only round is its own smaller attempt.
  finishAttempt(quizId, answers) {
    const quiz = this.quiz(quizId);
    if (!quiz) throw new Error('That quiz no longer exists.');
    const result = gradeQuiz(quiz.questions, answers);
    this.insert('attempts', { quiz_id: quizId, correct: result.correct, total: result.total, answers: JSON.stringify(result.answers), finished_at: this.now() });
    return result;
  }

  // Feeds: the stored address never leaves the main process, only its hint does.
  feeds() {
    return this.all(`SELECT id, name, kind, url_hint, auto_sync, create_courses, last_sync_at, last_result, last_error,
      (SELECT COUNT(*) FROM items i WHERE i.feed_id = feeds.id) AS item_count FROM feeds ORDER BY id`)
      .map((f) => ({ ...f, last_result: f.last_result ? JSON.parse(f.last_result) : null }));
  }
  feedRow(feedId) { return this.get('SELECT * FROM feeds WHERE id = ?', feedId); }
  deleteFeed(feedId, { removeItems = false } = {}) {
    this.tx(() => {
      if (removeItems) this.run("DELETE FROM items WHERE feed_id = ? AND source = 'moodle'", feedId);
      else this.run('UPDATE items SET feed_id = NULL, feed_missing = 0 WHERE feed_id = ?', feedId);
      this.run('DELETE FROM feeds WHERE id = ?', feedId);
    });
  }
}

export function snippet(body, query, around = 90) {
  const flat = body.replace(/^#+ /gm, '').replace(/\s+/g, ' ');
  const at = flat.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0) return flat.slice(0, around * 2);
  const from = Math.max(0, at - around);
  const to = Math.min(flat.length, at + query.length + around);
  return `${from ? '…' : ''}${flat.slice(from, to).trim()}${to < flat.length ? '…' : ''}`;
}
