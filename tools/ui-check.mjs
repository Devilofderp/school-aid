import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { _electron } from 'playwright-core';
import { MOODLE_EVENTS, seedDemo } from '../test/support/demo.js';
import { makeEpub, makeIcs, makePdf, tempFolder } from '../test/support/samples.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: args } = parseArgs({ options: { exe: { type: 'string' }, shots: { type: 'string' }, only: { type: 'string' } } });
const temp = tempFolder('ui');
const shots = args.shots ? path.resolve(args.shots) : path.join(temp.dir, 'shots');
fs.mkdirSync(shots, { recursive: true });
const problems = [];
let app;
let page;

const server = http.createServer((req, res) => {
  if (req.url.startsWith('/calendar')) res.writeHead(200, { 'content-type': 'text/calendar' }).end(makeIcs(MOODLE_EVENTS()));
  else if (req.url.startsWith('/v1/chat/completions')) {
    const ok = req.headers.authorization === 'Bearer test-key-123456789';
    req.resume();
    const study = { title: 'From the service', guide: '## Transport\n\n- Diffusion needs no energy.', flashcards: [{ front: 'ATP', back: 'Energy carrier' }], quiz: [{ type: 'blank', question: 'Water moves by _____.', answer: 'osmosis' }] };
    res.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' }).end(JSON.stringify(ok ? { choices: [{ message: { content: JSON.stringify(study) }, finish_reason: 'stop' }] } : { error: { message: 'bad key' } }));
  } else res.writeHead(404).end();
});
await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
const base = `http://127.0.0.1:${server.address().port}`;

