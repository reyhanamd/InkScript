import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanEquationText,
  cleanInlineMarkdown,
  normalizeMathNotation,
} from './content-processor';
import {
  getVariantsForChar,
  selectContextualGlyphVariant,
} from './glyph-variation';
import {
  createLineMotorState,
  stepCharMotorState,
  stepWordMotorState,
} from './writing-rhythm';
import { createSeededRng } from './handwriting-renderer';
import {
  buildAssignmentBlocks,
  getPageGeometry,
  paginateBlocks,
  parseStructuredAnswer,
} from './page-fitting';
import {
  DEFAULT_ASSIGNMENT_SETTINGS,
  getHandwritingTemplate,
  getPaperTemplate,
} from './templates';
import {
  buildAssignmentPdfDocument,
  computePdfTextOverlayItems,
  toPdfSearchableText,
} from './pdf-export';
import { getPdfExportProfile } from './handwriting-realism';
import { AnswerItem, QuestionItem } from './types';

test('content-processor strips Markdown syntax and normalizes LaTeX math without altering numbers, dates, or identifiers', () => {
  assert.equal(
    cleanInlineMarkdown('**Inheritance** allows _multiple_ *subclasses* and `user_name` from [Oracle Docs](https://docs.oracle.com/javase/).'),
    'Inheritance allows multiple subclasses and user_name from Oracle Docs.'
  );
  assert.equal(
    cleanInlineMarkdown('> Remember: 18/11/2026 scored 98.5% with $x^2 + \\alpha \\le 10$.'),
    'Remember: 18/11/2026 scored 98.5% with x² + α ≤ 10.'
  );
  assert.equal(
    cleanInlineMarkdown('Complexity check: $T(n) = O(n^2) + \\alpha \\le 100$ and $$\\frac{a + b}{2} = \\sqrt{c}$$.'),
    'Complexity check: T(n) = O(n²) + α ≤ 100 and (a + b)/2 = √c.'
  );
  assert.equal(normalizeMathNotation('\\frac{a + b}{2} + \\sqrt{x}'), '(a + b)/2 + √x');
  assert.equal(cleanEquationText('$$E = mc^2 + \\Delta x_{i}$$'), 'E = mc² + Δ xᵢ');
  assert.equal(cleanInlineMarkdown('2 * 3 = 6 and var_one + var_two'), '2 * 3 = 6 and var_one + var_two');
});

test('contextual glyph variation supplies genuine distinct forms and avoids consecutive duplicate variants', () => {
  const targetLetters = ['a', 'e', 't', 's', 'r', 'h', 'g', 'l'];
  for (const ch of targetLetters) {
    const variants = getVariantsForChar(ch);
    assert.ok(variants.length >= 3, `Expected >= 3 variants for "${ch}"`);
    const widths = new Set(variants.map((v) => v.w.toFixed(2)));
    const endXs = new Set(variants.map((v) => v.ex[0].toFixed(2)));
    assert.ok(
      widths.size >= 2 || endXs.size >= 2,
      `Variants for "${ch}" should differ geometrically, not just tiny jitter`
    );
  }

  // Forward outgoing join on cursive 's'
  const sVariants = getVariantsForChar('s');
  assert.ok(sVariants.some((v) => v.ex[0] >= 0.4), 'Expected forward-exiting cursive s variant');

  // Double-letter disambiguation across repeated words
  const rng = createSeededRng(77);
  const lastByChar = new Map<string, number>();
  for (const word of ['class', 'multiple', 'inheritance', 'little', 'better']) {
    let prevChar = '';
    let prevIdx = -1;
    for (let i = 0; i < word.length; i++) {
      const ch = word[i];
      const sel = selectContextualGlyphVariant({
        ch,
        prevCh: prevChar,
        nextCh: word[i + 1],
        wordIndex: i,
        wordLength: word.length,
        joinStyle: 'cursive',
        bias: 1.25,
        writerVariantSeed: 3,
        lastVariantIdxByChar: lastByChar,
        rng,
      });
      if (ch === prevChar) {
        assert.notEqual(
          sel.variantIndex,
          prevIdx,
          `Double letter "${ch}${ch}" in "${word}" should never reuse identical glyph index`
        );
      }
      prevChar = ch;
      prevIdx = sel.variantIndex;
    }
  }
});

