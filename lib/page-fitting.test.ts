import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAssignmentBlocks,
  evaluatePageFit,
  getPageGeometry,
  paginateBlocks,
  parseStructuredAnswer,
} from './page-fitting';
import {
  DEFAULT_ASSIGNMENT_SETTINGS,
  getHandwritingTemplate,
  getPaperTemplate,
  SAMPLE_PREWRITTEN_ANSWERS,
} from './templates';
import { QuestionItem, AnswerItem } from './types';

test('parseStructuredAnswer detects headings, bullets, code blocks, equations, and tables', () => {
  const md = `### Overview
Arrays store items contiguously.

- Fast indexing
- Cache friendly

\`\`\`ts
const x = arr[0];
\`\`\`

$$Address = Base + i * Size$$

| Metric | Value |
| --- | --- |
| Access | O(1) |
`;
  const blocks = parseStructuredAnswer('q-1', md);
  assert.ok(blocks.some((b) => b.type === 'subheading' && b.text === 'Overview'));
  assert.ok(blocks.some((b) => b.type === 'bullet' && b.text === 'Fast indexing'));
  assert.ok(blocks.some((b) => b.type === 'code' && b.text.includes('const x = arr[0]')));
  assert.ok(blocks.some((b) => b.type === 'equation' && b.text.includes('Address = Base')));
  assert.ok(blocks.some((b) => b.type === 'table' && b.rows?.length === 2));
});

test('evaluatePageFit reports optimal in auto mode and flags impossible constraints honestly', () => {
  const template = getHandwritingTemplate('neat-student');
  const paper = getPaperTemplate('standard-ruled');
  const questions: QuestionItem[] = [
    { id: 'q-1', number: '1', text: 'Stack vs Queue', selected: true, subquestions: [] },
    { id: 'q-2', number: '2', text: 'Arrays', selected: true, subquestions: [] },
    { id: 'q-3', number: '3', text: 'Binary Search', selected: true, subquestions: [] },
  ];
  const answers: Record<string, AnswerItem> = {
    'q-1': { questionId: 'q-1', content: SAMPLE_PREWRITTEN_ANSWERS['q-1'], wordCount: 110, estimatedPages: 1, editedByUser: false, generatedAt: '2026-01-01' },
    'q-2': { questionId: 'q-2', content: SAMPLE_PREWRITTEN_ANSWERS['q-2'], wordCount: 100, estimatedPages: 1, editedByUser: false, generatedAt: '2026-01-01' },
    'q-3': { questionId: 'q-3', content: SAMPLE_PREWRITTEN_ANSWERS['q-3'], wordCount: 130, estimatedPages: 1, editedByUser: false, generatedAt: '2026-01-01' },
  };
  const blocks = buildAssignmentBlocks(questions, answers);

  const autoEval = evaluatePageFit(blocks, template, paper, {
    ...DEFAULT_ASSIGNMENT_SETTINGS,
    pageCountMode: 'auto',
  });
  assert.equal(autoEval.result.fits, true);
  assert.ok(autoEval.pages.length >= 2);

  // Impossible exact target (forcing 2+ pages of content into 1 page)
  const impossibleEval = evaluatePageFit(blocks, template, paper, {
    ...DEFAULT_ASSIGNMENT_SETTINGS,
    pageCountMode: 'exact',
    targetPageCount: 1,
  });
  assert.equal(impossibleEval.result.fits, false);
  assert.equal(impossibleEval.result.status, 'impossible');
  assert.ok(impossibleEval.result.suggestions.length >= 2);

  // Exact match to natural page count
  const exactMatch = evaluatePageFit(blocks, template, paper, {
    ...DEFAULT_ASSIGNMENT_SETTINGS,
    pageCountMode: 'exact',
    targetPageCount: autoEval.pages.length,
  });
  assert.equal(exactMatch.result.fits, true);
  assert.equal(exactMatch.pages.length, autoEval.pages.length);
});

test('getPageGeometry respects A4 vs Letter dimensions', () => {
  const template = getHandwritingTemplate('neat-student');
  const paper = getPaperTemplate('standard-ruled');
  const a4 = getPageGeometry({ ...DEFAULT_ASSIGNMENT_SETTINGS, pageSize: 'A4' }, paper, template);
  const letter = getPageGeometry({ ...DEFAULT_ASSIGNMENT_SETTINGS, pageSize: 'Letter' }, paper, template);
  assert.equal(a4.widthMm, 210);
  assert.equal(a4.heightMm, 297);
  assert.equal(letter.widthMm, 215.9);
  assert.equal(letter.heightMm, 279.4);
  assert.ok(paginateBlocks([], a4, template).length === 1);
});

