import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLineLayoutJitter,
  computePageFoldProfile,
  createHumanSlip,
  getPdfExportProfile,
  planLineCorrections,
  resolvePageFilterSettings,
} from './handwriting-realism';
import { createSeededRng } from './handwriting-renderer';
import { DEFAULT_ASSIGNMENT_SETTINGS } from './templates';

test('computeLineLayoutJitter returns zero drift when disabled and organic non-uniform offsets when enabled', () => {
  const rng = createSeededRng(42);
  const disabled = computeLineLayoutJitter({
    lineIndex: 2,
    prevMarginOffsetPx: 5,
    blockType: 'paragraph',
    isFirstLineOfParagraph: true,
    paperPattern: 'ruled',
    enabled: false,
    rng,
  });
  assert.equal(disabled.startOffsetPx, 0);
  assert.equal(disabled.lineSlopePx, 0);

  const offsets = new Set<number>();
  let prev = 0;
  for (let i = 0; i < 10; i++) {
    const res = computeLineLayoutJitter({
      lineIndex: i,
      prevMarginOffsetPx: prev,
      blockType: 'paragraph',
      isFirstLineOfParagraph: i === 0,
      paperPattern: 'ruled',
      enabled: true,
      rng,
    });
    assert.ok(res.startOffsetPx >= -5 && res.startOffsetPx <= 18);
    offsets.add(res.startOffsetPx);
    prev = res.startOffsetPx;
  }
  assert.ok(offsets.size >= 6);
});

test('planLineCorrections never emits cuts when mode is none or extra width is tight', () => {
  const rng = createSeededRng(101);
  const sample = 'Operating systems manage virtual memory allocation and processor scheduling cleanly.';

  const clean = planLineCorrections({
    lineText: sample,
    blockType: 'paragraph',
    availableExtraWidthPx: 140,
    avgCharWidthPx: 7.5,
    mode: 'none',
    correctionsOnPageSoFar: 0,
    rng,
  });
  assert.deepEqual(clean, [{ kind: 'text', text: sample }]);

  for (let seed = 1; seed <= 40; seed++) {
    const tight = planLineCorrections({
      lineText: sample,
      blockType: 'paragraph',
      availableExtraWidthPx: 4,
      avgCharWidthPx: 8,
      mode: 'realistic',
      correctionsOnPageSoFar: 0,
      rng: createSeededRng(seed),
    });
    assert.ok(
      !tight.some((seg) => seg.kind === 'strike'),
      'Should never add a strike-out token when horizontal margin room is exhausted'
    );
  }
});

test('planLineCorrections produces realistic strike cuts or caret insertions when space allows', () => {
  const sample = 'Binary search divides the sorted array in half because every step eliminates half the elements.';
  let sawStrike = false;
  let sawCaret = false;

  for (let seed = 1; seed <= 120; seed++) {
    const segments = planLineCorrections({
      lineText: sample,
      blockType: 'paragraph',
      availableExtraWidthPx: 150,
      avgCharWidthPx: 7.5,
      mode: 'realistic',
      correctionsOnPageSoFar: 0,
      rng: createSeededRng(seed),
    });
    if (segments.some((s) => s.kind === 'strike')) sawStrike = true;
    if (segments.some((s) => s.kind === 'caret-insert')) sawCaret = true;
    if (sawStrike && sawCaret) break;
  }

  assert.ok(sawStrike, 'Expected at least one crossed-out false start');
  assert.ok(sawCaret, 'Expected at least one missed-word caret insertion');
  assert.equal(createHumanSlip('Because', createSeededRng(7)), 'Becuase');
});

test('computePageFoldProfile varies fold locations and styles across consecutive pages', () => {
  const signatures = new Set<string>();
  const orientations = new Set<string>();

  for (let page = 1; page <= 6; page++) {
    const prof = computePageFoldProfile({
      widthPx: 794,
      heightPx: 1123,
      pageNumber: page,
      wearMode: 'subtle',
      realismSeed: 1,
    });
    assert.ok(prof.lines.length >= 1, `Page ${page} should have at least one fold line`);
    const first = prof.lines[0];
    orientations.add(first.orientation);
    signatures.add(
      `${first.orientation}:${Math.round(first.y1 / 40)}:${Math.round(first.x1 / 40)}`
    );
  }

  // Should never collapse all pages into one identical center fold
  assert.ok(signatures.size >= 4, `Expected varied fold placements, got ${signatures.size}`);
  assert.ok(orientations.size >= 2, 'Expected multiple fold orientations across pages');

  const clean = computePageFoldProfile({
    widthPx: 794,
    heightPx: 1123,
    pageNumber: 1,
    wearMode: 'clean',
    realismSeed: 1,
  });
  assert.equal(clean.lines.length, 0);
  assert.equal(clean.cornerFolds.length, 0);
});

test('resolvePageFilterSettings and getPdfExportProfile resolve optical blur, camera filters, and PDF formation styles', () => {
  const clean = resolvePageFilterSettings(DEFAULT_ASSIGNMENT_SETTINGS);
  assert.equal(clean.hasVisualFilter, false);
  assert.equal(clean.blurPx, 0);

  const phone = resolvePageFilterSettings({
    ...DEFAULT_ASSIGNMENT_SETTINGS,
    pageFilterPreset: 'phone-photo',
    filterBlurPx: undefined,
    filterContrast: undefined,
    filterBrightness: undefined,
    filterWarmth: undefined,
    filterLightingShadow: undefined,
    filterNoise: undefined,
    filterPageTilt: undefined,
  });
  assert.equal(phone.hasVisualFilter, true);
  assert.ok(phone.blurPx >= 0.3);
  assert.ok(phone.lightingShadow >= 0.4);
  assert.ok(phone.noise >= 0.25);
  assert.equal(phone.pageTilt, true);

  const grayPdf = resolvePageFilterSettings({
    ...DEFAULT_ASSIGNMENT_SETTINGS,
    pdfFormationMode: 'grayscale-pdf',
  });
  assert.equal(grayPdf.grayscale, true);
  assert.equal(grayPdf.hasVisualFilter, true);

  const compactPdf = getPdfExportProfile({
    ...DEFAULT_ASSIGNMENT_SETTINGS,
    pdfFormationMode: 'compressed-pdf',
  });
  assert.ok(compactPdf.jpegQuality < 0.7);
  assert.ok(compactPdf.scale < 2.0);
});