test('continuous writing rhythm motor state evolves smoothly with bounded finite offsets', () => {
  const rng = createSeededRng(19);
  const state = createLineMotorState(1.25, rng);
  const charBaselines: number[] = [];

  for (let w = 0; w < 10; w++) {
    const wordSnap = stepWordMotorState(state, {
      lineProgress: w / 10,
      baselineVariation: 0.9,
      slantDegrees: -4,
      penThickness: 1.0,
      inkVariation: true,
      bias: 1.25,
      rng,
    });
    let prevDelta = 0;
    for (let c = 0; c < 6; c++) {
      const charSnap = stepCharMotorState(wordSnap, {
        charIndex: c,
        wordLength: 6,
        progress: (w * 6 + c) / 60,
        lineSlopePx: 0.5,
        waveAmpPx: 0.45,
        linePhase: 0.8,
        foldDeflectY: 0,
        baselineVariation: 0.9,
        letterRotationRange: 1.5,
        isCursive: true,
        inkVariation: true,
        bias: 1.25,
        charWidthScale: 1.0,
        prevBaselineDeltaPx: prevDelta,
        rng,
      });
      prevDelta = charSnap.charBaselineYOffsetPx - wordSnap.wordBaselineOffsetPx;
      assert.ok(Number.isFinite(charSnap.charBaselineYOffsetPx));
      assert.ok(Math.abs(charSnap.charBaselineYOffsetPx) <= 8);
      assert.ok(charSnap.scaleX >= 0.82 && charSnap.scaleX <= 1.22);
      assert.ok(charSnap.scaleY >= 0.84 && charSnap.scaleY <= 1.2);
      charBaselines.push(charSnap.charBaselineYOffsetPx);
    }
  }

  // Smooth progression: average adjacent delta stays smaller than full baseline envelope
  let jumpSum = 0;
  for (let i = 1; i < charBaselines.length; i++) {
    jumpSum += Math.abs(charBaselines[i] - charBaselines[i - 1]);
  }
  const meanStep = jumpSum / (charBaselines.length - 1);
  assert.ok(meanStep < 1.2, `Expected smooth correlated baseline steps, got mean ${meanStep}`);
});

test('parseStructuredAnswer & paginateBlocks prevent orphan headings, preserve internal code spacing, and repeat table headers', () => {
  const template = getHandwritingTemplate('neat-blue-notes');
  const paper = getPaperTemplate('standard-ruled');
  const geom = getPageGeometry(DEFAULT_ASSIGNMENT_SETTINGS, paper, template);

  // Build filler that ends 1 line before page bottom, followed by a heading + short code block
  const fillerLines = Array.from(
    { length: geom.linesPerPage - 1 },
    (_, i) => `Line ${i + 1} explains inheritance in Java with vehicle and class examples.`
  ).join('\n\n');

  const md = `${fillerLines}

### Java Inheritance Example
\`\`\`java
class Vehicle {
    int   wheels = 4;
    void start() {
        System.out.println("Ready");
    }
}
\`\`\`

| Concept | Purpose |
| --- | --- |
${Array.from({ length: geom.linesPerPage + 4 }, (_, i) => `| Row ${i + 1} | Feature ${i + 1} |`).join('\n')}
`;

  const blocks = parseStructuredAnswer('q-test', md);
  const pages = paginateBlocks(blocks, geom, template);

  // Page 1 must NOT end with an orphaned heading
  const page1NonEmpty = pages[0].lines.filter((l) => l.text.trim().length > 0);
  const lastPage1Line = page1NonEmpty[page1NonEmpty.length - 1];
  assert.notEqual(
    lastPage1Line.blockType,
    'heading',
    'Heading must never be stranded at the bottom of a page'
  );
  assert.notEqual(
    lastPage1Line.blockType,
    'subheading',
    'Subheading must never be stranded at the bottom of a page'
  );

  // Short Java code block must stay intact on a single page & preserve internal multi-space indentation
  const allLines = pages.flatMap((p) => p.lines);
  const wheelsLine = allLines.find((l) => l.isCode && l.text.includes('wheels = 4'));
  assert.ok(wheelsLine, 'Expected wheels code line');
  assert.equal(wheelsLine.text, '    int   wheels = 4;');

  const codePages = pages.filter((p) => p.lines.some((l) => l.isCode));
  assert.equal(codePages.length, 1, 'Expected short 6-line Java code block to stay intact on 1 page');

  // Multi-page table must repeat its header row on the continuation page
  const tablePages = pages.filter((p) => p.lines.some((l) => l.tableRow));
  assert.ok(tablePages.length >= 2, 'Expected long table to span >= 2 pages');
  const firstTableLineOnSecondTablePage = tablePages[1].lines.find((l) => l.tableRow);
  assert.ok(
    firstTableLineOnSecondTablePage?.isTableHeader &&
      firstTableLineOnSecondTablePage.tableRow?.[0] === 'Concept',
    'Expected table header row to repeat cleanly on continuation page'
  );
});

