import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBinderHoleSpecs,
  computePadEdgeCharacteristics,
  computeSheetLightingProfile,
  getRelativeLuminance,
  parseHexRgb,
} from './paper-sheet-realism';
import { PAPER_TEMPLATES, getPaperTemplate } from './templates';

test('all paper templates use authentic non-sterile paper reflectance instead of pure #FFFFFF', () => {
  assert.ok(PAPER_TEMPLATES.length >= 30);

  for (const paper of PAPER_TEMPLATES) {
    assert.notEqual(
      paper.backgroundHex.toUpperCase(),
      '#FFFFFF',
      `Paper ${paper.id} should use natural paper stock hex rather than pure #FFFFFF`
    );
    const rgb = parseHexRgb(paper.backgroundHex);
    assert.ok(rgb.r <= 253 && rgb.g <= 253 && rgb.b <= 253);
    const lum = getRelativeLuminance(paper.backgroundHex);
    assert.ok(
      lum >= 0.72 && lum <= 0.985,
      `Paper ${paper.id} luminance ${lum.toFixed(3)} should remain natural and readable`
    );
  }
});

test('computeSheetLightingProfile creates varied asymmetric ambient light and finite geometry per page', () => {
  const spots = new Set<string>();
  for (let page = 1; page <= 5; page++) {
    const profile = computeSheetLightingProfile({
      widthPx: 794,
      heightPx: 1123,
      pageNumber: page,
      realismSeed: 1,
      paperPattern: 'slightly-gray',
      wearMode: 'clean',
    });
    assert.ok(Number.isFinite(profile.lampSpotX));
    assert.ok(Number.isFinite(profile.lampSpotY));
    assert.ok(profile.lampOuterRadius > profile.lampInnerRadius);
    assert.ok(profile.edgeShadowPx >= 2.5);
    assert.ok(profile.ruleWaveAmpPx > 0.1 && profile.ruleWaveAmpPx < 1.2);
    assert.equal(profile.underlyingStackSide, 'right');
    assert.ok(profile.underlyingStackWidthPx >= 2.5);
    spots.add(`${Math.round(profile.lampSpotX)}:${Math.round(profile.lampSpotY)}`);
  }
  assert.ok(spots.size >= 4, 'Consecutive pages should vary ambient lamp position');
});

test('computeBinderHoleSpecs and computePadEdgeCharacteristics differentiate 2-hole, 3-hole, spiral tear, and stack sheets', () => {
  const punchedPad = getPaperTemplate('punched-assignment-pad');
  const practical = getPaperTemplate('practical-notebook');
  const looseLeaf = getPaperTemplate('loose-leaf-binder');
  const spiralAssignment = getPaperTemplate('spiral-assignment-pad');

  const holes2 = computeBinderHoleSpecs({
    paper: punchedPad,
    heightPx: 1123,
    pageNumber: 1,
    realismSeed: 1,
  });
  assert.equal(holes2.length, 2);
  assert.ok(holes2[0].y < holes2[1].y);

  const practicalHoles = computeBinderHoleSpecs({
    paper: practical,
    heightPx: 1123,
    pageNumber: 1,
    realismSeed: 1,
  });
  assert.equal(practicalHoles.length, 2);

  const holes3 = computeBinderHoleSpecs({
    paper: looseLeaf,
    heightPx: 1123,
    pageNumber: 2,
    realismSeed: 1,
  });
  assert.equal(holes3.length, 3);

  const spiralEdge = computePadEdgeCharacteristics(spiralAssignment);
  assert.equal(spiralEdge.hasSpiralTearTeeth, true);
  assert.equal(spiralEdge.hasPadStackSliver, true);
});
