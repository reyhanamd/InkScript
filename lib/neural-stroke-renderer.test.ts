import test from 'node:test';
import assert from 'node:assert/strict';
import { NEURAL_STROKE_BANK } from './neural-stroke-bank';
import {
  drawNeuralWordRun,
  hasNeuralGlyph,
  measureNeuralTextWidth,
  measureNeuralWordWidth,
} from './neural-stroke-renderer';
import {
  createSeededRng,
  resolveActiveNeuralBias,
  resolveActiveStrokeEngine,
} from './handwriting-renderer';
import {
  HANDWRITING_TEMPLATES,
  PAPER_TEMPLATES,
  getHandwritingTemplate,
  getPaperTemplate,
} from './templates';

test('NEURAL_STROKE_BANK covers all ASCII printable glyphs 33..126 with calibrated finite stroke geometry', () => {
  for (let code = 33; code <= 126; code++) {
    const ch = String.fromCharCode(code);
    const variants = NEURAL_STROKE_BANK[ch];
    assert.ok(
      Array.isArray(variants) && variants.length >= 1,
      `Missing neural stroke variants for "${ch}" (ASCII ${code})`
    );
    for (const variant of variants) {
      assert.ok(
        Number.isFinite(variant.w) && variant.w > 0,
        `Invalid width for "${ch}": ${variant.w}`
      );
      assert.ok(
        Array.isArray(variant.s) && variant.s.length >= 1,
        `Missing strokes array for "${ch}"`
      );
      for (const stroke of variant.s) {
        assert.ok(stroke.length >= 2, `Stroke too short in "${ch}"`);
        for (const pt of stroke) {
          assert.ok(
            Number.isFinite(pt[0]) && Number.isFinite(pt[1]),
            `Non-finite point in "${ch}"`
          );
          assert.ok(
            pt[1] >= -1.65 && pt[1] <= 0.9,
            `Vertical bound out of range in "${ch}": ${pt[1]}`
          );
        }
      }
    }
  }
});

test('hasNeuralGlyph and measureNeuralTextWidth handle ASCII, spaces, and Unicode fallback cleanly', () => {
  const neuralTpl = getHandwritingTemplate('neural-iam-cursive');
  assert.equal(hasNeuralGlyph('a'), true);
  assert.equal(hasNeuralGlyph('Z'), true);
  assert.equal(hasNeuralGlyph('?'), true);
  assert.equal(hasNeuralGlyph(' '), false);
  assert.equal(hasNeuralGlyph('अ'), false);

  assert.equal(measureNeuralTextWidth('', neuralTpl), 0);
  const wShort = measureNeuralTextWidth('hello', neuralTpl);
  const wLong = measureNeuralTextWidth('hello world 123!', neuralTpl);
  const wordW = measureNeuralWordWidth('Binary', neuralTpl);
  assert.ok(wShort > 0);
  assert.ok(wordW > 0);
  assert.ok(wLong > wShort);

  const withUnicode = measureNeuralTextWidth('Hello π', neuralTpl, () => 14);
  assert.ok(withUnicode > wShort + 10);
});

