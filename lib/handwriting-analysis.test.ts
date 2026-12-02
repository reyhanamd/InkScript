import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveStyleAnalysis,
  resolveFormattingPreset,
} from './handwriting-analysis';
import {
  DEFAULT_ASSIGNMENT_SETTINGS,
  HANDWRITING_TEMPLATES,
  PAPER_TEMPLATES,
  getHandwritingTemplate,
} from './templates';

test('reference-inspired handwriting presets exist with complete 15-metric style analysis', () => {
  const requiredIds = [
    'fine-cursive-assignment',
    'spacious-student',
    'neat-blue-notes',
  ];

  for (const id of requiredIds) {
    const tpl = HANDWRITING_TEMPLATES.find((t) => t.id === id);
    assert.ok(tpl, `Expected reference preset ${id}`);
    assert.equal(tpl.referenceInspired, true);
    const analysis = deriveStyleAnalysis(tpl);

    const keys: (keyof typeof analysis)[] = [
      'letterSlant',
      'letterHeight',
      'characterWidth',
      'wordSpacing',
      'characterSpacing',
      'lineSpacing',
      'baselineConsistency',
      'strokeThickness',
      'penColor',
      'letterConnections',
      'caseDistinction',
      'naturalIrregularities',
      'paragraphDensity',
      'headingAppearance',
      'overallNeatness',
    ];
    for (const key of keys) {
      assert.ok(
        typeof analysis[key] === 'string' && analysis[key].trim().length > 3,
        `Missing analysis attribute ${key} on ${id}`
      );
    }
  }
});

test('all six reference notebook paper presets are present and print-friendly by default', () => {
  const requiredPaperIds = [
    'cream-notebook',
    'standard-ruled',
    'slightly-gray-ruled',
    'light-blue-ruled',
    'assignment-sheet',
    'practical-notebook',
  ];

  for (const id of requiredPaperIds) {
    const paper = PAPER_TEMPLATES.find((p) => p.id === id);
    assert.ok(paper, `Missing required paper preset ${id}`);
    assert.ok((paper.grainIntensity ?? 1.0) <= 1.0, `Paper ${id} should keep grain subtle`);
  }

  const uniSheet = PAPER_TEMPLATES.find((p) => p.id === 'assignment-sheet');
  assert.equal(uniSheet?.hasTopicDateBox, true);
  assert.equal(uniSheet?.doubleMarginLine, true);

  const graySheet = PAPER_TEMPLATES.find((p) => p.id === 'slightly-gray-ruled');
  assert.equal(graySheet?.hasTopRightPageBox, true);
  assert.equal(graySheet?.doubleMarginLine, true);
  assert.equal(DEFAULT_ASSIGNMENT_SETTINGS.paperWear, 'clean');
  assert.equal(DEFAULT_ASSIGNMENT_SETTINGS.studentName, '');
  assert.equal(DEFAULT_ASSIGNMENT_SETTINGS.rollNumber, '');
});

test('resolveFormattingPreset picks preset defaults and respects explicit user overrides', () => {
  const neatBlue = getHandwritingTemplate('neat-blue-notes');
  const resolvedDefault = resolveFormattingPreset(
    neatBlue,
    DEFAULT_ASSIGNMENT_SETTINGS
  );
  assert.equal(resolvedDefault.questionNumberPlacement, 'margin');
  assert.equal(resolvedDefault.questionNumberStyle, 'Q1.');
  assert.equal(resolvedDefault.includeAnswerLabel, true);
  assert.equal(resolvedDefault.highlightHeadings, 'cyan');
  assert.equal(resolvedDefault.circledNumbers, true);
  assert.equal(resolvedDefault.handwrittenCode, true);

  const overridden = resolveFormattingPreset(neatBlue, {
    ...DEFAULT_ASSIGNMENT_SETTINGS,
    highlightHeadings: 'none',
    handwrittenCode: false,
    questionNumberStyle: '1)',
  });
  assert.equal(overridden.highlightHeadings, 'none');
  assert.equal(overridden.handwrittenCode, false);
  assert.equal(overridden.questionNumberStyle, '1)');
});