test('high-res PDF export embeds invisible selectable text layer aligned with page lines', () => {
  const template = getHandwritingTemplate('fine-cursive-assignment');
  const paper = getPaperTemplate('standard-ruled');
  const settings = {
    ...DEFAULT_ASSIGNMENT_SETTINGS,
    headerTitle: 'Java Inheritance Assignment',
    showHeader: true,
    pdfFormationMode: 'standard' as const,
  };

  const pdfProfile = getPdfExportProfile(settings);
  assert.ok(pdfProfile.scale >= 2.5, `Expected print-ready PDF scale >= 2.5, got ${pdfProfile.scale}`);
  assert.ok(pdfProfile.jpegQuality >= 0.94);

  const questions: QuestionItem[] = [
    { id: 'q-1', number: '1', text: 'Explain multiple inheritance in Java.', selected: true, subquestions: [] },
  ];
  const answers: Record<string, AnswerItem> = {
    'q-1': {
      questionId: 'q-1',
      content: 'Java achieves multiple inheritance of type through interfaces and clean class hierarchies.\n\n$$Area = \\pi r^2$$',
      wordCount: 16,
      estimatedPages: 1,
      editedByUser: false,
      generatedAt: '2026-12-04',
    },
  };

  const geom = getPageGeometry(settings, paper, template);
  const blocks = buildAssignmentBlocks(questions, answers, template.formattingPreset);
  const pages = paginateBlocks(blocks, geom, template);

  const overlay = computePdfTextOverlayItems(pages[0], pages.length, geom, template, paper, settings);
  assert.ok(overlay.some((item) => item.text.includes('Java Inheritance Assignment')));
  assert.ok(overlay.some((item) => item.text.includes('multiple inheritance')));
  assert.ok(
    overlay.every(
      (item) =>
        item.xMm >= 0 &&
        item.xMm <= geom.widthMm &&
        item.yMm >= 0 &&
        item.yMm <= geom.heightMm
    )
  );
  assert.equal(toPdfSearchableText('Area = π r² • → ≤'), 'Area = pi r^2 * -> <=');

  const doc = buildAssignmentPdfDocument(
    settings.headerTitle,
    [null],
    pages,
    geom,
    template,
    paper,
    settings,
    { compress: false }
  );
  const rawPdf = doc.output();
  assert.ok(rawPdf.includes('3 Tr'), 'Expected PDF invisible text rendering operator (3 Tr)');
  assert.ok(rawPdf.includes('multiple inheritance'), 'Expected searchable text string in PDF stream');
});
