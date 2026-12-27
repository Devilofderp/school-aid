import { DatabaseSync } from 'node:sqlite';

const MIGRATIONS = [
  `
  CREATE TABLE courses (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT NOT NULL DEFAULT '',
    term TEXT NOT NULL DEFAULT '',
    instructor TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#8b7cf6',
    syllabus TEXT NOT NULL DEFAULT '',
    moodle_alias TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE feeds (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('url','file')),
    url_secret TEXT NOT NULL DEFAULT '',
    url_hint TEXT NOT NULL DEFAULT '',
    auto_sync INTEGER NOT NULL DEFAULT 1,
    create_courses INTEGER NOT NULL DEFAULT 1,
    last_sync_at INTEGER,
    last_result TEXT NOT NULL DEFAULT '',
    last_error TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE items (
    id INTEGER PRIMARY KEY,
    course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
    type TEXT NOT NULL DEFAULT 'assignment' CHECK (type IN ('assignment','exam','quiz','reading','project')),
    title TEXT NOT NULL,
    due_at INTEGER,
    all_day INTEGER NOT NULL DEFAULT 0,
    opens_at INTEGER,
    priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','done')),
    grade REAL,
    grade_max REAL,
    weight REAL,
    prompt TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    link TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual',
    feed_id INTEGER REFERENCES feeds(id) ON DELETE SET NULL,
    feed_uid TEXT,
    feed_title TEXT,
    feed_due INTEGER,
    feed_text TEXT,
    feed_missing INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    completed_at INTEGER
  );
  CREATE INDEX items_due ON items(due_at);
  CREATE INDEX items_course ON items(course_id);
  CREATE UNIQUE INDEX items_feed ON items(feed_id, feed_uid) WHERE feed_uid IS NOT NULL;
  CREATE TABLE feed_dismissed (
    feed_id INTEGER NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,
    uid TEXT NOT NULL,
    PRIMARY KEY (feed_id, uid)
  );
  CREATE TABLE subtasks (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX subtasks_item ON subtasks(item_id);
  CREATE TABLE files (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('reading','attachment')),
    course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
    item_id INTEGER REFERENCES items(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    author TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL,
    format TEXT NOT NULL,
    size INTEGER NOT NULL DEFAULT 0,
    stored_name TEXT NOT NULL UNIQUE,
    sections INTEGER NOT NULL DEFAULT 0,
    words INTEGER NOT NULL DEFAULT 0,
    text_status TEXT NOT NULL DEFAULT 'pending' CHECK (text_status IN ('pending','ready','empty','failed','none')),
    text_error TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    last_section INTEGER NOT NULL DEFAULT 0,
    last_scroll REAL NOT NULL DEFAULT 0,
    opened_at INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX files_course ON files(course_id);
  CREATE INDEX files_item ON files(item_id);
  CREATE TABLE file_sections (
    file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    idx INTEGER NOT NULL,
    label TEXT NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (file_id, idx)
  );
  CREATE TABLE bookmarks (
    id INTEGER PRIMARY KEY,
    file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    section INTEGER NOT NULL,
    label TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE (file_id, section)
  );
  CREATE TABLE highlights (
    id INTEGER PRIMARY KEY,
    file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    section INTEGER NOT NULL,
    start_offset INTEGER NOT NULL DEFAULT 0,
    text TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT 'yellow',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX highlights_file ON highlights(file_id, section);
  CREATE TABLE guides (
    id INTEGER PRIMARY KEY,
    course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
    item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
    kind TEXT NOT NULL DEFAULT 'guide' CHECK (kind IN ('guide','packet')),
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE decks (
    id INTEGER PRIMARY KEY,
    course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
    item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE cards (
    id INTEGER PRIMARY KEY,
    deck_id INTEGER NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
    front TEXT NOT NULL,
    back TEXT NOT NULL,
    ease REAL NOT NULL DEFAULT 2.5,
    interval_days REAL NOT NULL DEFAULT 0,
    reps INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    due_at INTEGER NOT NULL DEFAULT 0,
    reviewed_at INTEGER
  );
  CREATE INDEX cards_deck ON cards(deck_id, due_at);
  CREATE TABLE quizzes (
    id INTEGER PRIMARY KEY,
    course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
    item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE questions (
    id INTEGER PRIMARY KEY,
    quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    type TEXT NOT NULL CHECK (type IN ('choice','blank','short')),
    prompt TEXT NOT NULL,
    options TEXT NOT NULL DEFAULT '[]',
    answer TEXT NOT NULL,
    explanation TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX questions_quiz ON questions(quiz_id, position);
  CREATE TABLE attempts (
    id INTEGER PRIMARY KEY,
    quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    correct INTEGER NOT NULL,
    total INTEGER NOT NULL,
    answers TEXT NOT NULL DEFAULT '[]',
    finished_at INTEGER NOT NULL
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export function openDatabase(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  const current = db.prepare('PRAGMA user_version').get().user_version;
  if (current > SCHEMA_VERSION) {
    db.close();
    throw new Error('This data was saved by a newer version of School Aid. Update the app to open it.');
  }
  for (let v = current; v < SCHEMA_VERSION; v++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
  return db;
}

let depth = 0;
export function transaction(db, fn) {
  // Nested calls join the outer transaction.
  if (depth > 0) return fn();
  db.exec('BEGIN IMMEDIATE');
  depth++;
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    depth--;
  }
}
