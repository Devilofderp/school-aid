import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_THEME, THEME_GROUPS, THEME_LIST, THEME_LOOK, THEMES } from '../src/shared/themes.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const appCss = fs.readFileSync(path.join(root, 'src', 'renderer', 'css', 'app.css'), 'utf8');
const readerCss = fs.readFileSync(path.join(root, 'src', 'renderer', 'css', 'reader.css'), 'utf8');

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16));
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function parseThemeBlocks(css) {
  const map = new Map();
  const re = /([^{}]+)\{([^{}]+)\}/g;
  for (const [, sel, body] of css.matchAll(re)) {
    const tokens = {};
    for (const [, k, v] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) tokens[k] = v.trim();
    const matches = [...sel.matchAll(/\[data-theme="([^"]+)"\]/g)];
    for (const [, id] of matches) {
      map.set(id, { ...(map.get(id) ?? {}), ...tokens });
    }
  }
  return map;
}

test('exactly 10 generic themes split into 5 dark and 5 light', () => {
  assert.equal(THEME_LIST.length, 10);
  assert.equal(THEMES.length, 10);
  assert.equal(new Set(THEMES).size, 10);
  assert.equal(DEFAULT_THEME, 'midnight');
  assert.deepEqual(THEME_GROUPS.map((g) => g.id), ['dark', 'light']);
  const dark = THEME_LIST.filter((t) => t.group === 'dark');
  const light = THEME_LIST.filter((t) => t.group === 'light');
  assert.equal(dark.length, 5);
  assert.equal(light.length, 5);
  assert.deepEqual(dark.map((t) => t.id), ['midnight', 'crimson', 'forest', 'ocean', 'plum']);
  assert.deepEqual(light.map((t) => t.id), ['daylight', 'rose', 'sage', 'sky', 'lavender']);
});

test('all 10 themes define every color token and keep identical geometry and typography', () => {
  const blocks = parseThemeBlocks(appCss);
  const required = [
    '--bg', '--side', '--surface', '--input-bg', '--raised', '--hover', '--line', '--line-strong',
    '--text', '--soft', '--muted', '--reading-text', '--accent', '--accent-fill', '--accent-hover',
    '--accent-ink', '--accent-wash', '--bad', '--bad-fill', '--good', '--warn',
  ];
  const forbidden = ['--radius', '--radius-small', '--font', '--reading', '--mono', '--size'];

  for (const id of THEMES) {
    const vars = blocks.get(id);
    assert.ok(vars, `missing CSS block for ${id}`);
    for (const key of required) assert.ok(vars[key], `${id} missing ${key}`);
    for (const key of forbidden) assert.equal(vars[key], undefined, `${id} must not override ${key}`);
    assert.equal(THEME_LOOK[id].back.toLowerCase(), vars['--bg'].toLowerCase(), `${id} window bg matches CSS --bg`);
    assert.equal(THEME_LOOK[id].bar.toLowerCase(), vars['--bg'].toLowerCase(), `${id} title bar matches CSS --bg`);
  }

  // No theme-specific layout, radius, or font rules anywhere in app.css or reader.css.
  for (const [file, css] of [['app.css', appCss], ['reader.css', readerCss]]) {
    for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
      if (!sel.includes('data-theme')) continue;
      assert.doesNotMatch(body, /border-radius|font-family|font-size|letter-spacing|padding|margin|stroke-linecap/, `${file} theme rule changes geometry: ${sel.trim()}`);
    }
  }
});

test('every dark and light theme meets WCAG AA contrast ratios', () => {
  const blocks = parseThemeBlocks(appCss);
  const failures = [];
  for (const id of THEMES) {
    const v = blocks.get(id);
    const checks = [
      ['text on bg', v['--text'], v['--bg'], 7],
      ['text on side', v['--text'], v['--side'], 7],
      ['text on surface', v['--text'], v['--surface'], 7],
      ['text on hover', v['--text'], v['--hover'], 7],
      ['soft on bg', v['--soft'], v['--bg'], 6],
      ['soft on side', v['--soft'], v['--side'], 6],
      ['soft on surface', v['--soft'], v['--surface'], 6],
      ['muted on bg', v['--muted'], v['--bg'], 4.5],
      ['muted on side', v['--muted'], v['--side'], 4.5],
      ['muted on surface', v['--muted'], v['--surface'], 4.5],
      ['muted on hover', v['--muted'], v['--hover'], 4.5],
      ['reading text on bg', v['--reading-text'], v['--bg'], 7],
      ['accent on bg', v['--accent'], v['--bg'], 4.5],
      ['accent on side', v['--accent'], v['--side'], 4.5],
      ['accent on surface', v['--accent'], v['--surface'], 4.5],
      ['accent on hover', v['--accent'], v['--hover'], 4.5],
      ['accent-ink on accent-fill', v['--accent-ink'], v['--accent-fill'], 4.5],
      ['accent-ink on accent-hover', v['--accent-ink'], v['--accent-hover'], 4.5],
      ['bad-ink on bad-fill', '#ffffff', v['--bad-fill'], 4.5],
      ['bad on bg', v['--bad'], v['--bg'], 4.5],
      ['bad on surface', v['--bad'], v['--surface'], 4.5],
      ['good on bg', v['--good'], v['--bg'], 4.5],
      ['good on surface', v['--good'], v['--surface'], 4.5],
      ['warn on bg', v['--warn'], v['--bg'], 4.5],
      ['warn on surface', v['--warn'], v['--surface'], 4.5],
      ['title bar symbols on bar', THEME_LOOK[id].symbols, THEME_LOOK[id].bar, 4.5],
    ];
    for (const [label, fg, bg, min] of checks) {
      const ratio = contrast(fg, bg);
      if (ratio < min) failures.push(`${id}: ${label} (${fg} on ${bg}) contrast ${ratio.toFixed(2)} < ${min}`);
    }
  }
  assert.deepEqual(failures, []);
});
