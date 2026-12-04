import { PageGeometry } from './page-fitting';
import {
  PageFoldProfile,
  computePageFoldProfile,
} from './handwriting-realism';
import {
  SheetLightingProfile,
  computeBinderHoleSpecs,
  computePadEdgeCharacteristics,
  computeSheetLightingProfile,
} from './paper-sheet-realism';
import { AssignmentSettings, PaperTemplate, PaperWearMode } from './types';

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: number): () => number {
  let t = seed >>> 0;
  return function () {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedCelluloseTile: HTMLCanvasElement | null = null;

export function getCellulosePatternCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedCelluloseTile) return cachedCelluloseTile;

  const size = 384;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const tctx = c.getContext('2d');
  if (!tctx) return null;

  const img = tctx.createImageData(size, size);
  const data = img.data;
  const rng = createRng(20261204);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Smooth seamless-friendly macro cellulose pulp mottling + fine calendered tooth
      const macro =
        Math.sin((x / size) * Math.PI * 4 + (y / size) * Math.PI * 2) * 3.2 +
        Math.cos((x / size) * Math.PI * 2 - (y / size) * Math.PI * 6) * 2.6 +
        Math.sin(((x + y) / size) * Math.PI * 8) * 1.4;
      const microTooth = (rng() - 0.5) * 13;
      const pressStreak = Math.sin(x * 0.22 + rng() * 0.4) * 1.1;
      const v = Math.max(
        214,
        Math.min(255, Math.round(245 + macro + microTooth + pressStreak))
      );
      data[idx] = v;
      data[idx + 1] = Math.max(210, v - 1);
      data[idx + 2] = Math.max(204, v - 2);
      data[idx + 3] = 255;
    }
  }
  tctx.putImageData(img, 0, 0);

  tctx.save();
  tctx.lineWidth = 0.52;
  for (let i = 0; i < 165; i++) {
    const fx = rng() * size;
    const fy = rng() * size;
    const len = 3 + rng() * 8;
    const ang = rng() * Math.PI * 2;
    tctx.strokeStyle =
      rng() > 0.42
        ? `rgba(138, 130, 118, ${(0.026 + rng() * 0.03).toFixed(3)})`
        : `rgba(255, 255, 255, ${(0.07 + rng() * 0.08).toFixed(3)})`;
    tctx.beginPath();
    tctx.moveTo(fx, fy);
    tctx.quadraticCurveTo(
      fx + Math.cos(ang + 0.35) * len * 0.5,
      fy + Math.sin(ang + 0.35) * len * 0.5,
      fx + Math.cos(ang) * len,
      fy + Math.sin(ang) * len
    );
    tctx.stroke();
  }
  tctx.restore();

  cachedCelluloseTile = c;
  return c;
}

export function getLeftMarginRuleX(
  geometry: PageGeometry,
  paper: PaperTemplate
): number {
  const minBindingClearance =
    paper.hasBinderHoles || paper.hasSpiralWire ? 44 : 24;
  return paper.pattern === 'cornell'
    ? Math.max(minBindingClearance, geometry.marginLeftPx - 10)
    : Math.max(minBindingClearance, geometry.marginLeftPx - 14);
}

function strokeHorizontalOffsetRule(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  waveAmp: number,
  wavePhase: number,
  rowIndex: number
) {
  const midX = (x1 + x2) * 0.5;
  const bow =
    waveAmp > 0.01
      ? Math.sin(wavePhase + rowIndex * 0.14) * waveAmp
      : 0;
  ctx.moveTo(x1, y + bow * 0.25);
  if (Math.abs(bow) > 0.05) {
    ctx.quadraticCurveTo(midX, y - bow, x2, y + bow * 0.22);
  } else {
    ctx.lineTo(x2, y);
  }
}

