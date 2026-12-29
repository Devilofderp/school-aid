import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi, LEGAL_DOCS } from '../src/main/api.js';
import { buildRequest } from '../src/main/connector.js';
import { openDatabase } from '../src/main/db.js';
import { Store } from '../src/main/store.js';
import { renderMarkdown } from '../src/shared/markdown.js';
import { applyConnectorPreset, CONNECTOR_PRESETS } from '../src/shared/presets.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('package.json sets MIT license, removes private flag, has a valid semver version and bundles legal docs', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.private, undefined);
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  for (const file of ['LICENSE', 'PRIVACY.md', 'TERMS.md', 'THIRD_PARTY_NOTICES.md']) {
    assert.ok(pkg.build.files.includes(file), `${file} must be in build.files`);
    assert.ok(fs.existsSync(path.join(root, file)), `${file} must exist at repo root`);
  }
  assert.ok(fs.existsSync(path.join(root, 'README.md')), 'README.md must exist at repo root');
});

test('public legal docs cover required license, privacy, terms and third-party notices', () => {
  const license = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
  assert.match(license, /MIT License/);
  assert.match(license, /Copyright \(c\) 2026 Devilofderp/);

  const privacy = fs.readFileSync(path.join(root, 'PRIVACY.md'), 'utf8');
  assert.match(privacy, /%APPDATA%\\SchoolAid/);
  assert.match(privacy, /safeStorage/);
  assert.match(privacy, /DPAPI/);
  assert.match(privacy, /GitHub Releases/);
  assert.match(privacy, /Moodle/);
  assert.match(privacy, /External API connector/);

  const terms = fs.readFileSync(path.join(root, 'TERMS.md'), 'utf8');
  assert.match(terms, /not formal legal advice/i);
  assert.match(terms, /"AS IS"/);
  assert.match(terms, /academic integrity/i);
  assert.match(terms, /DRM/);
  assert.match(terms, /not affiliated with/i);

  const notices = fs.readFileSync(path.join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8');
  for (const dep of ['Electron', 'Chromium', 'pdfjs-dist', 'Apache', 'fflate', 'electron-updater', 'Hanken Grotesk', 'Literata', 'JetBrains Mono', 'SIL Open Font License']) {
    assert.ok(notices.includes(dep), `THIRD_PARTY_NOTICES.md missing ${dep}`);
  }
});

test('API legalDoc reads offline legal documents and rejects unknown IDs', () => {
  const db = openDatabase(':memory:');
  const store = new Store(db);
  const library = { sweep() {} };
  const secrets = { encrypt: (s) => s, decrypt: (s) => s };
  const api = createApi({ store, library, secrets });

  for (const id of Object.keys(LEGAL_DOCS)) {
    const doc = api.legalDoc(id);
    assert.equal(doc.id, id);
    assert.equal(doc.title, LEGAL_DOCS[id].title);
    assert.ok(doc.body.trim().length > 100, `${id} body should be non-empty`);
    const html = renderMarkdown(doc.body.replace(/^#\s+[^\r\n]+\r?\n+/, ''));
    assert.ok(html.length > 100 && !html.includes('<script'), `${id} should render safely to HTML`);
  }

  assert.throws(() => api.legalDoc('unknown'), /Unknown legal document/);
  assert.throws(() => api.legalDoc('__proto__'), /Unknown legal document/);
  assert.throws(() => api.legalDoc('../package.json'), /Unknown legal document/);

  const brokenApi = createApi({ store, library, secrets, docsDir: path.join(root, 'does-not-exist') });
  assert.throws(() => brokenApi.legalDoc('privacy'), /Could not read Privacy Notice/);
  db.close();
});

test('3-provider connector presets build valid requests and preserve any saved API key', () => {
  assert.deepEqual(CONNECTOR_PRESETS.map((p) => p.id), ['gemini', 'claude', 'chatgpt']);

  const db = openDatabase(':memory:');
  const store = new Store(db);
  const library = { sweep() {} };
  const secrets = { encrypt: (s) => `enc:${s}`, decrypt: (s) => s.replace(/^enc:/, '') };
  const api = createApi({ store, library, secrets });

  // Seed an existing saved API key.
  const initial = api.saveConnector({
    endpoint: 'https://example.test/v1',
    format: 'chat-completions',
    model: 'initial-1',
    key: 'secret-key-987654321',
  });
  assert.equal(initial.hasKey, true);
  assert.equal(initial.keyHint, '••••4321');

  for (const preset of CONNECTOR_PRESETS) {
    // Pure helper preserves any typed key.
    const withTypedKey = applyConnectorPreset({ endpoint: 'https://old.test/v1', format: 'messages', model: 'old', key: 'typed-key-123456' }, preset.id);
    assert.equal(withTypedKey.key, 'typed-key-123456');
    assert.equal(withTypedKey.format, preset.format);
    assert.equal(withTypedKey.endpoint, preset.endpoint);
    assert.equal(withTypedKey.model, preset.model);
    assert.equal(withTypedKey.keyHeader, preset.keyHeader);
    assert.equal(withTypedKey.extraHeaders, preset.extraHeaders);

    // Preset builds a valid outbound HTTP request with proper auth header.
    const req = buildRequest(withTypedKey, 'ready');
    assert.ok(req.url.startsWith('https://'));
    if (preset.id === 'gemini') assert.equal(req.headers['x-goog-api-key'], 'typed-key-123456');
    if (preset.id === 'claude') {
      assert.equal(req.headers['x-api-key'], 'typed-key-123456');
      assert.equal(req.headers['anthropic-version'], '2023-06-01');
    }
    if (preset.id === 'chatgpt') assert.equal(req.headers.authorization, 'Bearer typed-key-123456');

    // Saving a filled preset without retyping a key keeps the already-saved encrypted key intact.
    const withoutKey = applyConnectorPreset({ endpoint: 'https://old.test/v1', format: 'messages', model: 'old' }, preset.id);
    assert.equal(withoutKey.key, undefined);
    const saved = api.saveConnector(withoutKey);
    assert.equal(saved.hasKey, true);
    assert.equal(saved.keyHint, '••••4321');
    assert.equal(saved.endpoint, preset.endpoint);
    assert.equal(saved.model, preset.model);
    assert.equal(saved.format, preset.format);
    assert.equal(saved.keyHeader, preset.keyHeader);
    assert.equal(saved.extraHeaders, preset.extraHeaders);
  }

  assert.throws(() => applyConnectorPreset({}, 'unknown'), /Unknown connector preset/);
  assert.throws(() => applyConnectorPreset({}, '__proto__'), /Unknown connector preset/);
  db.close();
});

test('Settings view wires offline legal buttons and 3-provider tabbed Setup guides', () => {
  const src = fs.readFileSync(path.join(root, 'src', 'renderer', 'js', 'views', 'settings.js'), 'utf8');
  for (const snippet of [
    'Privacy Notice',
    'Terms of Use',
    'Third-Party Notices',
    'Setup guides (Gemini, Claude, ChatGPT)',
    'Fill settings',
    'Auto-reload OFF',
    'Copy a study prompt',
    'Import the reply',
    'Save and test',
  ]) {
    assert.ok(src.includes(snippet), `settings.js missing "${snippet}"`);
  }
});
