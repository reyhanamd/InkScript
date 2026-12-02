import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeSamplePixels,
  buildClonedHandwritingConfig,
  inpaintInkFromPagePixels,
  resolveClonedTemplates,
} from './handwriting-clone';
import {
  DEFAULT_ASSIGNMENT_SETTINGS,
  getHandwritingTemplate,
  getPaperTemplate,
} from './templates';

function makeSyntheticNotebookRgba(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  // 1. Cream paper stock (245, 240, 232)
  for (let i = 0; i < width * height; i++) {
    buf[i * 4] = 245;
    buf[i * 4 + 1] = 240;
    buf[i * 4 + 2] = 232;
    buf[i * 4 + 3] = 255;
  }

  // 2. Horizontal ruled lines every 16px starting at y=24
  for (let y = 24; y < height - 10; y += 16) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      buf[idx] = 178;
      buf[idx + 1] = 195;
      buf[idx + 2] = 216;
    }
  }

  // 3. Pink vertical margin line at x = 28 (14% of 200px)
  const marginX = Math.round(width * 0.14);
  for (let y = 0; y < height; y++) {
    const idx = (y * width + marginX) * 4;
    buf[idx] = 218;
    buf[idx + 1] = 126;
    buf[idx + 2] = 142;
  }

  // 4. Dark blue ballpoint handwriting blobs inside writing area
  for (let line = 1; line <= 6; line++) {
    const baseY = 24 + line * 16 - 4;
    for (let x = marginX + 12; x < width - 24; x += 2) {
      if (x % 14 < 9) {
        for (let dy = -2; dy <= 0; dy++) {
          const idx = ((baseY + dy) * width + x) * 4;
          buf[idx] = 28;
          buf[idx + 1] = 62;
          buf[idx + 2] = 148;
        }
      }
    }
  }

  return buf;
}

test('analyzeSamplePixels extracts paper hex, blue ink hex, ruling pitch, and margin line', () => {
  const width = 200;
  const height = 400;
  const rgba = makeSyntheticNotebookRgba(width, height);
  const metrics = analyzeSamplePixels(rgba, width, height);

  assert.equal(metrics.hasHorizontalRulings, true);
  assert.equal(metrics.hasLeftMarginRule, true);
  // Blue channel must dominate ink hex
  const blueByte = parseInt(metrics.inkHex.slice(5, 7), 16);
  const redByte = parseInt(metrics.inkHex.slice(1, 3), 16);
  assert.ok(blueByte > redByte + 40, `Expected blue ink hex, got ${metrics.inkHex}`);
  assert.ok(
    Math.abs(metrics.lineSpacingRatio - 16 / height) < 0.008,
    `Expected ~0.04 line spacing ratio, got ${metrics.lineSpacingRatio}`
  );
  assert.ok(metrics.leftMarginRatio >= 0.12 && metrics.leftMarginRatio <= 0.2);
});

test('inpaintInkFromPagePixels cleans dark handwriting strokes while preserving paper brightness and margin', () => {
  const width = 200;
  const height = 400;
  const rgba = makeSyntheticNotebookRgba(width, height);
  const metrics = analyzeSamplePixels(rgba, width, height);
  const cleaned = inpaintInkFromPagePixels(rgba, width, height, metrics.inkHex);

  // Check a previously inked handwriting pixel in line 2 is now light paper tone
  const sampleY = 24 + 2 * 16 - 4;
  const sampleX = Math.round(width * 0.14) + 16;
  const idx = (sampleY * width + sampleX) * 4;
  const lum = 0.299 * cleaned[idx] + 0.587 * cleaned[idx + 1] + 0.114 * cleaned[idx + 2];
  assert.ok(lum > 200, `Expected cleaned ink pixel luminance > 200, got ${lum}`);

  // Check pink margin line at an un-inked row stayed pink-tinted
  const marginX = Math.round(width * 0.14);
  const mIdx = (10 * width + marginX) * 4;
  assert.ok(cleaned[mIdx] > cleaned[mIdx + 1] + 20, 'Margin line should remain intact');
});

test('resolveClonedTemplates applies extracted clone style and exact-page vs same-style paper mode', () => {
  const baseTpl = getHandwritingTemplate('fine-cursive-assignment');
  const basePaper = getPaperTemplate('standard-ruled');
  const rgba = makeSyntheticNotebookRgba(200, 400);
  const metrics = analyzeSamplePixels(rgba, 200, 400);

  const cloneCfg = buildClonedHandwritingConfig({
    fileName: 'my-notes.png',
    cleanedPageDataUrl: 'data:image/jpeg;base64,AAA',
    metrics,
    renderMode: 'same-style-paper',
    visionHints: {
      slantDegrees: -3.2,
      fontSizePx: 21,
      penThickness: 1.08,
      inkHex: '#1D4294',
      summary: 'Cloned student cursive blue pen',
    },
  });

  const resolved = resolveClonedTemplates(baseTpl, basePaper, {
    ...DEFAULT_ASSIGNMENT_SETTINGS,
    penColorOverride: null,
    clonedHandwriting: cloneCfg,
  });

  assert.equal(resolved.template.fontSize, 21);
  assert.equal(resolved.template.slantDegrees, -3.2);
  assert.equal(resolved.penColor, '#1D4294');
  assert.equal(resolved.paper.backgroundHex, metrics.paperHex);

  // Verify dim photographed paper hex lifts smoothly for same-style-paper readability
  const dimResolved = resolveClonedTemplates(baseTpl, basePaper, {
    ...DEFAULT_ASSIGNMENT_SETTINGS,
    clonedHandwriting: {
      ...cloneCfg,
      extractedPaperHex: '#BAC0CC',
      renderMode: 'same-style-paper',
    },
  });
  const r = parseInt(dimResolved.paper.backgroundHex.slice(1, 3), 16);
  const g = parseInt(dimResolved.paper.backgroundHex.slice(3, 5), 16);
  const b = parseInt(dimResolved.paper.backgroundHex.slice(5, 7), 16);
  const liftedLum = 0.299 * r + 0.587 * g + 0.114 * b;
  assert.ok(liftedLum >= 234, `Expected lifted paper luminance >= 234, got ${liftedLum}`);
});

test('inpaintInkFromPagePixels removes cyan highlighter streaks', () => {
  const width = 200;
  const height = 240;
  const rgba = makeSyntheticNotebookRgba(width, height);
  // Paint a cyan highlighter strip across line 3
  const hlY = 24 + 3 * 16 - 3;
  for (let y = hlY - 3; y <= hlY + 3; y++) {
    for (let x = 40; x < 140; x++) {
      const idx = (y * width + x) * 4;
      rgba[idx] = 152;
      rgba[idx + 1] = 216;
      rgba[idx + 2] = 228;
    }
  }
  const cleaned = inpaintInkFromPagePixels(rgba, width, height, '#1E3A8A');
  const idx = (hlY * width + 90) * 4;
  // Cyan dominance (b - r) should collapse back near neutral paper
  assert.ok(
    cleaned[idx + 2] - cleaned[idx] < 14,
    `Expected cyan highlighter removed, got rgb(${cleaned[idx]},${cleaned[idx + 1]},${cleaned[idx + 2]})`
  );
});