function drawPaperTexture(
  ctx: CanvasRenderingContext2D,
  geometry: PageGeometry,
  paper: PaperTemplate,
  pageNumber: number,
  wearMode: PaperWearMode
) {
  const { widthPx, heightPx } = geometry;
  const isClean = wearMode === 'clean';
  const wearMultiplier =
    wearMode === 'creased' ? 1.45 : wearMode === 'subtle' ? 1.08 : 0.72;
  const intensity = (paper.grainIntensity ?? 0.85) * wearMultiplier;
  const rng = createRng(hashStr(`paper-${paper.id}-p${pageNumber}-${wearMode}`));

  // Multi-scale cellulose tooth overlay
  const toothTile = getCellulosePatternCanvas();
  if (toothTile) {
    const toothPattern = ctx.createPattern(toothTile, 'repeat');
    if (toothPattern) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = Math.min(
        0.42,
        (isClean ? 0.22 : 0.3) * (paper.grainIntensity ?? 0.85)
      );
      ctx.translate(-Math.round(rng() * 190), -Math.round(rng() * 190));
      ctx.fillStyle = toothPattern;
      ctx.fillRect(0, 0, widthPx + 240, heightPx + 240);
      ctx.restore();
    }
  }

  // Soft cloudy sheet pulp mottling (subtle physical reflectance differences across sheets)
  ctx.save();
  const cloudCount = isClean ? 4 : 6;
  for (let i = 0; i < cloudCount; i++) {
    const cx = widthPx * (0.15 + rng() * 0.7);
    const cy = heightPx * (0.15 + rng() * 0.7);
    const rad = Math.max(widthPx, heightPx) * (0.28 + rng() * 0.26);
    const cloudGrad = ctx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
    const darkCloud = i % 2 === 0;
    cloudGrad.addColorStop(
      0,
      darkCloud
        ? `rgba(128, 124, 114, ${(0.016 * wearMultiplier).toFixed(3)})`
        : `rgba(255, 255, 255, ${(0.045 * wearMultiplier).toFixed(3)})`
    );
    cloudGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = cloudGrad;
    ctx.fillRect(0, 0, widthPx, heightPx);
  }
  ctx.restore();

  if (paper.pattern === 'linen') {
    ctx.save();
    ctx.strokeStyle = 'rgba(170, 158, 138, 0.085)';
    ctx.lineWidth = 0.55;
    for (let x = 0; x < widthPx; x += 4) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, heightPx);
      ctx.stroke();
    }
    for (let y = 0; y < heightPx; y += 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(widthPx, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  const speckCount = Math.round((isClean ? 380 : 640) * intensity);
  ctx.save();
  for (let i = 0; i < speckCount; i++) {
    const x = rng() * widthPx;
    const y = rng() * heightPx;
    const isLight = rng() > 0.58;
    ctx.fillStyle = isLight
      ? `rgba(255, 255, 255, ${(0.08 + rng() * 0.1).toFixed(2)})`
      : `rgba(108, 102, 92, ${(0.014 + rng() * 0.022 * intensity).toFixed(3)})`;
    const r = 0.4 + rng() * 0.85;
    ctx.fillRect(x, y, r, r);
  }

  const fiberCount = Math.round((isClean ? 64 : 112) * intensity);
  ctx.lineWidth = 0.5;
  for (let i = 0; i < fiberCount; i++) {
    const x = rng() * widthPx;
    const y = rng() * heightPx;
    const len = 2.5 + rng() * 6.5;
    const angle = rng() * Math.PI * 2;
    ctx.strokeStyle = `rgba(104, 96, 86, ${(0.018 + rng() * 0.025 * intensity).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(angle + 0.35) * len * 0.5,
      y + Math.sin(angle + 0.35) * len * 0.5,
      x + Math.cos(angle) * len,
      y + Math.sin(angle) * len
    );
    ctx.stroke();
  }
  ctx.restore();
}

function drawBindingDetails(
  ctx: CanvasRenderingContext2D,
  geometry: PageGeometry,
  paper: PaperTemplate,
  pageNumber: number,
  realismSeed: number
) {
  const { widthPx, heightPx } = geometry;
  const edgeProfile = computePadEdgeCharacteristics(paper);
  const holes = computeBinderHoleSpecs({
    paper,
    heightPx,
    pageNumber,
    realismSeed,
  });

  if (holes.length > 0) {
    ctx.save();
    for (const h of holes) {
      // Subtle punch stress ring in surrounding paper fibers
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radiusPx + 2.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(71, 85, 105, 0.12)';
      ctx.fill();

      // True depth hole interior (desk/shadow showing through punched cutout)
      const holeDepth = ctx.createRadialGradient(
        h.x - 1.5,
        h.y - 1.5,
        h.radiusPx * 0.15,
        h.x + 1,
        h.y + 1,
        h.radiusPx
      );
      holeDepth.addColorStop(0, '#475569');
      holeDepth.addColorStop(0.68, '#334155');
      holeDepth.addColorStop(1, '#1E293B');
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radiusPx, 0, Math.PI * 2);
      ctx.fillStyle = holeDepth;
      ctx.fill();

      // Crisp paper thickness rim shadow (top-left inner lip)
      ctx.beginPath();
      ctx.arc(
        h.x,
        h.y,
        h.radiusPx,
        h.highlightAngleRad,
        h.highlightAngleRad + Math.PI * 1.05
      );
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.lineWidth = 1.35;
      ctx.stroke();

      // Paper thickness light-catching lower rim highlight + tiny paper punch burr
      ctx.beginPath();
      ctx.arc(
        h.x,
        h.y,
        h.radiusPx + 0.3,
        h.highlightAngleRad + Math.PI * 1.1,
        h.highlightAngleRad + Math.PI * 1.95
      );
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.lineWidth = 1.05;
      ctx.stroke();

      const burrX = h.x + Math.cos(h.burrAngleRad) * (h.radiusPx - 0.5);
      const burrY = h.y + Math.sin(h.burrAngleRad) * (h.radiusPx - 0.5);
      ctx.fillStyle = 'rgba(241, 240, 234, 0.72)';
      ctx.beginPath();
      ctx.arc(burrX, burrY, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Torn spiral edge perforation teeth (detached sheet or spiral notebook)
  if (edgeProfile.hasSpiralTearTeeth && !paper.hasSpiralWire) {
    ctx.save();
    const teethStep = 14;
    for (let y = 12; y < heightPx - 10; y += teethStep) {
      // Subtle C-shaped semi-punched notch + dark paper edge depth along x = 0..7
      ctx.fillStyle = 'rgba(71, 85, 105, 0.36)';
      ctx.beginPath();
      ctx.arc(3.2, y, 2.8, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.lineTo(0, y + 3);
      ctx.lineTo(0, y - 3);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(5.2, y - 3.5, 1.1, 7);
    }
    ctx.restore();
  }

  if (paper.hasSpiralWire) {
    ctx.save();
    // Perforated micro-tear edge line
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.36)';
    ctx.lineWidth = 0.85;
    ctx.setLineDash([2.5, 2.5]);
    ctx.beginPath();
    ctx.moveTo(35, 0);
    ctx.lineTo(35, heightPx);
    ctx.stroke();
    ctx.setLineDash([]);

    const step = 30;
    for (let y = 28; y < heightPx - 20; y += step) {
      // True dark-backed punched rectangular slot
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(17, y - 4.2, 10.5, 8.4, 3.2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 0.75;
      ctx.stroke();

      // Cast wire shadow onto matte paper sheet
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, y + 2.6);
      ctx.bezierCurveTo(10, y - 2.6, 21, y - 1.5, 23.5, y + 1.4);
      ctx.stroke();

      // Metallic specular spiral coil loop
      const wireGrad = ctx.createLinearGradient(0, y - 4, 24, y + 3);
      wireGrad.addColorStop(0, '#475569');
      wireGrad.addColorStop(0.45, '#E2E8F0');
      wireGrad.addColorStop(0.75, '#94A3B8');
      wireGrad.addColorStop(1, '#334155');
      ctx.strokeStyle = wireGrad;
      ctx.lineWidth = 2.7;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(10, y - 5, 21, y - 4, 23.2, y - 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Top edge pad tear / faint perforation line on legal/engineering pads
  if (edgeProfile.hasTopEdgePerforation && !paper.hasSpiralWire) {
    ctx.save();
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.24)';
    ctx.lineWidth = 0.75;
    ctx.setLineDash([3, 3.5]);
    ctx.beginPath();
    ctx.moveTo(8, 12.5);
    ctx.lineTo(widthPx - 8, 12.5);
    ctx.stroke();
    ctx.restore();
  }
}

function drawCleanSheetStockAndRuling(
  ctx: CanvasRenderingContext2D,
  geometry: PageGeometry,
  paper: PaperTemplate,
  settings: AssignmentSettings,
  pageNumber: number,
  wearMode: PaperWearMode,
  lighting: SheetLightingProfile
) {
  const {
    widthPx,
    heightPx,
    marginTopPx,
    marginRightPx,
    marginBottomPx,
    marginLeftPx,
    headerPx,
    footerPx,
    lineHeightPx,
  } = geometry;
  const edgeProfile = computePadEdgeCharacteristics(paper);

  ctx.fillStyle = paper.backgroundHex;
  ctx.fillRect(0, 0, widthPx, heightPx);

  drawPaperTexture(ctx, geometry, paper, pageNumber, wearMode);

  const firstRuleY = marginTopPx + headerPx;
  const lastContentRuleY = heightPx - marginBottomPx - footerPx;
  const visualBottomRuleY = Math.min(
    heightPx - Math.max(12, Math.round(marginBottomPx * 0.45)),
    lastContentRuleY + lineHeightPx * 0.85
  );

  // Determine inner right limit when pad stack sliver is drawn on outer edge
  const ruleRightEnd = edgeProfile.hasPadStackSliver
    ? widthPx - lighting.underlyingStackWidthPx
    : widthPx;

  if (
    paper.pattern === 'graph' ||
    paper.pattern === 'engineering' ||
    paper.pattern === 'millimeter' ||
    paper.pattern === 'iam-grid'
  ) {
    const step =
      paper.pattern === 'millimeter'
        ? 14
        : paper.pattern === 'engineering'
        ? 16
        : paper.pattern === 'iam-grid'
        ? 28
        : 18;
    ctx.save();
    ctx.strokeStyle = paper.lineColor;
    ctx.globalAlpha = 0.86;
    ctx.lineWidth =
      paper.pattern === 'millimeter'
        ? 0.52
        : paper.pattern === 'iam-grid'
        ? 0.72
        : 0.65;
    ctx.beginPath();
    for (let x = 0; x <= ruleRightEnd; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, heightPx);
    }
    for (let y = 0; y <= heightPx; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(ruleRightEnd, y);
    }
    ctx.stroke();

    if (
      paper.pattern === 'engineering' ||
      paper.pattern === 'millimeter' ||
      paper.pattern === 'iam-grid'
    ) {
      const majorMult = paper.pattern === 'iam-grid' ? 4 : 5;
      ctx.strokeStyle = paper.marginLineColor;
      ctx.globalAlpha = paper.pattern === 'iam-grid' ? 0.36 : 0.92;
      ctx.lineWidth = paper.pattern === 'iam-grid' ? 0.88 : 0.92;
      ctx.beginPath();
      for (let x = 0; x <= ruleRightEnd; x += step * majorMult) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, heightPx);
      }
      for (let y = 0; y <= heightPx; y += step * majorMult) {
        ctx.moveTo(0, y);
        ctx.lineTo(ruleRightEnd, y);
      }
      ctx.stroke();
    }

    if (paper.pattern === 'iam-grid') {
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.38)';
      ctx.globalAlpha = 1;
      ctx.lineWidth = 0.85;
      for (let y = firstRuleY; y <= visualBottomRuleY; y += lineHeightPx) {
        ctx.beginPath();
        ctx.moveTo(marginLeftPx - 14, y);
        ctx.lineTo(marginLeftPx - 6, y);
        ctx.stroke();
      }
    }
    ctx.restore();
  } else if (paper.pattern === 'dotted') {
    const step = 20;
    ctx.save();
    ctx.fillStyle = paper.lineColor;
    ctx.globalAlpha = 0.88;
    for (let y = firstRuleY; y <= visualBottomRuleY; y += step) {
      for (let x = marginLeftPx; x <= widthPx - marginRightPx; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 0.98, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  } else if (paper.pattern !== 'plain' && paper.pattern !== 'linen') {
    // Primary offset-printed horizontal rules with subtle paper bow wave & delicate ink softness
    ctx.save();
    ctx.strokeStyle = paper.lineColor;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 0.82;
    ctx.beginPath();
    let rowIdx = 0;
    for (let y = firstRuleY; y <= visualBottomRuleY; y += lineHeightPx) {
      strokeHorizontalOffsetRule(
        ctx,
        0,
        ruleRightEnd,
        y,
        lighting.ruleWaveAmpPx,
        lighting.ruleWavePhase,
        rowIdx++
      );
    }
    ctx.stroke();

    // Faint offset ink capillary halo so printed rules look absorbed into matte paper fibers
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    rowIdx = 0;
    for (let y = firstRuleY; y <= visualBottomRuleY; y += lineHeightPx) {
      strokeHorizontalOffsetRule(
        ctx,
        0,
        ruleRightEnd,
        y + 0.18,
        lighting.ruleWaveAmpPx,
        lighting.ruleWavePhase,
        rowIdx++
      );
    }
    ctx.stroke();
    ctx.restore();

    if (
      paper.hasDoubleTopRule ||
      paper.pattern === 'assignment-sheet' ||
      paper.pattern === 'practical' ||
      paper.pattern === 'exam-sheet' ||
      paper.pattern === 'cornell' ||
      paper.pattern === 'slightly-gray' ||
      paper.pattern === 'iam-script' ||
      paper.pattern === 'bluebook'
    ) {
      ctx.save();
      ctx.strokeStyle = paper.marginLineColor;
      ctx.globalAlpha = paper.pattern === 'iam-script' ? 0.56 : 0.84;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      strokeHorizontalOffsetRule(
        ctx,
        0,
        ruleRightEnd,
        firstRuleY,
        lighting.ruleWaveAmpPx,
        lighting.ruleWavePhase,
        0
      );
      if (
        paper.hasDoubleTopRule ||
        paper.pattern === 'assignment-sheet' ||
        paper.pattern === 'exam-sheet' ||
        paper.pattern === 'slightly-gray' ||
        paper.pattern === 'practical' ||
        paper.pattern === 'bluebook'
      ) {
        strokeHorizontalOffsetRule(
          ctx,
          0,
          ruleRightEnd,
          firstRuleY - 3.3,
          lighting.ruleWaveAmpPx,
          lighting.ruleWavePhase,
          0
        );
      }
      ctx.stroke();
      ctx.restore();
    }

    if (paper.pattern === 'iam-script') {
      ctx.save();
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.24)';
      ctx.lineWidth = 0.8;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(widthPx - marginRightPx + 6, firstRuleY);
      ctx.lineTo(widthPx - marginRightPx + 6, visualBottomRuleY);
      ctx.stroke();
      ctx.restore();
    }

    if (paper.pattern === 'cornell') {
      ctx.save();
      ctx.strokeStyle = paper.marginLineColor;
      ctx.globalAlpha = 0.84;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, lastContentRuleY + 4);
      ctx.lineTo(ruleRightEnd, lastContentRuleY + 4);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Marbled & sewn charcoal composition spine
  if (paper.pattern === 'composition') {
    ctx.save();
    const spineGrad = ctx.createLinearGradient(0, 0, 15, 0);
    spineGrad.addColorStop(0, '#182234');
    spineGrad.addColorStop(0.65, '#24324B');
    spineGrad.addColorStop(1, '#111827');
    ctx.fillStyle = spineGrad;
    ctx.fillRect(0, 0, 14.5, heightPx);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    for (let y = 10; y < heightPx - 8; y += 18) {
      ctx.fillRect(4.5, y, 1.8, 9);
    }
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.26)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(15, heightPx);
    ctx.stroke();

    // Subtle gutter fold highlight just outside composition spine
    const gutter = ctx.createLinearGradient(15, 0, 26, 0);
    gutter.addColorStop(0, 'rgba(15, 23, 42, 0.08)');
    gutter.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = gutter;
    ctx.fillRect(15, 0, 11, heightPx);
    ctx.restore();
  }

  // Left vertical margin rules (offset-printed double or single rose/blue rule)
  const marginX = getLeftMarginRuleX(geometry, paper);
  if (settings.showLeftMarginLine && paper.showLeftMarginLine) {
    ctx.save();
    ctx.strokeStyle = paper.marginLineColor;
    ctx.globalAlpha = paper.pattern === 'iam-grid' ? 0.56 : 0.85;
    ctx.lineWidth = 1.02;
    ctx.beginPath();
    ctx.moveTo(marginX, 0);
    ctx.lineTo(marginX, heightPx);
    ctx.stroke();

    if (paper.doubleMarginLine) {
      ctx.beginPath();
      ctx.moveTo(marginX - 4.2, 0);
      ctx.lineTo(marginX - 4.2, heightPx);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Printed Topic & Date header bar on University Assignment Sheets (like authentic college pad sheets)
  if (paper.hasTopicDateBox) {
    const boxX = marginX + 10;
    const boxW = Math.max(240, widthPx - marginRightPx - boxX - 6);
    const boxH = 26;
    const boxY = Math.max(22, firstRuleY - boxH - 10);
    ctx.save();
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.52)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 0.88;
    ctx.beginPath();
    ctx.rect(boxX, boxY, boxW, boxH);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '600 9.5px sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Topic', boxX + 8, boxY + 18);

    const topicLineX1 = boxX + 40;
    const dateLabelX = boxX + boxW - 148;
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.42)';
    ctx.beginPath();
    ctx.moveTo(topicLineX1, boxY + 19.5);
    ctx.lineTo(dateLabelX - 10, boxY + 19.5);
    ctx.stroke();

    ctx.fillText('Date', dateLabelX, boxY + 18);
    ctx.beginPath();
    ctx.moveTo(dateLabelX + 26, boxY + 19.5);
    ctx.lineTo(boxX + boxW - 8, boxY + 19.5);
    ctx.stroke();
    ctx.restore();
  }

  // Printed top-right Page No. / Date offset stamp box (matches real photographed register sheets)
  if (paper.hasTopRightPageBox) {
    const boxW = 136;
    const boxH = 36;
    const boxX = widthPx - marginRightPx - boxW;
    const boxY = Math.max(8, firstRuleY - boxH - 8);
    ctx.save();
    ctx.strokeStyle = paper.marginLineColor;
    ctx.globalAlpha = 0.82;
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 4.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(boxX + 3.5, boxY + boxH * 0.5);
    ctx.lineTo(boxX + boxW - 3.5, boxY + boxH * 0.5);
    ctx.stroke();

    ctx.globalAlpha = 0.88;
    ctx.fillStyle = paper.marginLineColor;
    ctx.font = '600 8.5px sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Page No. :', boxX + 6, boxY + 13);
    ctx.fillText('Date :', boxX + 6, boxY + 30);

    // Delicate faint write-in baseline dots
    ctx.strokeStyle = paper.marginLineColor;
    ctx.globalAlpha = 0.25;
    ctx.setLineDash([1.5, 2]);
    ctx.beginPath();
    ctx.moveTo(boxX + 52, boxY + 14.5);
    ctx.lineTo(boxX + boxW - 7, boxY + 14.5);
    ctx.moveTo(boxX + 36, boxY + 31.5);
    ctx.lineTo(boxX + boxW - 7, boxY + 31.5);
    ctx.stroke();
    ctx.restore();
  }

  // Printed Q. No. cue on formal Exam Booklet / Bluebook sheets
  if (
    (paper.pattern === 'exam-sheet' || paper.pattern === 'bluebook') &&
    marginX > 52
  ) {
    ctx.save();
    ctx.fillStyle = paper.marginLineColor;
    ctx.globalAlpha = 0.72;
    ctx.font = '600 8px sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Q. No.', Math.max(12, marginX - 38), firstRuleY - 7);
    ctx.restore();
  }

  drawBindingDetails(ctx, geometry, paper, pageNumber, 1);

  // Subtle underlying stack/next-sheet sliver along outer right edge (like photographed notebooks & pads)
  if (edgeProfile.hasPadStackSliver && lighting.underlyingStackSide === 'right') {
    const sw = lighting.underlyingStackWidthPx;
    ctx.save();
    // Thin dark sheet edge shadow cast onto the sheet beneath it
    const edgeDrop = ctx.createLinearGradient(
      widthPx - sw - 2,
      0,
      widthPx - sw + 1.5,
      0
    );
    edgeDrop.addColorStop(0, 'rgba(15, 23, 42, 0)');
    edgeDrop.addColorStop(0.55, 'rgba(15, 23, 42, 0.14)');
    edgeDrop.addColorStop(1, 'rgba(15, 23, 42, 0.04)');
    ctx.fillStyle = edgeDrop;
    ctx.fillRect(widthPx - sw - 2, 0, 4, heightPx);

    // Subtle paler/cooler underlying sheet edge sliver + faint continuation rules
    ctx.fillStyle = 'rgba(218, 222, 228, 0.48)';
    ctx.fillRect(widthPx - sw, 0, sw, heightPx);

    if (
      paper.pattern !== 'plain' &&
      paper.pattern !== 'linen' &&
      paper.pattern !== 'dotted' &&
      paper.pattern !== 'graph'
    ) {
      ctx.strokeStyle = paper.lineColor;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      for (let y = firstRuleY + 2; y <= visualBottomRuleY; y += lineHeightPx) {
        ctx.moveTo(widthPx - sw + 0.5, y);
        ctx.lineTo(widthPx, y + 0.5);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}

const cachedCleanSheetMap = new Map<string, HTMLCanvasElement>();

function drawPerPageAmbientLighting(
  ctx: CanvasRenderingContext2D,
  geometry: PageGeometry,
  paper: PaperTemplate,
  pageNumber: number,
  wearMode: PaperWearMode,
  lighting: SheetLightingProfile
) {
  const { widthPx, heightPx } = geometry;
  const rng = createRng(
    hashStr(`ambient-${paper.id}-p${pageNumber}-${wearMode}`)
  );

  ctx.save();
  // Soft asymmetric overhead desk/window illumination (subtle bright zone + corner falloff)
  ctx.globalCompositeOperation = 'multiply';
  const lampGrad = ctx.createRadialGradient(
    lighting.lampSpotX,
    lighting.lampSpotY,
    lighting.lampInnerRadius,
    lighting.lampSpotX,
    lighting.lampSpotY,
    lighting.lampOuterRadius
  );
  lampGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  lampGrad.addColorStop(0.64, 'rgba(250, 249, 246, 0.99)');
  lampGrad.addColorStop(
    1,
    `rgba(238, 240, 244, ${(1 - lighting.cornerShadeAlpha[2] * 0.55).toFixed(3)})`
  );
  ctx.fillStyle = lampGrad;
  ctx.fillRect(0, 0, widthPx, heightPx);

  // Subtle directional desk-light falloff ("real pic" gentle uneven light side-to-side)
  const x0 = lighting.diagonalTiltX >= 0 ? 0 : widthPx;
  const y0 = lighting.diagonalTiltY >= 0 ? 0 : heightPx;
  const dirGrad = ctx.createLinearGradient(x0, y0, widthPx - x0, heightPx - y0);
  dirGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  dirGrad.addColorStop(
    1,
    `rgba(239, 240, 244, ${(1 - lighting.cornerShadeAlpha[3] * 0.65).toFixed(3)})`
  );
  ctx.fillStyle = dirGrad;
  ctx.fillRect(0, 0, widthPx, heightPx);

  // Delicate outer paper bevel edge shadow (keeps sheet feeling physically detached)
  const edgePx = lighting.edgeShadowPx;
  const edgeA = lighting.edgeShadowAlpha * 0.62;
  const topEdge = ctx.createLinearGradient(0, 0, 0, edgePx * 1.5);
  topEdge.addColorStop(0, `rgba(100, 116, 139, ${edgeA.toFixed(3)})`);
  topEdge.addColorStop(1, 'rgba(100, 116, 139, 0)');
  ctx.fillStyle = topEdge;
  ctx.fillRect(0, 0, widthPx, edgePx * 1.5);

  const bottomEdge = ctx.createLinearGradient(
    0,
    heightPx,
    0,
    heightPx - edgePx * 1.8
  );
  bottomEdge.addColorStop(0, `rgba(71, 85, 105, ${(edgeA * 1.15).toFixed(3)})`);
  bottomEdge.addColorStop(1, 'rgba(71, 85, 105, 0)');
  ctx.fillStyle = bottomEdge;
  ctx.fillRect(0, heightPx - edgePx * 1.8, widthPx, edgePx * 1.8);

  const leftEdge = ctx.createLinearGradient(0, 0, edgePx * 1.6, 0);
  leftEdge.addColorStop(0, `rgba(71, 85, 105, ${(edgeA * 1.1).toFixed(3)})`);
  leftEdge.addColorStop(1, 'rgba(71, 85, 105, 0)');
  ctx.fillStyle = leftEdge;
  ctx.fillRect(0, 0, edgePx * 1.6, heightPx);

  // Tiny subtle per-page organic dust/cellulose flecks so consecutive pages differ slightly
  ctx.globalCompositeOperation = 'source-over';
  const microCount = wearMode === 'clean' ? 18 : 34;
  for (let i = 0; i < microCount; i++) {
    const sx = rng() * widthPx;
    const sy = rng() * heightPx;
    ctx.fillStyle = `rgba(92, 86, 78, ${(0.018 + rng() * 0.025).toFixed(3)})`;
    ctx.fillRect(sx, sy, 0.8 + rng() * 0.6, 0.8 + rng() * 0.6);
  }
  ctx.restore();
}

function drawPaperFoldsAndWear(
  ctx: CanvasRenderingContext2D,
  geometry: PageGeometry,
  pageNumber: number,
  wearMode: PaperWearMode,
  realismSeed: number
): PageFoldProfile {
  const { widthPx, heightPx } = geometry;
  const foldProfile = computePageFoldProfile({
    widthPx,
    heightPx,
    pageNumber,
    wearMode,
    realismSeed,
  });
  if (wearMode === 'clean') return foldProfile;

  const rng = createRng(
    hashStr(`wear-overlay-${pageNumber}-${wearMode}-${realismSeed}`)
  );
  ctx.save();

  for (const fold of foldProfile.lines) {
    const dx = fold.x2 - fold.x1;
    const dy = fold.y2 - fold.y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const halfBand = 11;
    const midX = (fold.x1 + fold.x2) * 0.5;
    const midY = (fold.y1 + fold.y2) * 0.5;

    const bandGrad = ctx.createLinearGradient(
      midX - nx * halfBand,
      midY - ny * halfBand,
      midX + nx * halfBand,
      midY + ny * halfBand
    );
    bandGrad.addColorStop(0, 'rgba(71, 85, 105, 0)');
    bandGrad.addColorStop(
      0.44,
      `rgba(71, 85, 105, ${(0.03 * fold.strength).toFixed(3)})`
    );
    bandGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.36)');
    bandGrad.addColorStop(
      0.56,
      `rgba(51, 65, 85, ${(0.045 * fold.strength).toFixed(3)})`
    );
    bandGrad.addColorStop(1, 'rgba(51, 65, 85, 0)');

    ctx.fillStyle = bandGrad;
    ctx.beginPath();
    ctx.moveTo(fold.x1 - nx * halfBand, fold.y1 - ny * halfBand);
    ctx.lineTo(fold.x2 - nx * halfBand, fold.y2 - ny * halfBand);
    ctx.lineTo(fold.x2 + nx * halfBand, fold.y2 + ny * halfBand);
    ctx.lineTo(fold.x1 + nx * halfBand, fold.y1 + ny * halfBand);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = `rgba(100, 116, 139, ${(0.075 * fold.strength).toFixed(3)})`;
    ctx.lineWidth = 0.65;
    const steps = Math.max(8, Math.round(len / 34));
    ctx.beginPath();
    ctx.moveTo(fold.x1, fold.y1);
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const px = fold.x1 + dx * t + nx * (rng() - 0.5) * 1.0;
      const py = fold.y1 + dy * t + ny * (rng() - 0.5) * 1.0;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  for (const cf of foldProfile.cornerFolds) {
    const s = cf.sizePx;
    let cx1 = 0;
    let cy1 = 0;
    let cx2 = 0;
    let cy2 = 0;
    let tipX = 0;
    let tipY = 0;
    if (cf.corner === 'top-right') {
      cx1 = widthPx - s;
      cy1 = 0;
      cx2 = widthPx;
      cy2 = s;
      tipX = widthPx;
      tipY = 0;
    } else if (cf.corner === 'bottom-right') {
      cx1 = widthPx - s;
      cy1 = heightPx;
      cx2 = widthPx;
      cy2 = heightPx - s;
      tipX = widthPx;
      tipY = heightPx;
    } else {
      cx1 = 0;
      cy1 = heightPx - s;
      cx2 = s;
      cy2 = heightPx;
      tipX = 0;
      tipY = heightPx;
    }

    const cornerShade = ctx.createLinearGradient(
      (cx1 + cx2) * 0.5,
      (cy1 + cy2) * 0.5,
      tipX,
      tipY
    );
    cornerShade.addColorStop(
      0,
      `rgba(71, 85, 105, ${(0.05 * cf.strength).toFixed(3)})`
    );
    cornerShade.addColorStop(1, 'rgba(148, 163, 184, 0.01)');
    ctx.fillStyle = cornerShade;
    ctx.beginPath();
    ctx.moveTo(cx1, cy1);
    ctx.lineTo(cx2, cy2);
    ctx.lineTo(tipX, tipY);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = `rgba(100, 116, 139, ${(0.12 * cf.strength).toFixed(3)})`;
    ctx.lineWidth = 0.72;
    ctx.beginPath();
    ctx.moveTo(cx1, cy1);
    ctx.quadraticCurveTo(
      (cx1 + cx2) * 0.5 + (rng() - 0.5) * 2.5,
      (cy1 + cy2) * 0.5 + (rng() - 0.5) * 2.5,
      cx2,
      cy2
    );
    ctx.stroke();
  }

  ctx.restore();
  return foldProfile;
}

/**
 * Renders single-sheet notebook paper with cached base stock + rulings and per-page
 * ambient paper lighting, subtle bow wave, pad edge depth, and folds/wear.
 */
export function drawSingleSheetPaperBackground(
  ctx: CanvasRenderingContext2D,
  geometry: PageGeometry,
  paper: PaperTemplate,
  settings: AssignmentSettings,
  pageNumber: number,
  clonedBgImage?: HTMLImageElement | null
): PageFoldProfile {
  const { widthPx, heightPx } = geometry;
  const wearMode: PaperWearMode = settings.paperWear ?? 'clean';
  const realismSeed = settings.realismSeed ?? 1;
  const clone = settings.clonedHandwriting;

  const lighting = computeSheetLightingProfile({
    widthPx,
    heightPx,
    pageNumber,
    realismSeed,
    paperPattern: paper.pattern,
    wearMode,
  });

  if (
    clone?.enabled &&
    clone.renderMode === 'exact-page' &&
    clonedBgImage &&
    clonedBgImage.naturalWidth > 0
  ) {
    ctx.fillStyle = clone.extractedPaperHex || paper.backgroundHex;
    ctx.fillRect(0, 0, widthPx, heightPx);
    ctx.drawImage(clonedBgImage, 0, 0, widthPx, heightPx);
    return drawPaperFoldsAndWear(
      ctx,
      geometry,
      pageNumber,
      wearMode,
      realismSeed
    );
  }

  // Use offscreen single-sheet base cache when clean (instant blit) + lightweight per-page ambient light
  if (wearMode === 'clean' && typeof document !== 'undefined') {
    const cacheKey = `v2|${paper.id}|${widthPx}x${heightPx}|${geometry.marginTopPx},${geometry.marginRightPx},${geometry.marginBottomPx},${geometry.marginLeftPx}|${geometry.headerPx},${geometry.footerPx},${geometry.lineHeightPx}|${settings.showLeftMarginLine}`;
    let sheet = cachedCleanSheetMap.get(cacheKey);
    if (!sheet) {
      sheet = document.createElement('canvas');
      sheet.width = widthPx;
      sheet.height = heightPx;
      const sctx = sheet.getContext('2d');
      if (sctx) {
        drawCleanSheetStockAndRuling(
          sctx,
          geometry,
          paper,
          settings,
          1,
          'clean',
          lighting
        );
        if (cachedCleanSheetMap.size > 16) {
          const oldest = cachedCleanSheetMap.keys().next().value;
          if (oldest) cachedCleanSheetMap.delete(oldest);
        }
        cachedCleanSheetMap.set(cacheKey, sheet);
      }
    }
    if (sheet) {
      ctx.drawImage(sheet, 0, 0, widthPx, heightPx);
      drawPerPageAmbientLighting(
        ctx,
        geometry,
        paper,
        pageNumber,
        'clean',
        lighting
      );
      return computePageFoldProfile({
        widthPx,
        heightPx,
        pageNumber,
        wearMode: 'clean',
        realismSeed,
      });
    }
  }

  drawCleanSheetStockAndRuling(
    ctx,
    geometry,
    paper,
    settings,
    pageNumber,
    wearMode,
    lighting
  );
  drawPerPageAmbientLighting(
    ctx,
    geometry,
    paper,
    pageNumber,
    wearMode,
    lighting
  );
  return drawPaperFoldsAndWear(
    ctx,
    geometry,
    pageNumber,
    wearMode,
    realismSeed
  );
}
