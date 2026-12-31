export const CITATION_STYLES = [
  {
    id: 'mla',
    label: 'MLA 9',
    title: 'MLA 9th Edition',
    subtitle: 'Humanities, literature, and liberal arts papers.',
    sourcesTitle: 'Works Cited',
    specs: [
      { label: 'Margins', value: '1 in on all sides' },
      { label: 'Font', value: '12 pt legible serif or sans (e.g., Times New Roman)' },
      { label: 'Line spacing', value: 'Double-spaced throughout; no extra space between paragraphs' },
      { label: 'Header & page #', value: 'Top-right running head (Last Name 1) starting on page 1' },
      { label: 'Indentation', value: '0.5 in first-line body indent; 0.5 in hanging indent on Works Cited' },
      { label: 'Source order', value: 'Alphabetical by first word (ignore A, An, The)' },
    ],
    pages: [
      {
        id: 'paper',
        label: 'First page',
        kind: 'mla-paper',
        caption: 'No separate title page — header and title sit at the top of page 1.',
        callouts: [
          { tag: '1', title: 'Top-right running head', text: 'Your last name and page number, 0.5 in from the top right margin, with no comma.' },
          { tag: '2', title: '4-line top-left header', text: 'Student name, instructor, course, and date (Day Month Year) — page 1 only.' },
          { tag: '3', title: 'Centered plain title', text: 'Title Case, centered on the next line. No bold, italics, underline, or extra blank lines.' },
          { tag: '4', title: 'Double-spaced body', text: 'Indent the first line of every paragraph 0.5 in. Cite author and page in parentheses.' },
        ],
        sheet: {
          runningHead: 'Rivera 1',
          headerLines: ['Jordan Rivera', 'Professor Maya Patel', 'ENGL 102', '14 October 2026'],
          title: 'Urban Canopies and Summer Heat in Mid-Size Cities',
          paragraphs: [
            [
              'Across mid-size cities, neighborhood tree cover varies sharply from block to block, creating measurable microclimates during late summer afternoons. Field readings along shaded residential streets consistently record surface temperatures several degrees below adjacent unshaded corridors (Chen 42).',
            ],
            [
              'Municipal planting initiatives succeed most reliably when planners pair drought-tolerant species with wider sidewalk beds. Long-term monitoring also shows that steady early maintenance raises five-year survival rates across commercial streets (Patel 49).',
            ],
          ],
        },
      },
      {
        id: 'sources',
        label: 'Works Cited',
        kind: 'mla-sources',
        caption: 'Starts on a new page at the end of the paper with the running head continuing.',
        callouts: [
          { tag: '1', title: 'Continuing header', text: 'Keep the same top-right running head with the next consecutive page number.' },
          { tag: '2', title: 'Plain centered heading', text: 'Center "Works Cited" at the top in regular text — not bold, underlined, or larger.' },
          { tag: '3', title: 'Alphabetical order', text: 'Sort entries A to Z by the author’s last name, or by title when no author is listed.' },
          { tag: '4', title: '0.5 in hanging indent', text: 'First line sits flush left; every wrapped line beneath it is indented 0.5 in, double-spaced.' },
        ],
        sheet: {
          runningHead: 'Rivera 5',
          heading: 'Works Cited',
          boldHeading: false,
          entries: [
            ['Alvarez, Elena. "How Urban Tree Canopies Cool City Blocks." ', { i: 'City Climate Watch' }, ', 18 June 2025, www.cityclimatewatch.org/urban-tree-canopies.'],
            ['Chen, Marcus. ', { i: 'Designing Cooler Cities: Shade, Water, and Street Life' }, '. Beacon Press, 2024.'],
            ['Patel, Nadia. "Canopy Density and Pedestrian Comfort in Summer." ', { i: 'Journal of Urban Ecology' }, ', vol. 12, no. 3, 2025, pp. 41–58. https://doi.org/10.1093/jue/juaf014.'],
          ],
        },
      },
    ],
    sources: [
      {
        id: 'website',
        title: 'Website / Web Page',
        placement: 'Works Cited',
        hanging: true,
        template: ['Last, First. "Page Title." ', { i: 'Website Name' }, ', Day Month Year, URL.'],
        example: ['Alvarez, Elena. "How Urban Tree Canopies Cool City Blocks." ', { i: 'City Climate Watch' }, ', 18 June 2025, www.cityclimatewatch.org/urban-tree-canopies.'],
      },
      {
        id: 'book',
        title: 'Book (Single Author)',
        placement: 'Works Cited',
        hanging: true,
        template: ['Last, First. ', { i: 'Book Title' }, '. Publisher, Year.'],
        example: ['Chen, Marcus. ', { i: 'Designing Cooler Cities: Shade, Water, and Street Life' }, '. Beacon Press, 2024.'],
      },
      {
        id: 'journal',
        title: 'Journal Article (with DOI)',
        placement: 'Works Cited',
        hanging: true,
        template: ['Last, First. "Article Title." ', { i: 'Journal Title' }, ', vol. #, no. #, Year, pp. #–#. https://doi.org/xxxx.'],
        example: ['Patel, Nadia. "Canopy Density and Pedestrian Comfort in Summer." ', { i: 'Journal of Urban Ecology' }, ', vol. 12, no. 3, 2025, pp. 41–58. https://doi.org/10.1093/jue/juaf014.'],
      },
      {
        id: 'video',
        title: 'Online Video',
        placement: 'Works Cited',
        hanging: true,
        template: ['"Video Title." ', { i: 'Platform Name' }, ', uploaded by Channel Name, Day Month Year, URL.'],
        example: ['"Measuring Microclimates on a College Campus." ', { i: 'YouTube' }, ', uploaded by Field Ecology Lab, 9 Sept. 2025, www.youtube.com/watch?v=example123.'],
      },
      {
        id: 'in-text',
        title: 'In-Text Citation',
        placement: 'Body paragraph',
        hanging: false,
        template: ['(Last Page)  or  Last explains that ... (Page).'],
        example: ['Shaded streets recorded lower surface heat throughout the afternoon (Chen 42).'],
      },
    ],
    quickRules: [
      { id: 'two-authors', label: '2 authors', text: ['List both with "and": ', { code: 'Chen, Marcus, and Nadia Patel.' }, ' In-text: ', { code: '(Chen and Patel 42)' }, '.'] },
      { id: 'three-plus', label: '3+ authors', text: ['Use first author plus "et al.": ', { code: 'Chen, Marcus, et al.' }, ' In-text: ', { code: '(Chen et al. 42)' }, '.'] },
      { id: 'no-author', label: 'No author', text: ['Start Works Cited with the title. In-text uses a shortened title: ', { code: '("How Urban Tree" 3)' }, '.'] },
      { id: 'no-date', label: 'No date', text: ['Omit the publication date; optionally end with an access date: ', { code: 'Accessed 14 Oct. 2026.' }] },
    ],
  },
  {
    id: 'apa',
    label: 'APA 7',
    title: 'APA 7th Edition (Student Paper)',
    subtitle: 'Psychology, education, nursing, and social science papers.',
    sourcesTitle: 'References',
    specs: [
      { label: 'Margins', value: '1 in on all sides' },
      { label: 'Font', value: '12 pt Times New Roman, 11 pt Calibri/Arial/Georgia, or 10 pt Lucida Sans' },
      { label: 'Line spacing', value: 'Double-spaced throughout (title page, body, and References)' },
      { label: 'Header & page #', value: 'Top-right page number (1) starting on title page; no running head for student papers' },
      { label: 'Indentation', value: '0.5 in first-line body indent; 0.5 in hanging indent on References' },
      { label: 'Source order', value: 'Alphabetical by first author’s surname; sentence case for work titles' },
    ],
    pages: [
      {
        id: 'paper',
        label: 'Title page',
        kind: 'apa-title',
        caption: 'Student papers start with a dedicated centered title page numbered 1.',
        callouts: [
          { tag: '1', title: 'Page number only', text: 'Place page number 1 in the top-right header. Student papers do not need a running head.' },
          { tag: '2', title: 'Centered bold title', text: 'Set the title 3–4 double-spaced lines below the top margin in bold Title Case.' },
          { tag: '3', title: 'Author & affiliation', text: 'Leave one blank double-spaced line after the title, then center your name and department/school.' },
          { tag: '4', title: 'Course details', text: 'List course number and name, instructor name, and due date (Month Day, Year) on separate lines.' },
        ],
        sheet: {
          pageNumber: '1',
          title: 'Urban Canopies and Summer Heat in Mid-Size Cities',
          meta: [
            'Jordan Rivera',
            'Department of Environmental Studies, State University',
            'ENVS 210: Urban Ecology',
            'Dr. Maya Patel',
            'October 14, 2026',
          ],
        },
      },
      {
        id: 'sources',
        label: 'References',
        kind: 'apa-sources',
        caption: 'Starts on a new page with a bold centered heading and sentence-case titles.',
        callouts: [
          { tag: '1', title: 'Top-right page number', text: 'Continue page numbering flush right in the header.' },
          { tag: '2', title: 'Bold centered heading', text: 'Center "References" on the first line in bold text.' },
          { tag: '3', title: 'Sentence-case titles', text: 'Capitalize only the first word, proper nouns, and the word after a colon in article and book titles.' },
          { tag: '4', title: '0.5 in hanging indent', text: 'Use a 0.5 in hanging indent, double spacing, and full https://doi.org/ links.' },
        ],
        sheet: {
          pageNumber: '6',
          heading: 'References',
          boldHeading: true,
          entries: [
            ['Alvarez, E. (2025, June 18). ', { i: 'How urban tree canopies cool city blocks' }, '. City Climate Watch. https://www.cityclimatewatch.org/urban-tree-canopies'],
            ['Chen, M. (2024). ', { i: 'Designing cooler cities: Shade, water, and street life' }, '. Beacon Press.'],
            ['Patel, N. (2025). Canopy density and pedestrian comfort in summer. ', { i: 'Journal of Urban Ecology' }, ', ', { i: '12' }, '(3), 41–58. https://doi.org/10.1093/jue/juaf014'],
          ],
        },
      },
    ],
    sources: [
      {
        id: 'website',
        title: 'Website / Web Page',
        placement: 'References',
        hanging: true,
        template: ['Last, F. M. (Year, Month Day). ', { i: 'Page title in sentence case' }, '. Site Name. https://...'],
        example: ['Alvarez, E. (2025, June 18). ', { i: 'How urban tree canopies cool city blocks' }, '. City Climate Watch. https://www.cityclimatewatch.org/urban-tree-canopies'],
      },
      {
        id: 'book',
        title: 'Book (Single Author)',
        placement: 'References',
        hanging: true,
        template: ['Last, F. M. (Year). ', { i: 'Book title in sentence case' }, '. Publisher.'],
        example: ['Chen, M. (2024). ', { i: 'Designing cooler cities: Shade, water, and street life' }, '. Beacon Press.'],
      },
      {
        id: 'journal',
        title: 'Journal Article (with DOI)',
        placement: 'References',
        hanging: true,
        template: ['Last, F. M. (Year). Article title in sentence case. ', { i: 'Journal Title' }, ', ', { i: 'Volume' }, '(Issue), pp–pp. https://doi.org/xxxx'],
        example: ['Patel, N. (2025). Canopy density and pedestrian comfort in summer. ', { i: 'Journal of Urban Ecology' }, ', ', { i: '12' }, '(3), 41–58. https://doi.org/10.1093/jue/juaf014'],
      },
      {
        id: 'video',
        title: 'Online Video',
        placement: 'References',
        hanging: true,
        template: ['Channel Name. (Year, Month Day). ', { i: 'Video title in sentence case' }, ' [Video]. Platform Name. https://...'],
        example: ['Field Ecology Lab. (2025, September 9). ', { i: 'Measuring microclimates on a college campus' }, ' [Video]. YouTube. https://www.youtube.com/watch?v=example123'],
      },
      {
        id: 'in-text',
        title: 'In-Text Citation',
        placement: 'Body paragraph',
        hanging: false,
        template: ['(Last, Year)  or  (Last, Year, p. #)  |  Narrative: Last (Year) ...'],
        example: ['Shaded streets showed lower afternoon surface heat (Chen, 2024, p. 42).'],
      },
    ],
    quickRules: [
      { id: 'two-authors', label: '2 authors', text: ['Use "&" in parentheses and References, "and" in prose: ', { code: '(Chen & Patel, 2025)' }, ' vs. ', { code: 'Chen and Patel (2025)' }, '.'] },
      { id: 'three-plus', label: '3+ authors', text: ['Use "et al." from the very first in-text citation: ', { code: '(Chen et al., 2025)' }, '. List up to 20 authors in References.'] },
      { id: 'no-author', label: 'No author', text: ['Start with the title. In-text uses a shortened title and year: ', { code: '("How Urban Tree Canopies," 2025)' }, '.'] },
      { id: 'no-date', label: 'No date', text: ['Use "n.d." in place of the year in both places: ', { code: '(Alvarez, n.d.)' }, ' and ', { code: 'Alvarez, E. (n.d.).' }] },
    ],
  },
  {
    id: 'chicago',
    label: 'Chicago 17 (Notes & Bib)',
    title: 'Chicago 17th Edition (Notes & Bibliography)',
    subtitle: 'History, art history, and humanities research papers.',
    sourcesTitle: 'Bibliography',
    specs: [
      { label: 'Margins', value: '1 in on all sides' },
      { label: 'Font', value: '12 pt legible serif (e.g., Times New Roman); 10 pt for footnotes' },
      { label: 'Line spacing', value: 'Double-spaced body; single-spaced footnotes and bibliography with a blank line between entries' },
      { label: 'Header & page #', value: 'No page number on title page; top-right page 1 starts on first body page' },
      { label: 'Indentation', value: '0.5 in first-line indent for paragraphs and footnotes; 0.5 in hanging indent for Bibliography' },
      { label: 'Source order', value: 'Alphabetical by author’s surname; footnotes numbered consecutively' },
    ],
    pages: [
      {
        id: 'title',
        label: 'Title page',
        kind: 'chicago-title',
        caption: 'Unnumbered title page with the title ~1/3 down and student details near the bottom.',
        callouts: [
          { tag: '1', title: 'No page number', text: 'Leave the title page unnumbered and do not count it — body text begins on page 1.' },
          { tag: '2', title: 'Title about 1/3 down', text: 'Center the paper title in Title Case roughly one-third of the way down the page.' },
          { tag: '3', title: 'Details near bottom', text: 'Place your name, course title, and date centered together in the lower third of the page.' },
          { tag: '4', title: '1 in margins', text: 'Keep uniform 1 in margins and the same font throughout the title page and paper.' },
        ],
        sheet: {
          title: 'Urban Canopies and Summer Heat in Mid-Size Cities',
          meta: [
            'Jordan Rivera',
            'HIST 240: Modern Urban Landscapes',
            'October 14, 2026',
          ],
        },
      },
      {
        id: 'body',
        label: 'Body & footnotes',
        kind: 'chicago-body',
        caption: 'Body text starts on page 1 with superscript callouts tied to bottom footnotes.',
        callouts: [
          { tag: '1', title: 'Page 1 top-right', text: 'Begin Arabic page numbering (1) flush right in the top header of the first body page.' },
          { tag: '2', title: 'Superscript callouts', text: 'Place superscript footnote numbers after the closing punctuation of the sentence or clause.' },
          { tag: '3', title: 'Separator rule', text: 'A short horizontal line separates body text from the footnotes at the bottom of the page.' },
          { tag: '4', title: 'Indented footnotes', text: 'Indent each footnote’s first line 0.5 in, single-spaced, using full note first and short note later.' },
        ],
        sheet: {
          pageNumber: '1',
          paragraphs: [
            [
              'Across mid-size cities, neighborhood tree cover varies sharply from block to block, creating distinct microclimates during summer afternoons. Field readings along shaded residential streets record lower surface heat than open asphalt corridors.',
              { sup: '1' },
            ],
            [
              'Early municipal watering programs also improved five-year survival rates along busy commercial blocks.',
              { sup: '2' },
              ' Subsequent measurements confirmed the same cooling effect across neighboring districts.',
              { sup: '3' },
            ],
          ],
          footnotes: [
            ['1. Marcus Chen, ', { i: 'Designing Cooler Cities: Shade, Water, and Street Life' }, ' (Boston: Beacon Press, 2024), 42.'],
            ['2. Nadia Patel, "Canopy Density and Pedestrian Comfort in Summer," ', { i: 'Journal of Urban Ecology' }, ' 12, no. 3 (2025): 49.'],
            ['3. Chen, ', { i: 'Designing Cooler Cities' }, ', 57.'],
          ],
        },
      },
      {
        id: 'sources',
        label: 'Bibliography',
        kind: 'chicago-sources',
        caption: 'Starts on a new page; entries are single-spaced with a blank line between each.',
        callouts: [
          { tag: '1', title: 'Continuing page #', text: 'Continue top-right page numbering from the end of the body text.' },
          { tag: '2', title: 'Centered heading', text: 'Center "Bibliography" at the top of the page in regular text, followed by two blank lines.' },
          { tag: '3', title: 'Alphabetical order', text: 'Sort entries A to Z by the author’s last name (Last, First — inverted unlike footnotes).' },
          { tag: '4', title: '0.5 in hanging indent', text: 'Single-space within each entry, indent lines 2+ by 0.5 in, and add a blank line between entries.' },
        ],
        sheet: {
          pageNumber: '7',
          heading: 'Bibliography',
          boldHeading: false,
          singleSpacedEntries: true,
          entries: [
            ['Alvarez, Elena. "How Urban Tree Canopies Cool City Blocks." City Climate Watch. June 18, 2025. https://www.cityclimatewatch.org/urban-tree-canopies.'],
            ['Chen, Marcus. ', { i: 'Designing Cooler Cities: Shade, Water, and Street Life' }, '. Boston: Beacon Press, 2024.'],
            ['Patel, Nadia. "Canopy Density and Pedestrian Comfort in Summer." ', { i: 'Journal of Urban Ecology' }, ' 12, no. 3 (2025): 41–58. https://doi.org/10.1093/jue/juaf014.'],
          ],
        },
      },
    ],
    sources: [
      {
        id: 'website',
        title: 'Website / Web Page',
        placement: 'Bibliography',
        hanging: true,
        template: ['Last, First. "Page Title." Website Name. Month Day, Year. https://....'],
        example: ['Alvarez, Elena. "How Urban Tree Canopies Cool City Blocks." City Climate Watch. June 18, 2025. https://www.cityclimatewatch.org/urban-tree-canopies.'],
      },
      {
        id: 'book',
        title: 'Book (Single Author)',
        placement: 'Bibliography',
        hanging: true,
        template: ['Last, First. ', { i: 'Book Title' }, '. Place of Publication: Publisher, Year.'],
        example: ['Chen, Marcus. ', { i: 'Designing Cooler Cities: Shade, Water, and Street Life' }, '. Boston: Beacon Press, 2024.'],
      },
      {
        id: 'journal',
        title: 'Journal Article (with DOI)',
        placement: 'Bibliography',
        hanging: true,
        template: ['Last, First. "Article Title." ', { i: 'Journal Title' }, ' Volume, no. Issue (Year): pp–pp. https://doi.org/xxxx.'],
        example: ['Patel, Nadia. "Canopy Density and Pedestrian Comfort in Summer." ', { i: 'Journal of Urban Ecology' }, ' 12, no. 3 (2025): 41–58. https://doi.org/10.1093/jue/juaf014.'],
      },
      {
        id: 'video',
        title: 'Online Video',
        placement: 'Bibliography',
        hanging: true,
        template: ['Creator or Channel. "Video Title." Platform Name video, Length. Month Day, Year. https://....'],
        example: ['Field Ecology Lab. "Measuring Microclimates on a College Campus." YouTube video, 11:24. September 9, 2025. https://www.youtube.com/watch?v=example123.'],
      },
      {
        id: 'in-text',
        title: 'Footnote & Short Note',
        placement: 'Bottom of body page',
        hanging: false,
        template: [
          '1. First Last, ', { i: 'Book Title' }, ' (Place: Publisher, Year), page.',
          { br: true },
          '2. Last, ', { i: 'Short Title' }, ', page.',
        ],
        example: [
          '1. Marcus Chen, ', { i: 'Designing Cooler Cities: Shade, Water, and Street Life' }, ' (Boston: Beacon Press, 2024), 42.',
          { br: true },
          '2. Chen, ', { i: 'Designing Cooler Cities' }, ', 57.',
        ],
      },
    ],
    quickRules: [
      { id: 'two-authors', label: '2 authors', text: ['Note: ', { code: 'Marcus Chen and Nadia Patel' }, '. Bibliography: ', { code: 'Chen, Marcus, and Nadia Patel.' }] },
      { id: 'three-plus', label: '3+ authors', text: ['For 4+ authors in notes, use first author + "et al." (list all 3 for 3 authors). Bibliography lists up to 10 authors.'] },
      { id: 'no-author', label: 'No author', text: ['Start both footnote and bibliography with the title; alphabetize by the first significant word (ignore A, An, The).'] },
      { id: 'no-date', label: 'No date', text: ['Use ', { code: 'n.d.' }, ' in place of the year, or include ', { code: 'Accessed Month Day, Year' }, ' for undated web pages.'] },
    ],
  },
];

export const CITATION_STYLE_MAP = Object.fromEntries(CITATION_STYLES.map((s) => [s.id, s]));
export const DEFAULT_CITATION_STYLE = CITATION_STYLES[0].id;

export function getCitationStyle(id) {
  return Object.hasOwn(CITATION_STYLE_MAP, id) ? CITATION_STYLE_MAP[id] : CITATION_STYLE_MAP[DEFAULT_CITATION_STYLE];
}

export function plainText(segments) {
  if (typeof segments === 'string') return segments;
  return segments.map((seg) => {
    if (typeof seg === 'string') return seg;
    if (seg.br) return '\n';
    return seg.i ?? seg.b ?? seg.sup ?? seg.code ?? '';
  }).join('');
}