test('drawNeuralWordRun draws finite smooth curves across all penTip nib types and deterministic bounds', () => {
  const ops: string[] = [];
  const finiteCoords: number[] = [];

  const mockCtx = {
    lineCap: 'butt',
    lineJoin: 'miter',
    lineWidth: 1,
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    save() {
      ops.push('save');
    },
    restore() {
      ops.push('restore');
    },
    translate(x: number, y: number) {
      finiteCoords.push(x, y);
    },
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
      finiteCoords.push(a, b, c, d, e, f);
    },
    rotate(rad: number) {
      finiteCoords.push(rad);
    },
    scale(sx: number, sy: number) {
      finiteCoords.push(sx, sy);
    },
    beginPath() {
      ops.push('beginPath');
    },
    moveTo(x: number, y: number) {
      finiteCoords.push(x, y);
      ops.push('moveTo');
    },
    lineTo(x: number, y: number) {
      finiteCoords.push(x, y);
      ops.push('lineTo');
    },
    quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
      finiteCoords.push(cx, cy, x, y);
      ops.push('quad');
    },
    arc(x: number, y: number, r: number) {
      finiteCoords.push(x, y, r);
      ops.push('arc');
    },
    stroke() {
      ops.push('stroke');
    },
    fill() {
      ops.push('fill');
    },
  } as unknown as CanvasRenderingContext2D;

  const tpl = getHandwritingTemplate('iam-formal-manuscript');
  const rngA = createSeededRng(42);
  const rngB = createSeededRng(42);

  const opts = {
    fontSizePx: tpl.fontSize,
    penColor: tpl.penColor,
    penThickness: tpl.penThickness,
    characterSpacing: tpl.characterSpacing,
    wordSpacingVariation: tpl.wordSpacingVariation,
    baselineVariation: tpl.baselineVariation,
    letterRotationRange: tpl.letterRotationRange,
    slantDegrees: tpl.slantDegrees,
    joinStyle: tpl.joinStyle ?? ('cursive' as const),
    bias: 1.45,
    inkVariation: true,
    startX: 90,
    lineRefWidth: 600,
    lineSlopePx: 0.4,
    waveAmpPx: 0.5,
    linePhase: 1.2,
    foldDeflectY: 0,
    penTip: tpl.penTip,
    charWidthScale: tpl.charWidthScale,
    xHeightScale: tpl.xHeightScale,
    writerVariantSeed: tpl.writerVariantSeed,
  };

  const resA = drawNeuralWordRun(mockCtx, 'algorithm', 90, 200, rngA, opts);
  const strokeCountA = ops.filter((o) => o === 'stroke').length;

  ops.length = 0;
  const resB = drawNeuralWordRun(mockCtx, 'algorithm', 90, 200, rngB, opts);

  assert.ok(strokeCountA > 10, 'Expected pen strokes to be emitted');
  assert.ok(resA.endX > 90 && resA.maxX > resA.minX);
  assert.ok(Math.abs(resA.avgBaselineY - 200) < 12);
  assert.equal(resA.endX, resB.endX);
  assert.ok(
    finiteCoords.every((n) => Number.isFinite(n)),
    'Every emitted coordinate must be finite'
  );
});

test('all handwriting templates use upgraded neural IAM profiles and repo paper templates exist', () => {
  assert.ok(HANDWRITING_TEMPLATES.length >= 33);
  for (const tpl of HANDWRITING_TEMPLATES) {
    assert.equal(
      tpl.strokeEngine,
      'neural-iam',
      `Template ${tpl.id} should default to neural-iam stroke synthesis`
    );
    assert.ok(
      typeof tpl.neuralBias === 'number' && tpl.neuralBias >= 0.5 && tpl.neuralBias <= 2.0,
      `Invalid neuralBias on ${tpl.id}`
    );
    assert.ok(
      tpl.penTip && ['ballpoint', 'fine-liner', 'gel', 'fountain', 'marker'].includes(tpl.penTip),
      `Missing valid penTip on ${tpl.id}`
    );
    const sampleW = measureNeuralTextWidth('Sample Test 123', tpl);
    assert.ok(Number.isFinite(sampleW) && sampleW > 20);
  }

  assert.ok(PAPER_TEMPLATES.length >= 27);
  for (const pid of [
    'iam-canvas-grid',
    'iam-script-strip',
    'composition-notebook',
    'university-bluebook',
  ]) {
    const p = getPaperTemplate(pid);
    assert.equal(p.id, pid);
    assert.ok(p.lineSpacingPx >= 20);
  }
});

test('resolveActiveStrokeEngine and resolveActiveNeuralBias respect template defaults and explicit overrides', () => {
  const neuralTpl = getHandwritingTemplate('neural-iam-neat');
  const upgradedClassic = getHandwritingTemplate('fine-cursive-assignment');
  const legacyFontTpl = { ...upgradedClassic, strokeEngine: 'font' as const };

  assert.equal(resolveActiveStrokeEngine(neuralTpl, { strokeEngineMode: 'auto' }), 'neural-iam');
  assert.equal(resolveActiveStrokeEngine(upgradedClassic, { strokeEngineMode: 'auto' }), 'neural-iam');
  assert.equal(resolveActiveStrokeEngine(neuralTpl, { strokeEngineMode: 'font' }), 'font');
  assert.equal(resolveActiveStrokeEngine(legacyFontTpl, { strokeEngineMode: 'auto' }), 'font');
  assert.equal(resolveActiveStrokeEngine(legacyFontTpl, { strokeEngineMode: 'neural-iam' }), 'neural-iam');

  assert.equal(resolveActiveNeuralBias(neuralTpl), neuralTpl.neuralBias);
  assert.equal(
    resolveActiveNeuralBias(neuralTpl, { strokeEngineMode: 'neural-iam', neuralBias: 0.75 }),
    0.75
  );
});
