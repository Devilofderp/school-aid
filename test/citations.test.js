import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CITATION_STYLE_MAP, CITATION_STYLES, DEFAULT_CITATION_STYLE, getCitationStyle, plainText,
} from '../src/shared/citations.js';

const hasItalics = (segments) => Array.isArray(segments) && segments.some((s) => typeof s === 'object' && Boolean(s.i));

function hasBadControlChar(text) {
  for (const ch of text) {
    const n = ch.codePointAt(0);
    if ((n < 32 && n !== 9 && n !== 10 && n !== 13)
      || n === 127
      || n === 0x200e || n === 0x200f
      || (n >= 0x202a && n <= 0x202e)
      || (n >= 0x2066 && n <= 0x2069)) {
      return true;
    }
  }
  return false;
}

test('all three citation styles are defined with valid defaults and lookup', () => {
  assert.deepEqual(CITATION_STYLES.map((s) => s.id), ['mla', 'apa', 'chicago']);
  assert.equal(DEFAULT_CITATION_STYLE, 'mla');
  assert.equal(getCitationStyle('apa'), CITATION_STYLE_MAP.apa);
  assert.equal(getCitationStyle('chicago'), CITATION_STYLE_MAP.chicago);
  assert.equal(getCitationStyle('unknown'), CITATION_STYLE_MAP.mla);
  assert.deepEqual(CITATION_STYLES.map((s) => s.sourcesTitle), ['Works Cited', 'References', 'Bibliography']);
});

test('every style includes specs, page mockups, required source types, and quick rules', () => {
  const requiredSources = ['website', 'book', 'journal', 'video', 'in-text'];
  const requiredRules = ['two-authors', 'three-plus', 'no-author', 'no-date'];

  for (const style of CITATION_STYLES) {
    assert.ok(style.title.length > 5, `${style.id} has title`);
    assert.ok(style.subtitle.length > 10, `${style.id} has subtitle`);
    assert.equal(style.specs.length, 6, `${style.id} has 6 quick specs`);
    assert.ok(style.pages.length >= 2, `${style.id} has paper and sources mockups`);

    for (const page of style.pages) {
      assert.ok(page.label && page.kind && page.caption, `${style.id}/${page.id} metadata`);
      assert.equal(page.callouts.length, 4, `${style.id}/${page.id} has 4 callouts`);
    }

    assert.deepEqual(style.sources.map((s) => s.id), requiredSources, `${style.id} source types`);
    for (const src of style.sources) {
      assert.ok(plainText(src.template).trim().length > 8, `${style.id}/${src.id} template`);
      assert.ok(plainText(src.example).trim().length > 15, `${style.id}/${src.id} example`);
      if (src.id === 'book' || src.id === 'journal') {
        assert.ok(hasItalics(src.template), `${style.id}/${src.id} template italicizes title`);
        assert.ok(hasItalics(src.example), `${style.id}/${src.id} example italicizes title`);
      }
    }

    assert.deepEqual(style.quickRules.map((r) => r.id), requiredRules, `${style.id} quick rules`);
    for (const rule of style.quickRules) {
      assert.ok(plainText(rule.text).trim().length > 15, `${style.id}/${rule.id} text`);
    }
  }
});

test('page-setup mockups match MLA 9, APA 7, and Chicago 17 structural rules', () => {
  const mla = CITATION_STYLE_MAP.mla;
  const mlaPaper = mla.pages.find((p) => p.kind === 'mla-paper');
  const mlaSources = mla.pages.find((p) => p.kind === 'mla-sources');
  assert.equal(mlaPaper.sheet.headerLines.length, 4);
  assert.match(mlaPaper.sheet.runningHead, /^[A-Za-z]+ 1$/);
  assert.equal(mlaSources.sheet.heading, 'Works Cited');
  assert.equal(mlaSources.sheet.boldHeading, false);
  assert.ok(mlaSources.sheet.entries.length >= 3);

  const apa = CITATION_STYLE_MAP.apa;
  const apaTitle = apa.pages.find((p) => p.kind === 'apa-title');
  const apaSources = apa.pages.find((p) => p.kind === 'apa-sources');
  assert.equal(apaTitle.sheet.pageNumber, '1');
  assert.equal(apaTitle.sheet.meta.length, 5);
  assert.equal(apaSources.sheet.heading, 'References');
  assert.equal(apaSources.sheet.boldHeading, true);

  const chicago = CITATION_STYLE_MAP.chicago;
  const chiTitle = chicago.pages.find((p) => p.kind === 'chicago-title');
  const chiBody = chicago.pages.find((p) => p.kind === 'chicago-body');
  const chiBib = chicago.pages.find((p) => p.kind === 'chicago-sources');
  assert.equal(chiTitle.sheet.pageNumber, undefined);
  assert.equal(chiBody.sheet.pageNumber, '1');
  assert.ok(chiBody.sheet.paragraphs.some((p) => p.some((seg) => typeof seg === 'object' && seg.sup)));
  assert.ok(chiBody.sheet.footnotes.length >= 2);
  assert.equal(chiBib.sheet.heading, 'Bibliography');
  assert.equal(chiBib.sheet.singleSpacedEntries, true);

  for (const sourcesPage of [mlaSources, apaSources, chiBib]) {
    const texts = sourcesPage.sheet.entries.map((e) => plainText(e));
    const sorted = [...texts].sort((a, b) => a.localeCompare(b));
    assert.deepEqual(texts, sorted, `${sourcesPage.kind} entries are alphabetical`);
  }
});

test('plainText flattens rich segments and citation data has no raw control or direction characters', () => {
  assert.equal(
    plainText(['Chen, Marcus. ', { i: 'Designing Cooler Cities' }, '. ', { b: 'Note' }, { sup: '1' }, { br: true }, { code: 'n.d.' }]),
    'Chen, Marcus. Designing Cooler Cities. Note1\nn.d.',
  );
  assert.equal(plainText('plain'), 'plain');

  const raw = JSON.stringify(CITATION_STYLES);
  assert.equal(hasBadControlChar(raw), false);
});
