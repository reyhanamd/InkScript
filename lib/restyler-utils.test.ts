import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAMPLE_HANDWRITTEN_OCR_TEXT,
  buildRestyledDocumentBlocks,
  extractHeaderMetadataFromNotes,
  normalizeRestyledMarkdown,
} from './restyler-utils';

test('normalizeRestyledMarkdown strips code fences, page markers, and extra blank lines', () => {
  const raw = [
    '```markdown',
    '--- Page 1 ---',
    'Q1. What is polymorphism?',
    'Page 1 of 2',
    '',
    '',
    'Ans. Ability to take many forms.',
    '```',
  ].join('\n');

  const cleaned = normalizeRestyledMarkdown(raw);
  assert.equal(cleaned.includes('```'), false);
  assert.equal(cleaned.includes('--- Page 1 ---'), false);
  assert.equal(cleaned.includes('Page 1 of 2'), false);
  assert.ok(cleaned.includes('Q1. What is polymorphism?'));
});

test('extractHeaderMetadataFromNotes extracts topic and date cleanly', () => {
  const meta = extractHeaderMetadataFromNotes(SAMPLE_HANDWRITTEN_OCR_TEXT);
  assert.equal(meta.title, 'Database Management Systems — Normalization');
  assert.equal(meta.date, '18/11/2026');
  assert.ok(meta.bodyText.startsWith('Q1.'));
});

test('buildRestyledDocumentBlocks maps Q/Ans markers, headings, highlights, and circled numbers', () => {
  const meta = extractHeaderMetadataFromNotes(SAMPLE_HANDWRITTEN_OCR_TEXT);
  const blocks = buildRestyledDocumentBlocks(meta.bodyText, {
    questionNumberPlacement: 'margin',
    questionNumberStyle: 'Q1.',
    includeAnswerLabel: true,
    highlightHeadings: 'cyan',
    circledNumbers: true,
  });

  const qHeaders = blocks.filter((b) => b.type === 'question-header');
  assert.equal(qHeaders.length, 2);
  assert.equal(qHeaders[0].marginMarker, 'Q1.');
  assert.ok(blocks.some((b) => b.marginMarker === 'Ans.'));
  assert.ok(
    blocks.some(
      (b) =>
        (b.type === 'heading' || b.type === 'subheading') &&
        b.highlightColor === 'cyan'
    )
  );
  assert.ok(blocks.some((b) => b.type === 'numbered' && b.isCircledNumber === true));
});