test('paginateBlocks wraps long prose to fill full line width instead of stopping early', () => {
  const template = getHandwritingTemplate('neat-student');
  const paper = getPaperTemplate('standard-ruled');
  const geom = getPageGeometry(DEFAULT_ASSIGNMENT_SETTINGS, paper, template);
  const longPara =
    'Operating systems manage processor scheduling, virtual memory allocation, filesystem indexing, and device interrupts so multiple user processes share hardware resources safely and efficiently across workloads.';
  const pages = paginateBlocks(
    [{ type: 'paragraph', questionId: 'q-1', text: longPara }],
    geom,
    template
  );
  const firstLine = pages[0].lines[0].text;
  assert.ok(
    firstLine.length >= 70,
    `Expected wrapped line to cover full width (>=70 chars), got ${firstLine.length}: "${firstLine}"`
  );
});

test('getPageGeometry keeps upper and lower page margins compact and realistic', () => {
  const template = getHandwritingTemplate('neat-student');
  const paper = getPaperTemplate('standard-ruled');
  const geom = getPageGeometry(DEFAULT_ASSIGNMENT_SETTINGS, paper, template);
  const topReserved = geom.marginTopPx + geom.headerPx;
  const bottomReserved = geom.marginBottomPx + geom.footerPx;

  assert.ok(
    topReserved <= 86,
    `Expected compact top margin+header (<=86px), got ${topReserved}px`
  );
  assert.ok(
    bottomReserved <= 76,
    `Expected compact bottom margin+footer (<=76px), got ${bottomReserved}px`
  );
  assert.ok(geom.linesPerPage >= 33, `Expected >=33 lines/page on A4, got ${geom.linesPerPage}`);

  const tightGeom = getPageGeometry(
    {
      ...DEFAULT_ASSIGNMENT_SETTINGS,
      margins: { top: 4, right: 12, bottom: 4, left: 18 },
      showHeader: false,
      pageNumberPosition: 'none',
    },
    paper,
    template
  );
  assert.ok(tightGeom.marginTopPx < 20);
  assert.ok(tightGeom.marginBottomPx < 20);
});

test('buildAssignmentBlocks and paginateBlocks apply margin Q/Ans labels, cyan highlights, circled numbers, arrows, and preserve code indentation', () => {
  const template = getHandwritingTemplate('neat-blue-notes');
  const paper = getHandwritingTemplate('neat-blue-notes')
    ? getPaperTemplate('slightly-gray-ruled')
    : getPaperTemplate('standard-ruled');

  const questions: QuestionItem[] = [
    { id: 'q-1', number: '1', text: 'Explain OOP inheritance.', selected: true, subquestions: [] },
  ];
  const answers: Record<string, AnswerItem> = {
    'q-1': {
      questionId: 'q-1',
      content: `### Fundamentals of Inheritance
-> Key benefits:
1. Single Inheritance - One class inherits from one parent.
\`\`\`java
class Animal {
    void eat() { }
}
\`\`\``,
      wordCount: 25,
      estimatedPages: 1,
      editedByUser: false,
      generatedAt: '2026-12-02',
    },
  };

  const blocks = buildAssignmentBlocks(questions, answers, template.formattingPreset);
  assert.equal(blocks[0].marginMarker, 'Q1.');
  assert.equal(blocks[0].text, 'Explain OOP inheritance.');
  assert.equal(blocks[1].marginMarker, 'Ans.');
  assert.equal(blocks[1].highlightColor, 'cyan');
  assert.equal(blocks[2].marker, '→');
  assert.equal(blocks[3].isCircledNumber, true);
  assert.equal(blocks[3].underlinePrefix, 'Single Inheritance');

  const geom = getPageGeometry(DEFAULT_ASSIGNMENT_SETTINGS, paper, template);
  const pages = paginateBlocks(blocks, geom, template);
  const codeLine = pages[0].lines.find(
    (l) => l.isCode && l.text.includes('void eat()')
  );
  assert.ok(codeLine, 'Expected indented code line in paginated output');
  assert.ok(
    codeLine.text.startsWith('    void eat()'),
    `Expected leading 4-space indentation to stay preserved, got "${codeLine.text}"`
  );
});
