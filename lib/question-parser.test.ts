import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inferAssignmentMetadata,
  normalizeAiArrangedResult,
  parseQuestionsFromText,
  parseSourcePageRange,
  splitDocumentIntoPageChunks,
} from './question-parser';

test('parseSourcePageRange handles single, comma, and hyphen ranges', () => {
  assert.equal(parseSourcePageRange('all'), null);
  assert.equal(parseSourcePageRange(''), null);
  assert.deepEqual(parseSourcePageRange('2'), [2]);
  assert.deepEqual(parseSourcePageRange('1-3, 5'), [1, 2, 3, 5]);
  assert.deepEqual(parseSourcePageRange('3-4, 2-3'), [2, 3, 4]);
});

test('parseQuestionsFromText extracts numbered questions, subquestions, marks, and source pages', () => {
  const sample = `
--- Page 1 ---
1. Explain stack vs queue. [5 Marks]
2. Define binary search and give an example. (6 marks)
--- Page 2 ---
3. Answer the following:
   3(a) What is Big-O notation? [2 Marks]
   3(b) Define hash collision. [2 Marks]
`;
  const all = parseQuestionsFromText(sample);
  assert.equal(all.length, 3);
  assert.equal(all[0].number, '1');
  assert.equal(all[0].marks, 5);
  assert.equal(all[0].sourcePage, 1);
  assert.equal(all[1].marks, 6);
  assert.equal(all[2].sourcePage, 2);
  assert.equal(all[2].subquestions.length, 2);
  assert.equal(all[2].subquestions[0].label, '3(a)');
  assert.equal(all[2].subquestions[0].marks, 2);

  const page2Only = parseQuestionsFromText(sample, [2]);
  assert.equal(page2Only.length, 1);
  assert.equal(page2Only[0].number, '3');
});

test('parseQuestionsFromText falls back cleanly for unnumbered paragraphs', () => {
  const sample = `Explain photosynthesis in detail.\n\nCompare mitosis and meiosis.`;
  const parsed = parseQuestionsFromText(sample);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].text, 'Explain photosynthesis in detail.');
  assert.equal(parsed[1].text, 'Compare mitosis and meiosis.');
});

test('inferAssignmentMetadata auto-detects subject, title, and length preset', () => {
  const text = `1. What is polymorphism? [8 Marks]\n2. Explain TCP 3-way handshake. [8 Marks]`;
  const questions = parseQuestionsFromText(text);
  const meta = inferAssignmentMetadata(text, undefined, questions);
  assert.equal(meta.subject, 'Computer Science');
  assert.equal(meta.lengthPreset, 'detailed');
  assert.ok(meta.title.includes('Computer Science'));
});

test('splitDocumentIntoPageChunks preserves page boundaries for multi-page documents', () => {
  const doc = [
    '--- Page 1 ---\n' + 'Question 1 details. '.repeat(30),
    '--- Page 2 ---\n' + 'Question 2 details. '.repeat(30),
    '--- Page 3 ---\n' + 'Question 3 details. '.repeat(30),
  ].join('\n\n');
  const chunks = splitDocumentIntoPageChunks(doc, 700);
  assert.ok(chunks.length >= 2);
  assert.ok(chunks[0].includes('--- Page 1 ---'));
  assert.ok(chunks.some((c) => c.includes('--- Page 3 ---')));
});

test('normalizeAiArrangedResult cleans numbers, attaches subquestions, and filters by source page', () => {
  const arranged = normalizeAiArrangedResult({
    title: 'Operating Systems Lab 2',
    subject: 'Computer Science',
    lengthPreset: 'medium',
    documentContext: 'Write all code snippets in C and include diagrams.',
    questions: [
      {
        number: 'Q1',
        text: '1. Compare processes and threads.',
        marks: 5,
        sourcePage: 1,
        subquestions: [
          { label: '(a)', text: 'a) Define context switching.', marks: 2 },
        ],
      },
      {
        number: 'Q2',
        text: 'Explain deadlock prevention strategies.',
        marks: 8,
        sourcePage: 2,
        subquestions: [],
      },
    ],
  });

  assert.equal(arranged.aiArranged, true);
  assert.equal(arranged.questions.length, 2);
  assert.equal(arranged.questions[0].number, '1');
  assert.equal(arranged.questions[0].text, 'Compare processes and threads.');
  assert.equal(arranged.questions[0].subquestions[0].label, '1(a)');
  assert.equal(arranged.questions[0].subquestions[0].text, 'Define context switching.');
  assert.equal(arranged.documentContext, 'Write all code snippets in C and include diagrams.');

  const page2 = normalizeAiArrangedResult(
    {
      questions: [
        { text: 'Page 1 question', sourcePage: 1 },
        { text: 'Page 2 question', sourcePage: 2 },
      ],
    },
    [2]
  );
  assert.equal(page2.questions.length, 1);
  assert.equal(page2.questions[0].number, '1');
  assert.equal(page2.questions[0].sourcePage, 2);
});

