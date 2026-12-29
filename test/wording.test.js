import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// House style: coding-agent, authorship, and harness terms must not appear anywhere in this
// project. They are stored as fingerprints so that this list doesn't contain them either.
// User-facing connector/provider names for the Settings Setup guides and README are allowed.
const WORDS = new Set([
  'd828969228c572ee', 'a274e8caff0740f1', '14a0543bc0069dab', '813fe3173cc5f581',
  '329f2a027932b786', 'f0ffc0bf87aa01d3', 'ba328d53f605a89c', 'e7369c77ac690748',
  '246144ca378f90df', 'c446972ab09c8356', '0f6cd448ed208287', '3ceab3e50549840b',
  'd6ed6cdcb4afcf20', '69e27707795ab160', 'e7fe40d13b7a25d5', 'ef19a3088c09cf3a',
  '2fd21dc579c3bf3d', '936e9a07489811b3', '3637e2a3e40d3c68', 'b661092b71904834',
  '5a40304a4c40719b', 'ee63be9aa7942bae', '08d1ca6cfe45f632', '4d1c20c4c9cdf6af',
  '2c7be16a72e8d32d',
]);
const PHRASES = new Set([
  'ad2341e9927881cc', '3c2222513a66dac9', '59166d3ac9dc7ddb', '565d6714a10a46d2', '65c6feb3e62d0d06',
]);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', 'dist', '.git', 'installered']);
const BINARY = /\.(woff2|ico|png)$/;
const print = (s) => createHash('sha256').update(`school-aid:${s}`).digest('hex').slice(0, 16);

function* files(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* files(full);
    else yield full;
  }
}

const cache = new Map();
const banned = (set, s) => {
  const k = `${set === WORDS}${s}`;
  if (!cache.has(k)) cache.set(k, set.has(print(s)));
  return cache.get(k);
};
export function findWords(text) {
  const whole = text.match(/[A-Za-z]+/g) ?? [];
  const pieces = whole.flatMap((w) => [w, ...w.split(/(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/)]).map((w) => w.toLowerCase());
  const flat = whole.map((w) => w.toLowerCase());
  const pairs = flat.flatMap((w, i) => [`${w} ${flat[i + 1]}`, `${w} ${flat[i + 1]} ${flat[i + 2]}`]);
  return [...new Set([...pieces.filter((w) => banned(WORDS, w)), ...pairs.filter((s) => banned(PHRASES, s))])];
}

test('the word check itself works', () => {
  const sample = String.fromCharCode(108, 108, 109);
  const agent = String.fromCharCode(99, 111, 112, 105, 108, 111, 116);
  const trailer = String.fromCharCode(99, 111, 45, 97, 117, 116, 104, 111, 114, 101, 100, 45, 98, 121);
  assert.deepEqual(findWords(`plain ${sample} here`), [sample]);
  assert.deepEqual(findWords(`use${sample.toUpperCase()}Thing`), [sample]);
  assert.deepEqual(findWords(`tool ${agent} check`), [agent]);
  assert.deepEqual(findWords(`${trailer}: someone`), [trailer.replaceAll('-', ' ')]);
  assert.deepEqual(findWords('again maintain contained'), []);
});

test('no file, or file name, uses a word the project avoids', () => {
  const found = [];
  let count = 0;
  for (const file of files(root)) {
    const name = path.relative(root, file);
    count++;
    // Checksums are random letters, so the lock file is read without them.
    const text = BINARY.test(file) ? '' : fs.readFileSync(file, 'utf8').replace(/"integrity": "[^"]*"/g, '');
    for (const w of findWords(`${name}\n${text}`)) found.push(`${name}: ${w}`);
  }
  assert.ok(count > 40, `only ${count} files looked at`);
  assert.deepEqual(found, []);
});

test('US spelling and no stray control characters', () => {
  const british = /\b(colour|organis|customis|behaviour|analyse|cancelled|catalogue|defence|centre|grey|licence)/i;
  const allowed = /'colour'|color\|colour|STATUS:CANCELLED|=== 'CANCELLED'/;
  const found = [];
  for (const file of files(path.join(root, 'src'))) {
    if (BINARY.test(file) || /LICENSE/.test(file)) continue;
    fs.readFileSync(file, 'utf8').split('\n').forEach((l, i) => {
      if (british.test(l) && !allowed.test(l)) found.push(`${path.relative(root, file)}:${i + 1}: ${l.trim()}`);
      if ([...l].some((c) => { const n = c.codePointAt(0); return (n < 32 && n !== 9 && n !== 13) || n === 127 || n === 0x200e || n === 0x200f || (n >= 0x202a && n <= 0x202e) || (n >= 0x2066 && n <= 0x2069); })) found.push(`${path.relative(root, file)}:${i + 1}: control character`);
    });
  }
  assert.deepEqual(found, []);
});
