import { button, call, h, tabs, toast } from '../ui.js';
import { go } from '../app.js';
import { CITATION_STYLES, getCitationStyle, plainText } from '/shared/citations.js';

function rich(segments) {
  if (typeof segments === 'string') return [segments];
  return segments.map((seg) => {
    if (typeof seg === 'string') return seg;
    if (seg.br) return h('br');
    if (seg.i) return h('em', null, seg.i);
    if (seg.b) return h('strong', null, seg.b);
    if (seg.sup) return h('sup', null, seg.sup);
    if (seg.code) return h('code', null, seg.code);
    return '';
  });
}

function renderSheet(pageSpec) {
  const { kind, sheet } = pageSpec;
  const marginFrame = h('div', { class: 'sheet-margin', 'aria-hidden': 'true' },
    h('span', { class: 'sheet-margin-label' }, '1" margin'));

  if (kind === 'mla-paper') {
    return h('div', { class: 'ref-sheet sheet-mla-paper', 'aria-label': 'MLA 9 first page layout diagram' },
      marginFrame,
      h('div', { class: 'sheet-head-right' }, sheet.runningHead),
      h('div', { class: 'sheet-inner' },
        h('div', { class: 'sheet-mla-info' }, sheet.headerLines.map((line) => h('div', null, line))),
        h('div', { class: 'sheet-title plain' }, sheet.title),
        h('div', { class: 'sheet-body double' }, sheet.paragraphs.map((p) => h('p', { class: 'indent-first' }, ...rich(p))))));
  }

  if (kind === 'apa-title') {
    return h('div', { class: 'ref-sheet sheet-apa-title', 'aria-label': 'APA 7 student title page layout diagram' },
      marginFrame,
      h('div', { class: 'sheet-head-right' }, sheet.pageNumber),
      h('div', { class: 'sheet-inner sheet-center-block' },
        h('div', { class: 'sheet-title bold' }, sheet.title),
        h('div', { class: 'sheet-apa-meta' }, sheet.meta.map((line) => h('div', null, line)))));
  }

  if (kind === 'chicago-title') {
    return h('div', { class: 'ref-sheet sheet-chicago-title', 'aria-label': 'Chicago 17 title page layout diagram' },
      marginFrame,
      h('div', { class: 'sheet-no-num' }, 'No page number'),
      h('div', { class: 'sheet-inner sheet-chicago-title-inner' },
        h('div', { class: 'sheet-title plain sheet-chicago-main-title' }, sheet.title),
        h('div', { class: 'sheet-chicago-meta' }, sheet.meta.map((line) => h('div', null, line)))));
  }

  if (kind === 'chicago-body') {
    return h('div', { class: 'ref-sheet sheet-chicago-body', 'aria-label': 'Chicago 17 body page with footnotes layout diagram' },
      marginFrame,
      h('div', { class: 'sheet-head-right' }, sheet.pageNumber),
      h('div', { class: 'sheet-inner sheet-chicago-body-inner' },
        h('div', { class: 'sheet-body double' }, sheet.paragraphs.map((p) => h('p', { class: 'indent-first' }, ...rich(p)))),
        h('div', { class: 'sheet-footnotes' },
          h('div', { class: 'sheet-footnote-rule', 'aria-hidden': 'true' }),
          sheet.footnotes.map((fn) => h('p', { class: 'sheet-footnote' }, ...rich(fn))))));
  }

  return h('div', { class: 'ref-sheet sheet-sources', 'aria-label': `${sheet.heading} page layout diagram` },
    marginFrame,
    h('div', { class: 'sheet-head-right' }, sheet.runningHead ?? sheet.pageNumber),
    h('div', { class: 'sheet-inner' },
      h('div', { class: `sheet-title ${sheet.boldHeading ? 'bold' : 'plain'}` }, sheet.heading),
      h('div', { class: `sheet-entries${sheet.singleSpacedEntries ? ' single-gap' : ' double'}` },
        sheet.entries.map((entry) => h('p', { class: 'indent-hanging' }, ...rich(entry))))));
}

async function copyCitation(segments, label) {
  await call('copyText', plainText(segments));
  toast(`Copied ${label}.`);
}