async function open(folder) {
  if (app) await quit();
  app = await _electron.launch({
    ...(args.exe ? { executablePath: path.resolve(args.exe) } : { executablePath: path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe') }),
    args: [...(args.exe ? [] : [root]), `--user-data-dir=${folder}`, '--unseen-window', '--mute-audio', '--force-device-scale-factor=1'],
  });
  app.process().stderr.on('data', (d) => { if (/error|exception/i.test(d) && !/DevTools|GPU|gpu|cache|ExperimentalWarning/.test(d)) problems.push(`main: ${d}`); });
  page = await app.firstWindow();
  page.on('console', (m) => { 
    // Expected: the sample ebook tries to run a script, and the page refuses.
    if (/Executing inline event handler violates/.test(m.text())) return;
    if (['error', 'warning'].includes(m.type())) problems.push(`page ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`page crash: ${e.stack}`));
  page.setDefaultTimeout(8000);
  await page.waitForSelector('main > *');
}
// The page's security policy blocks the ready-made version of this.
const until = async (fn, arg) => {
  for (let i = 0; i < 160; i++) {
    if (await page.evaluate(fn, arg)) return;
    await page.waitForTimeout(50);
  }
  throw new Error(`Never came true: ${fn}`);
};
const size = async (width, height) => {
  await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].setSize(s.width, s.height), { width, height });
  await until((w) => innerWidth === w, width);
};
const go = async (hash) => {
  await page.evaluate((h) => { location.hash = h; }, `/${hash}`);
  await page.waitForTimeout(150);
  await page.waitForSelector('main > *');
};
const theme = async (name) => {
  await page.evaluate((t) => { document.documentElement.dataset.theme = t; return window.school.call('setTheme', t); }, name);
  await until((t) => document.documentElement.dataset.theme === t, name);
};
const click = (name, scope = page) => scope.getByRole('button', { name, exact: true }).first().click();

async function layout(name) {
  const bad = await page.evaluate(() => {
    const out = [];
    const seen = (el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
    const scopes = [document.querySelector('dialog[open]:last-of-type') ?? document.getElementById('app')];
    for (const el of scopes[0].querySelectorAll('*')) {
      if (!seen(el) || el.closest('.textLayer, .stage canvas, svg, .theme-art')) continue;
      const r = el.getBoundingClientRect();
      if (r.right > innerWidth + 1 && !el.closest('.pdf-pages')) out.push(`off the right edge: ${el.className || el.tagName}`);
      const style = getComputedStyle(el);
      if (el.scrollWidth > el.clientWidth + 1 && ['hidden', 'clip'].includes(style.overflowX) && style.textOverflow !== 'ellipsis' && el.clientWidth) out.push(`cut off sideways: ${el.className || el.tagName} "${el.textContent.slice(0, 40)}"`);
      if (['auto', 'scroll'].includes(style.overflowX) && el.scrollWidth > el.clientWidth + 1 && !el.matches('.stage.pdf')) out.push(`scrolls sideways: ${el.className || el.tagName}`);
      if (el.matches('.btn') && el.scrollHeight > el.clientHeight + 2) out.push(`button text wraps: ${el.textContent}`);
    }
    return [...new Set(out)];
  });
  problems.push(...bad.map((b) => `${name}: ${b}`));
}
async function shot(name) {
  await page.evaluate(() => { document.querySelectorAll('.toast .icon-btn').forEach((b) => b.click()); return document.fonts.ready; });
  await page.waitForTimeout(120);
  await layout(name);
  await page.screenshot({ path: path.join(shots, `${name}.png`) });
}
const part = async (name, fn) => {
  if (args.only && args.only !== name) return;
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    problems.push(`${name}: ${err.stack}`);
    console.log(`FAIL ${name}`);
    await page.screenshot({ path: path.join(shots, `fail-${name}.png`) }).catch(() => {});
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())).catch(() => {});
  }
};

async function quit() {
  const { pid } = app.process();
  const closing = app.close();
  app = null;
  await Promise.race([closing, new Promise((r) => { setTimeout(r, 8000); })]);
  spawnSync('taskkill', ['/pid', String(pid), '/T', '/F']);
}

try {
  const demo = path.join(temp.dir, 'demo');
  const ids = await seedDemo(demo);

  await part('first-run', async () => {
    await open(path.join(temp.dir, 'fresh'));
    await size(1440, 900);
    await shot('first-run');
    for (const p of ['calendar', 'work', 'library', 'studio', 'studio/cards', 'studio/quizzes', 'reference', 'settings']) { await go(p); await layout(`empty ${p}`); }
    await go('home');
    await click('Add a course');
    await page.getByLabel('Name', { exact: true }).fill('Chemistry');
    await page.keyboard.press('Enter');
    await page.waitForSelector('h1:text-is("Chemistry")');
    const put = (name, bytes) => { const p = path.join(temp.dir, name); fs.writeFileSync(p, bytes); return p; };
    const picked = [put('cells.pdf', await makePdf()), put('engines.epub', makeEpub()), put('broken.pdf', '%PDF-1.7 nope')];
    await app.evaluate(({ dialog }, filePaths) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths }); }, picked);
    await go('library');
    await click('Add readings');
    await click('Add', page.locator('dialog'));
    await page.waitForSelector('.reading:has-text("Concepts of Biology"):has-text("4 pages")');
    await page.waitForSelector('.reading:has-text("Engines of Change"):has-text("3 chapters")');
    await page.waitForSelector('.reading:has-text("broken"):has-text("damaged")');
    await shot('library-added');
    const drop = async (selector, name, text) => {
      await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.id = 'drop-source'; document.body.append(i); });
      await page.locator('#drop-source').setInputFiles(put(name, text));
      await page.evaluate((s) => {
        const input = document.getElementById('drop-source');
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(input.files[0]);
        document.querySelector(s).dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
        input.remove();
      }, selector);
    };
    await drop('.drop-area', 'syllabus notes.txt', 'Osmosis is the movement of water across a membrane. '.repeat(6));
    await click('Add', page.locator('dialog'));
    await page.waitForSelector('.reading:has-text("syllabus notes")');
    await page.keyboard.press('Control+n');
    const d = page.locator('dialog');
    await d.getByLabel('Title').fill('Lab write-up');
    await drop('dialog .drop', 'rubric.txt', 'Rubric');
    await page.waitForSelector('dialog .files li:has-text("rubric.txt")');
    await page.evaluate(async () => {
      const c = new OffscreenCanvas(60, 40);
      c.getContext('2d').fillRect(0, 0, 60, 40);
      const dt = new DataTransfer();
      dt.items.add(new File([await c.convertToBlob()], 'image.png', { type: 'image/png' }));
      document.querySelector('dialog').dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
    });
    await page.waitForSelector('dialog .files li:nth-child(2)');
    await click('Save', d);
    await page.waitForSelector('dialog', { state: 'detached' });
    await quit();

    await open(path.join(temp.dir, 'fresh'));
    await page.waitForSelector('.nav.course:has-text("Chemistry")');
    await page.locator('.item-main', { hasText: 'Lab write-up' }).first().click();
    await page.waitForSelector('dialog .files li:nth-child(2) img, dialog .files li:nth-child(1) img');
    await quit();
  });

  await open(demo);
  await size(1440, 900);

  await part('moodle', async () => {
    await click('Moodle Sync');
    await shot('midnight-1440-moodle');
    await page.getByLabel('Calendar URL').fill(`${base}/nothing?authtoken=abc`);
    await click('Connect');
    await page.waitForSelector('.found.bad:has-text("no calendar")');
    await page.getByLabel('Calendar URL').fill(`${base}/calendar/export_execute.php?userid=4&authtoken=abcdef123456`);
    await click('Connect');
    await page.waitForSelector('.found.ok:has-text("4 added, 1 course created")');
    await click('Sync now');
    await page.waitForSelector('.found.ok:has-text("Already up to date")');
    await shot('midnight-1440-moodle-synced');
    assert.ok(!(await page.content()).includes('abcdef123456'), 'the private address is not on the page');
    await click('Done');
    await page.waitForSelector('.nav.course:has-text("PSY110-02-S27")');
  });

  await part('add-and-finish', async () => {
    await go('home');
    await page.keyboard.press('Control+n');
    const d = page.locator('dialog');
    await d.getByLabel('Title').fill('Bring lab goggles');
    await d.getByLabel('Course').selectOption({ label: 'BIO 101: Introduction to Biology' });
    await d.getByLabel('Due date').fill(await page.evaluate(() => { const t = new Date(); t.setDate(t.getDate() + 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; }));
    await click('Add a step', d);
    await d.getByLabel('Step', { exact: true }).fill('Check the drawer');
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog h2:text-is("Discard your changes?")');
    await click('Keep editing');
    await click('Save', d);
    await page.waitForSelector('dialog', { state: 'detached' });
    const row = page.locator('.item', { hasText: 'Bring lab goggles' });
    await row.getByRole('checkbox').click();
    await row.waitFor({ state: 'detached' });
    await go('work');
    await page.getByLabel('Status').selectOption('done');
    await page.getByLabel('Search').fill('goggles');
    assert.equal(await page.locator('.item').count(), 1);
    await click('Clear filters').catch(() => {});
    await page.getByLabel('Search').fill('');
    await page.getByLabel('Status').selectOption('open');
  });

  await part('calendar', async () => {
    await go('calendar');
    await page.locator('.today .cell-day').click();
    await page.waitForSelector('.agenda .item:has-text("Annotated bibliography")');
    await click('Next month');
    await click('Today');
  });

  await part('pdf-reader', async () => {
    await go(`course/${ids.bio}/readings`);
    await page.getByRole('button', { name: /Concepts of Biology/ }).first().click();
    await page.waitForSelector('.pdf-page[data-page="1"] .textLayer span');
    await until(() => document.querySelector('.reader-head input').value === '2');
    await until(() => CSS.highlights.get('mark-yellow')?.size === 1 && CSS.highlights.get('mark-pink')?.size === 1);
    await click('Next page');
    await page.waitForSelector('.pdf-page[data-page="2"] .textLayer span');
    const picked = await page.evaluate(() => {
      const spans = [...document.querySelectorAll('.pdf-page[data-page="2"] .textLayer span')].filter((s) => s.textContent.trim());
      const r = document.createRange();
      r.setStart(spans[2].firstChild, 0);
      r.setEnd(spans[3].firstChild, spans[3].textContent.length);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      document.querySelector('.stage').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      return r.toString();
    });
    await click('Green highlight');
    await until(() => CSS.highlights.get('mark-green')?.size === 1);
    const quote = await page.locator('.reader-panel .quote-text').last().textContent();
    assert.equal(quote.replace(/\s/g, ''), picked.replace(/\s/g, ''));
    assert.ok(/\S \S/.test(quote) && !/[a-z][A-Z]/.test(quote), `words stay apart: ${quote}`);
    await click('Bookmark this page');
    await page.getByRole('tab', { name: 'Bookmarks' }).click();
    assert.equal(await page.locator('.reader-panel .toc li').count(), 2);
    await page.getByRole('tab', { name: 'Notes' }).click();
    await page.getByLabel('Reading notes').fill('Ask about lysosomes.');
    for (let i = 0; i < 3; i++) await click('Larger');
    await page.waitForTimeout(400);
    for (let i = 0; i < 3; i++) await click('Smaller');
    await go(`course/${ids.bio}/highlights`);
    await page.locator('.quote-text', { hasText: 'Active transport is' }).click();
    await until(() => document.querySelector('.reader-head input')?.value === '2');
    await page.getByRole('tab', { name: 'Notes' }).click();
    assert.equal(await page.getByLabel('Reading notes').inputValue(), 'Ask about lysosomes.');
  });

  await part('ebook-reader', async () => {
    await go(`read/${ids.book}/0`);
    await page.waitForSelector('.reading-text-body img');
    assert.ok(await page.evaluate(() => { const i = document.querySelector('.reading-text-body img'); return i.naturalWidth > 1 && window.broken === undefined && !document.querySelector('.reading-text-body :is(script, style, [onload], [onerror])'); }));
    await until(() => CSS.highlights.get('mark-green')?.size === 1);
    await page.getByRole('link', { name: 'the next chapter' }).click();
    await page.waitForSelector('.reading-text-body h1:text-is("Work and Its Critics")');
    await page.locator('.stage').focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForSelector('.reading-text-body h1:text-is("New Ideas about Wealth")');
  });

  await part('search', async () => {
    await go('library');
    await page.getByLabel('Search inside your readings').fill('osmosis');
    await page.waitForSelector('.hits mark');
    await page.locator('.hits button').first().click();
    await page.waitForSelector('.reader');
    await go('library');
    await page.getByLabel('Search inside your readings').fill('');
    await page.waitForSelector('.shelf');
  });

  await part('make-material', async () => {
    for (const [label, sel] of [['Study guide', '.prose h2'], ['Study packet', '.prose .write-lines'], ['Flashcards', '.card-list li'], ['Practice quiz', '.questions li']]) {
      await go(`course/${ids.bio}/study`);
      await click('Make study material');
      await page.locator('dialog .make', { hasText: label }).click();
      await page.locator('dialog .builder-foot .btn.primary').click();
      await page.waitForSelector(sel);
      await page.waitForSelector('dialog', { state: 'detached' });
    }
    await go(`studio/guide/${ids.guide}/edit`);
    await page.getByLabel('Guide text').fill('# T\n\nChanged **by hand**.');
    await click('Save');
    await page.waitForSelector('.prose strong:text-is("by hand")');
  });

  await part('prompt-and-import', async () => {
    await go('home');
    await page.locator('.item-main', { hasText: 'Unit 2 exam' }).first().click();
    await click('Study this');
    await page.getByRole('tab', { name: 'Copy a study prompt' }).click();
    await shot('midnight-1440-prompt');
    // The real clipboard is left alone.
    await app.evaluate(({ clipboard }) => { clipboard.writeText = (text) => { globalThis.copied = text; }; });
    await click('Copy study prompt');
    await page.waitForSelector('.toast:has-text("-word prompt")');
    const prompt = await app.evaluate(() => globalThis.copied);
    assert.ok(prompt.includes('Unit 2 exam') && prompt.includes('Osmosis'.toLowerCase()) && prompt.includes('"flashcards"'));
    await click('Import the reply');
    const box = page.getByLabel('Reply to import');
    await box.fill('{"title": "x", "quiz": [{"question": "a"');
    await page.waitForSelector('.found.bad:has-text("cut off")');
    await box.fill('Sure!\n```json\n{"title":"Imported set","guide":"## Hello","flashcards":[{"front":"A","back":"B"}],"quiz":[{"question":"Pick","options":["x","y"],"answer":"y"}]}\n```');
    await page.waitForSelector('.found.ok:has-text("a study guide, 1 flashcard, 1 quiz question")');
    await click('Import', page.locator('dialog'));
    await page.waitForSelector('h1:text-is("Imported set")');
  });

  await part('flashcards', async () => {
    await go(`studio/review/${ids.deck}`);
    await page.waitForSelector('.flash');
    await page.keyboard.press('Space');
    await page.waitForSelector('.flash.flipped');
    await page.keyboard.press('3');
    await page.waitForSelector('.session-head:has-text("1 of")');
    await page.waitForSelector('.flash:not(.flipped)');
    for (let i = 0; i < 80 && !await page.locator('.session-end').count(); i++) {
      await page.keyboard.press('Space');
      await page.waitForSelector('.flash.flipped');
      await page.keyboard.press(i === 2 ? '1' : '4');
      await page.waitForSelector('.flash:not(.flipped), .session-end');
    }
    await page.waitForSelector('.session-end:has-text("1 miss along the way")');
    await click('Back to the deck');
    await page.waitForSelector('.page-head:has-text("0 ready to review")');
  });

  await part('quiz', async () => {
    await go(`studio/take/${ids.quiz}`);
    for (let i = 0; i < 40 && !await page.locator('.score').count(); i++) {
      if (await page.locator('.choice').count()) await page.keyboard.press('a');
      else if (await page.locator('.blank-form').count()) { await page.getByLabel('Your answer').fill('nonsense'); await page.keyboard.press('Enter'); } else { await click('Compare with the answer'); await click('I got it'); }
      await page.waitForSelector('.next');
      await page.locator('.next').click();
      await page.waitForSelector('.next', { state: 'detached' });
    }
    await page.waitForSelector('.missed li');
    const missed = await page.locator('.missed li').count();
    await shot('midnight-1440-quiz-result');
    await click(`Retry ${missed} missed`);
    await page.waitForSelector(`.session-head:has-text("1 of ${missed}")`);
    await click('Leave quiz');
    await page.waitForSelector('.scores li');
    assert.equal(await page.locator('.scores li').count(), 2);
  });

  await part('print', async () => {
    const file = path.join(temp.dir, 'packet.pdf');
    await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, file);
    await go(`studio/guide/${ids.packet}`);
    await click('Save as PDF');
    await page.waitForSelector('.toast:has-text("Saved as a PDF")');
    assert.ok(fs.readFileSync(file).subarray(0, 5).equals(Buffer.from('%PDF-')));
    fs.copyFileSync(file, path.join(shots, 'packet.pdf'));
  });

  await part('connector', async () => {
    await go('settings');
    await page.getByLabel('Endpoint URL').fill(`${base}/v1`);
    await page.getByLabel('Model ID').fill('study-1');
    await page.getByLabel('API key').fill('wrong-key-000000');
    await click('Save and test');
    await page.waitForSelector('.found.bad:has-text("key was not accepted")');
    await page.getByLabel('API key').fill('test-key-123456789');
    await click('Save and test');
    await page.waitForSelector('.found.ok:has-text("It works")');
    assert.equal(await page.getByLabel('API key').getAttribute('placeholder'), 'Saved (••••6789)');
    await shot('midnight-1440-connector');
    await go(`course/${ids.bio}/study`);
    await click('Make study material');
    await page.getByRole('tab', { name: 'Use a connector' }).click();
    await click('Send');
    await page.waitForSelector('h1:text-is("From the service")');
    for (const f of fs.readdirSync(demo).filter((n) => n.startsWith('school-aid.db'))) {
      const raw = fs.readFileSync(path.join(demo, f)).toString('latin1');
      assert.ok(!raw.includes('test-key-123456789') && !raw.includes('abcdef123456'), `${f} holds a secret in plain text`);
    }
  });

  await part('themes-geometry', async () => {
    const allThemes = ['midnight', 'crimson', 'forest', 'ocean', 'plum', 'daylight', 'rose', 'sage', 'sky', 'lavender'];
    await size(1440, 900);
    await go('settings');
    await page.waitForSelector('.themes');
    const measure = () => page.evaluate(() => {
      const pick = (sel) => {
        const el = document.querySelector(sel);
        const s = getComputedStyle(el);
        return { radius: s.borderRadius, font: s.fontFamily, size: s.fontSize };
      };
      return {
        body: pick('body'),
        nav: pick('.nav'),
        btn: pick('.btn'),
        card: pick('.theme-card'),
        markColor: getComputedStyle(document.querySelector('.mark')).color,
      };
    });
    await theme('midnight');
    const baseMetrics = await measure();
    assert.notEqual(baseMetrics.card.radius, '0px', 'rounded corners are active');
    const seenMarks = new Set([baseMetrics.markColor]);
    for (const t of allThemes) {
      await theme(t);
      await layout(`settings-${t}`);
      const m = await measure();
      assert.deepEqual({ body: m.body, nav: m.nav, btn: m.btn, card: m.card }, { body: baseMetrics.body, nav: baseMetrics.nav, btn: baseMetrics.btn, card: baseMetrics.card }, `${t} keeps identical geometry and typography`);
      seenMarks.add(m.markColor);
    }
    assert.equal(seenMarks.size, allThemes.length, 'brand mark tints uniquely with each theme accent');
  });

  await part('updates-ui', async () => {
    await size(1440, 900);
    await go('settings');
    const block = page.locator('.updates-block');
    await block.waitFor();
    await block.scrollIntoViewIfNeeded();
    assert.ok(await block.locator('.update-version').textContent());
    await block.getByRole('button', { name: 'Check for updates' }).waitFor();
    for (const t of ['midnight', 'daylight']) {
      await theme(t);
      await block.scrollIntoViewIfNeeded();
      await shot(`${t}-1440-settings-updates`);
    }
    await theme('midnight');
  });

  await part('settings-legal-and-guide', async () => {
    for (const t of ['midnight', 'daylight']) {
      await theme(t);
      for (const [w, h] of [[1440, 900], [1024, 700]]) {
        await size(w, h);
        await go('settings');
        const guide = page.locator('.setup-guide');
        await guide.waitFor();
        if (!(await guide.evaluate((el) => el.open))) {
          await guide.locator('summary').click();
          await page.waitForSelector('.setup-guide[open] .setup-guide-body');
        }
        await page.locator('.connector-block').scrollIntoViewIfNeeded();
        const keyInput = page.getByLabel('API key');
        const savedPlaceholder = await keyInput.getAttribute('placeholder');
        assert.equal(savedPlaceholder, 'Saved (••••6789)');

        await guide.getByRole('tab', { name: 'Gemini', exact: true }).click();
        await guide.getByRole('button', { name: 'Fill settings', exact: true }).click();
        assert.equal(await page.getByLabel('Endpoint URL').inputValue(), 'https://generativelanguage.googleapis.com/v1beta');
        assert.equal(await page.getByLabel('Model ID').inputValue(), 'gemini-3.8-flash');
        assert.equal(await page.getByLabel('Key header').inputValue(), 'x-goog-api-key');
        assert.equal(await keyInput.getAttribute('placeholder'), savedPlaceholder);
        await shot(`${t}-${w}-settings-guide-gemini`);

        await guide.getByRole('tab', { name: 'Claude', exact: true }).click();
        await guide.getByRole('button', { name: 'Fill settings', exact: true }).click();
        assert.equal(await page.getByLabel('Endpoint URL').inputValue(), 'https://api.anthropic.com/v1');
        assert.equal(await page.getByLabel('Model ID').inputValue(), 'claude-haiku-5-5');
        assert.equal(await page.getByLabel('Extra headers').inputValue(), 'anthropic-version: 2023-06-01');
        assert.equal(await keyInput.getAttribute('placeholder'), savedPlaceholder);
        await shot(`${t}-${w}-settings-guide-claude`);

        await guide.getByRole('tab', { name: 'ChatGPT', exact: true }).click();
        await guide.getByRole('button', { name: 'Fill settings', exact: true }).click();
        assert.equal(await page.getByLabel('Endpoint URL').inputValue(), 'https://api.openai.com/v1');
        assert.equal(await page.getByLabel('Model ID').inputValue(), 'gpt-6-luna');
        assert.equal(await page.getByLabel('Key header').inputValue(), '');
        assert.equal(await page.getByLabel('Extra headers').inputValue(), '');
        assert.equal(await keyInput.getAttribute('placeholder'), savedPlaceholder);

        const about = page.locator('.about-block');
        await about.scrollIntoViewIfNeeded();
        for (const [btnLabel, slug, expectText] of [
          ['Privacy Notice', 'privacy', 'No Developer Servers'],
          ['Terms of Use', 'terms', 'Study Material Accuracy'],
          ['Third-Party Notices', 'notices', 'pdfjs-dist'],
        ]) {
          await about.getByRole('button', { name: btnLabel, exact: true }).click();
          await page.waitForSelector(`.legal-dialog .legal-prose:has-text("${expectText}")`);
          await shot(`${t}-${w}-legal-${slug}`);
          await click('Close', page.locator('.legal-dialog'));
          await page.waitForSelector('.legal-dialog', { state: 'detached' });
        }
      }
    }
    await theme('midnight');
    await size(1440, 900);
  });

  await part('reference', async () => {
    // Keep the user's real clipboard untouched in both main and renderer contexts.
    await app.evaluate(({ clipboard }) => { clipboard.writeText = (text) => { globalThis.copied = text; }; });
    await page.evaluate(() => {
      if (navigator.clipboard) navigator.clipboard.writeText = async (text) => { window.__copied = text; };
    });

    await size(1440, 900);
    await theme('midnight');
    await page.getByRole('link', { name: 'Reference', exact: true }).click();
    await page.waitForSelector('.ref-sheet.sheet-mla-paper');
    assert.ok((await page.locator('.sheet-head-right').textContent()).includes('Rivera 1'));
    assert.equal(await page.locator('.sheet-mla-info > div').count(), 4);
    await shot('midnight-1440-reference-mla-paper');

    await page.locator('.ref-toggle-btn', { hasText: 'Works Cited' }).click();
    await page.waitForSelector('.ref-sheet.sheet-sources');
    assert.equal(await page.locator('.ref-sheet .sheet-title').textContent(), 'Works Cited');
    await shot('midnight-1440-reference-mla-sources');

    const copyBtn = page.locator('.ref-card').first().getByRole('button', { name: 'Copy', exact: true }).first();
    await copyBtn.click();
    await page.waitForSelector('.toast:has-text("Copied Website / Web Page template.")');
    const copiedTemplate = await app.evaluate(() => globalThis.copied);
    assert.ok(copiedTemplate.includes('Last, First.') && copiedTemplate.includes('Website Name'));

    const copyExampleBtn = page.locator('.ref-card').nth(1).getByRole('button', { name: 'Copy', exact: true }).nth(1);
    await copyExampleBtn.click();
    await page.waitForSelector('.toast:has-text("Copied Book (Single Author) example.")');
    const copiedExample = await app.evaluate(() => globalThis.copied);
    assert.ok(copiedExample.includes('Chen, Marcus.') && copiedExample.includes('Beacon Press, 2024.'));
    await page.locator('.ref-cards').scrollIntoViewIfNeeded();
    await shot('midnight-1440-reference-cards');

    await page.getByRole('tab', { name: 'APA 7', exact: true }).click();
    await page.waitForSelector('.ref-sheet.sheet-apa-title');
    assert.equal(await page.locator('.sheet-head-right').textContent(), '1');
    await shot('midnight-1440-reference-apa-title');
    await page.locator('.ref-toggle-btn', { hasText: 'References' }).click();
    await page.waitForSelector('.ref-sheet.sheet-sources');
    assert.equal(await page.locator('.ref-sheet .sheet-title.bold').textContent(), 'References');
    await layout('midnight-1440-reference-apa-sources');

    await page.getByRole('tab', { name: 'Chicago 17 (Notes & Bib)', exact: true }).click();
    await page.waitForSelector('.ref-sheet.sheet-chicago-title');
    await shot('midnight-1440-reference-chicago-title');
    await page.locator('.ref-toggle-btn', { hasText: 'Body & footnotes' }).click();
    await page.waitForSelector('.ref-sheet.sheet-chicago-body');
    assert.ok((await page.locator('.sheet-footnote').count()) >= 2);
    await shot('midnight-1440-reference-chicago-body');
    await page.locator('.ref-toggle-btn', { hasText: 'Bibliography' }).click();
    await page.waitForSelector('.ref-sheet.sheet-sources');
    assert.equal(await page.locator('.ref-sheet .sheet-title').textContent(), 'Bibliography');
    await layout('midnight-1440-reference-chicago-sources');

    await theme('daylight');
    await size(1024, 700);
    await go('reference/mla');
    await page.waitForSelector('.ref-sheet.sheet-mla-paper');
    await shot('daylight-1024-reference-mla-paper');
    await page.locator('.ref-rules').scrollIntoViewIfNeeded();
    await shot('daylight-1024-reference-rules');
    await go('reference/chicago');
    await page.locator('.ref-toggle-btn', { hasText: 'Body & footnotes' }).click();
    await page.waitForSelector('.ref-sheet.sheet-chicago-body');
    await shot('daylight-1024-reference-chicago-body');

    await theme('midnight');
    await size(1440, 900);
  });

  await part('pictures', async () => {
    for (const [t, sizes] of [
      ['midnight', [[1440, 900], [1024, 700]]],
      ['daylight', [[1440, 900], [1024, 700]]],
      ['crimson', [[1440, 900]]],
      ['sage', [[1440, 900]]],
      ['ocean', [[1440, 900]]],
    ]) {
      await theme(t);
      for (const [w, h] of sizes) {
        await size(w, h);
        const name = (n) => `${t}-${w}-${n}`;
        for (const [n, hash, ready] of [
          ['dashboard', 'home', '.exams'], ['calendar', 'calendar', '.cells'], ['assignments', 'work', '.items'], ['course', `course/${ids.bio}`, '.items'],
          ['course-highlights', `course/${ids.bio}/highlights`, '.quotes'], ['library', 'library', '.shelf'], ['studio', 'studio/cards', '.items'], ['guide', `studio/guide/${ids.packet}`, '.prose'], ['deck', `studio/deck/${ids.deck}`, '.card-list'],
          ['quiz-info', `studio/quiz/${ids.quiz}`, '.questions'], ['reference', 'reference', '.ref-sheet'], ['settings', 'settings', '.themes'], ['ebook', `read/${ids.book}/0`, '.reading-text-body img'], ['editor', `studio/guide/${ids.packet}/edit`, '.editor'],
        ]) {
          await go(hash);
          await page.waitForSelector(ready);
          await shot(name(n));
        }
        await go(`read/${ids.pdf}/1`);
        await page.waitForSelector('.pdf-page[data-page="1"] .textLayer span');
        await page.getByRole('tab', { name: 'Highlights' }).click();
        await page.waitForTimeout(300);
        await shot(name('pdf'));
        await go(`studio/deck/${ids.deck}`);
        await click('Practice all');
        await page.waitForSelector('.flash');
        await page.keyboard.press('Space');
        await shot(name('flashcard'));
        await go(`studio/take/${ids.quiz}`);
        await page.waitForSelector('.question');
        for (let i = 0; i < 12 && !await page.locator('.choice').count(); i++) {
          await page.getByLabel('Your answer').fill('x');
          await page.keyboard.press('Enter');
          await page.locator('.next').click();
        }
        await page.keyboard.press('b');
        await shot(name('quiz'));
        await go('home');
        await page.waitForSelector('.exams');
        await page.locator('.item-main', { hasText: 'Unit 2 exam' }).first().click();
        await page.waitForSelector('dialog .item-form');
        await shot(name('item'));
        await click('Study this');
        await page.waitForSelector('dialog .makes');
        await shot(name('builder'));
        await click('Cancel');
        await click('Moodle Sync');
        await page.waitForSelector('dialog .feed, dialog .how');
        await page.evaluate(() => { document.querySelector('dialog .how').open = true; });
        await shot(name('moodle'));
        await click('Done');
        await page.waitForSelector('dialog', { state: 'detached' });
      }
    }
  });
  await quit();
} catch (err) {
  problems.push(err.stack);
} finally {
  if (app) await quit().catch(() => {});
  server.close();
  try { temp.remove(); } catch (err) { problems.push(`left behind: ${err.message}`); }
}

if (problems.length) {
  console.log(`\n${problems.length} problems:\n${[...new Set(problems)].join('\n')}`);
  process.exit(1);
}
console.log('\nThe interface check passed.');