function sourceCard(item) {
  const entryClass = `ref-cite-text${item.hanging ? ' hanging' : ''}`;
  return h('article', { class: 'ref-card' },
    h('div', { class: 'ref-card-head' },
      h('h3', null, item.title),
      h('span', { class: 'ref-pill' }, item.placement)),
    h('div', { class: 'ref-cite-row' },
      h('div', { class: 'ref-cite-body' },
        h('span', { class: 'ref-cite-label' }, 'Template'),
        h('p', { class: `${entryClass} template` }, ...rich(item.template))),
      button('Copy', () => copyCitation(item.template, `${item.title} template`), {
        iconName: 'copy',
        title: `Copy ${item.title} template`,
      })),
    h('div', { class: 'ref-cite-row' },
      h('div', { class: 'ref-cite-body' },
        h('span', { class: 'ref-cite-label' }, 'Example'),
        h('p', { class: `${entryClass} example` }, ...rich(item.example))),
      button('Copy', () => copyCitation(item.example, `${item.title} example`), {
        iconName: 'copy',
        title: `Copy ${item.title} example`,
      })));
}

export async function referenceView([styleId = 'mla']) {
  const style = getCitationStyle(styleId);
  let activePageId = style.pages[0].id;

  const pageToggle = h('div', { class: 'ref-toggle', role: 'group', 'aria-label': 'Page layout view' });
  const stageSlot = h('div', { class: 'ref-stage-col' });
  const calloutSlot = h('div', { class: 'ref-callouts-wrap' });

  const renderMockup = () => {
    const activePage = style.pages.find((p) => p.id === activePageId) ?? style.pages[0];
    pageToggle.replaceChildren(...style.pages.map((p) => h('button', {
      type: 'button',
      class: `ref-toggle-btn${p.id === activePage.id ? ' on' : ''}`,
      'aria-pressed': String(p.id === activePage.id),
      onclick: () => {
        if (activePageId === p.id) return;
        activePageId = p.id;
        renderMockup();
      },
    }, p.label)));

    stageSlot.replaceChildren(
      h('div', { class: 'ref-stage' }, renderSheet(activePage)),
      h('p', { class: 'ref-caption muted' }, activePage.caption));

    calloutSlot.replaceChildren(
      h('h3', { class: 'ref-subhead' }, `On this page — ${activePage.label}`),
      h('ol', { class: 'ref-callouts' }, activePage.callouts.map((c) => h('li', null,
        h('span', { class: 'ref-tag', 'aria-hidden': 'true' }, c.tag),
        h('div', null, h('strong', null, c.title), h('p', null, c.text))))));
  };

  renderMockup();

  return h('div', { class: 'page reference-page' },
    h('header', { class: 'page-head' },
      h('div', null,
        h('h1', null, 'Reference'),
        h('p', { class: 'muted' }, 'Offline page-setup diagrams, formatting rules, and copyable citation templates.'))),
    tabs(CITATION_STYLES.map((s) => [s.id, s.label]), style.id, (id) => go(`reference/${id}`), 'Citation styles'),
    h('div', { class: 'tab-body ref-body' },
      h('section', { class: 'block ref-setup-block' },
        h('div', { class: 'ref-section-head' },
          h('div', null,
            h('h2', null, style.title),
            h('p', { class: 'muted' }, style.subtitle)),
          pageToggle),
        h('div', { class: 'ref-setup-grid' },
          stageSlot,
          h('div', { class: 'ref-notes-col' },
            calloutSlot,
            h('div', { class: 'ref-specs-card' },
              h('h3', { class: 'ref-subhead' }, 'Quick specs'),
              h('dl', { class: 'ref-specs' }, style.specs.flatMap((sp) => [
                h('dt', null, sp.label),
                h('dd', null, sp.value),
              ])))))),
      h('section', { class: 'block' },
        h('div', { class: 'ref-section-head' },
          h('div', null,
            h('h2', null, 'Citation templates & examples'),
            h('p', { class: 'muted' }, `Required italics are shown below. Copy puts clean text on your clipboard ready to paste into your ${style.sourcesTitle} or paper.`))),
        h('div', { class: 'ref-cards' }, style.sources.map(sourceCard))),
      h('section', { class: 'block' },
        h('h2', null, 'Quick author & date rules'),
        h('div', { class: 'ref-rules' }, style.quickRules.map((rule) => h('div', { class: 'ref-rule' },
          h('h3', null, rule.label),
          h('p', null, ...rich(rule.text))))))));
}
