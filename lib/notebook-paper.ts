import { PageGeometry } from './page-fitting';
import {
  PageFoldProfile,
  computePageFoldProfile,
} from './handwriting-realism';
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

  const size = 320;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const tctx = c.getContext('2d');
  if (!tctx) return null;

  const img = tctx.createImageData(size, size);
  const data = img.data;
  const rng = createRng(20261203);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const macro =
        Math.sin(x * 0.055 + y * 0.032) * 3.0 +
        Math.cos(x * 0.025 - y * 0.068) * 2.5;
      const fine = (rng() - 0.5) * 14;
      const v = Math.max(214, Math.min(255, Math.round(246 + macro + fine)));
      data[idx] = v;
      data[idx + 1] = Math.max(210, v - 1);
      data[idx + 2] = Math.max(204, v - 2);
      data[idx + 3] = 255;
    }
  }
  tctx.putImageData(img, 0, 0);

  tctx.save();
  tctx.lineWidth = 0.5;
  for (let i = 0; i < 120; i++) {
    const fx = rng() * size;
    const fy = rng() * size;
    const len = 3 + rng() * 7;
    const ang = rng() * Math.PI * 2;
    tctx.strokeStyle =
      rng() > 0.45
        ? `rgba(148, 138, 124, ${(0.024 + rng() * 0.028).toFixed(3)})`
        : `rgba(255, 255, 255, ${(0.06 + rng() * 0.07).toFixed(3)})`;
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
    wearMode === 'creased' ? 1.35 : wearMode === 'subtle' ? 0.95 : 0.28;
  const intensity = (paper.grainIntensity ?? 0.85) * wearMultiplier;
  const rng = createRng(hashStr(`paper-${paper.id}-p${pageNumber}-${wearMode}`));

  const toothTile = getCellulosePatternCanvas();
  if (toothTile) {
    const toothPattern = ctx.createPattern(toothTile, 'repeat');
    if (toothPattern) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = Math.min(
        0.36,
        (isClean ? 0.14 : 0.24) * (paper.grainIntensity ?? 0.85)
      );
      ctx.translate(-Math.round(rng() * 140), -Math.round(rng() * 140));
      ctx.fillStyle = toothPattern;
      ctx.fillRect(0, 0, widthPx + 200, heightPx + 200);
      ctx.restore();
    }
  }

  if (!isClean) {
    const vignette = ctx.createRadialGradient(
      widthPx * 0.48,
      heightPx * 0.46,
      Math.min(widthPx, heightPx) * 0.32,
      widthPx * 0.5,
      heightPx * 0.5,
      Math.max(widthPx, heightPx) * 0.8
    );
    vignette.addColorStop(0, 'rgba(255, 255, 255, 0.03)');
    vignette.addColorStop(0.75, 'rgba(148, 163, 184, 0.01)');
    vignette.addColorStop(1, `rgba(100, 116, 139, ${(0.03 * wearMultiplier).toFixed(3)})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, widthPx, heightPx);
  }

  if (paper.pattern === 'linen') {
    ctx.save();
    ctx.strokeStyle = 'rgba(180, 168, 148, 0.075)';
    ctx.lineWidth = 0.5;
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

  const speckCount = Math.round((isClean ? 240 : 540) * intensity);
  ctx.save();
  for (let i = 0; i < speckCount; i++) {
    const x = rng() * widthPx;
    const y = rng() * heightPx;
    const isLight = rng() > 0.6;
    ctx.fillStyle = isLight
      ? `rgba(255, 255, 255, ${(0.07 + rng() * 0.09).toFixed(2)})`
      : `rgba(115, 108, 98, ${(0.012 + rng() * 0.02 * intensity).toFixed(3)})`;
    const r = 0.4 + rng() * 0.8;
    ctx.fillRect(x, y, r, r);
  }

  const fiberCount = Math.round((isClean ? 42 : 90) * intensity);
  ctx.lineWidth = 0.48;
  for (let i = 0; i < fiberCount; i++) {
    const x = rng() * widthPx;
    const y = rng() * heightPx;
    const len = 2.5 + rng() * 6;
    const angle = rng() * Math.PI * 2;
    ctx.strokeStyle = `rgba(110, 102, 92, ${(0.015 + rng() * 0.022 * intensity).toFixed(3)})`;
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
  paper: PaperTemplate
) {
  const { heightPx } = geometry;

  if (paper.hasBinderHoles) {
    const holeX = 28;
    const holeYs = [heightPx * 0.16, heightPx * 0.5, heightPx * 0.84];
    const radius = 10.5;
    ctx.save();
    for (const hy of holeYs) {
      ctx.beginPath();
      ctx.arc(holeX, hy, radius + 1.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(100, 116, 139, 0.18)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(holeX, hy, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#F1F5F9';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(holeX, hy, radius, Math.PI * 0.85, Math.PI * 1.85);
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  if (paper.hasSpiralWire) {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 0.8;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(36, 0);
    ctx.lineTo(36, heightPx);
    ctx.stroke();
    ctx.setLineDash([]);

    const step = 30;
    for (let y = 28; y < heightPx - 20; y += step) {
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.roundRect(17, y - 4, 10, 8, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, y + 2);
      ctx.bezierCurveTo(10, y - 3, 21, y - 2, 23, y + 1);
      ctx.stroke();

      const wireGrad = ctx.createLinearGradient(0, y - 4, 24, y + 3);
      wireGrad.addColorStop(0, '#64748B');
      wireGrad.addColorStop(0.5, '#CBD5E1');
      wireGrad.addColorStop(1, '#475569');
      ctx.strokeStyle = wireGrad;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(10, y - 5, 21, y - 4, 23, y - 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawCleanSheetStockAndRuling(
  ctx: CanvasRenderingContext2D,
  geometry: PageGeometry,
  paper: PaperTemplate,
  settings: AssignmentSettings,
  pageNumber: number,
  wearMode: PaperWearMode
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

  ctx.fillStyle = paper.backgroundHex;
  ctx.fillRect(0, 0, widthPx, heightPx);

  drawPaperTexture(ctx, geometry, paper, pageNumber, wearMode);

  const firstRuleY = marginTopPx + headerPx;
  const lastContentRuleY = heightPx - marginBottomPx - footerPx;
  const visualBottomRuleY = Math.min(
    heightPx - Math.max(12, Math.round(marginBottomPx * 0.45)),
    lastContentRuleY + lineHeightPx * 0.85
  );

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
    ctx.strokeStyle = paper.lineColor;
    ctx.lineWidth =
      paper.pattern === 'millimeter'
        ? 0.5
        : paper.pattern === 'iam-grid'
        ? 0.72
        : 0.65;
    ctx.beginPath();
    for (let x = 0; x <= widthPx; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, heightPx);
    }
    for (let y = 0; y <= heightPx; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(widthPx, y);
    }
    ctx.stroke();

    if (
      paper.pattern === 'engineering' ||
      paper.pattern === 'millimeter' ||
      paper.pattern === 'iam-grid'
    ) {
      const majorMult = paper.pattern === 'iam-grid' ? 4 : 5;
      ctx.strokeStyle = paper.marginLineColor;
      ctx.globalAlpha = paper.pattern === 'iam-grid' ? 0.34 : 1;
      ctx.lineWidth = paper.pattern === 'iam-grid' ? 0.85 : 0.9;
      ctx.beginPath();
      for (let x = 0; x <= widthPx; x += step * majorMult) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, heightPx);
      }
      for (let y = 0; y <= heightPx; y += step * majorMult) {
        ctx.moveTo(0, y);
        ctx.lineTo(widthPx, y);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (paper.pattern === 'iam-grid') {
      ctx.save();
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)';
      ctx.lineWidth = 0.85;
      for (let y = firstRuleY; y <= visualBottomRuleY; y += lineHeightPx) {
        ctx.beginPath();
        ctx.moveTo(marginLeftPx - 14, y);
        ctx.lineTo(marginLeftPx - 6, y);
        ctx.stroke();
      }
      ctx.restore();
    }
  } else if (paper.pattern === 'dotted') {
    const step = 20;
    ctx.fillStyle = paper.lineColor;
    for (let y = firstRuleY; y <= visualBottomRuleY; y += step) {
      for (let x = marginLeftPx; x <= widthPx - marginRightPx; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 0.95, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (paper.pattern !== 'plain' && paper.pattern !== 'linen') {
    ctx.save();
    ctx.strokeStyle = paper.lineColor;
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 0.78;
    ctx.beginPath();
    for (let y = firstRuleY; y <= visualBottomRuleY; y += lineHeightPx) {
      ctx.moveTo(0, y);
      ctx.lineTo(widthPx, y);
    }
    ctx.stroke();
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    for (let y = firstRuleY; y <= visualBottomRuleY; y += lineHeightPx) {
      ctx.moveTo(0, y + 0.15);
      ctx.lineTo(widthPx, y + 0.15);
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
      ctx.globalAlpha = paper.pattern === 'iam-script' ? 0.52 : 0.82;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(0, firstRuleY);
      ctx.lineTo(widthPx, firstRuleY);
      if (
        paper.hasDoubleTopRule ||
        paper.pattern === 'assignment-sheet' ||
        paper.pattern === 'exam-sheet' ||
        paper.pattern === 'slightly-gray' ||
        paper.pattern === 'practical' ||
        paper.pattern === 'bluebook'
      ) {
        ctx.moveTo(0, firstRuleY - 3.2);
        ctx.lineTo(widthPx, firstRuleY - 3.2);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (paper.pattern === 'iam-script') {
      ctx.save();
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.22)';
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
      ctx.globalAlpha = 0.82;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, lastContentRuleY + 4);
      ctx.lineTo(widthPx, lastContentRuleY + 4);
      ctx.stroke();
      ctx.restore();
    }
  }

  if (paper.pattern === 'composition') {
    ctx.save();
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(0, 0, 14, heightPx);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    for (let y = 10; y < heightPx - 8; y += 18) {
      ctx.fillRect(4, y, 2, 9);
    }
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(14.5, 0);
    ctx.lineTo(14.5, heightPx);
    ctx.stroke();
    ctx.restore();
  }

  const marginX = getLeftMarginRuleX(geometry, paper);
  if (settings.showLeftMarginLine && paper.showLeftMarginLine) {
    ctx.save();
    ctx.strokeStyle = paper.marginLineColor;
    ctx.globalAlpha = paper.pattern === 'iam-grid' ? 0.55 : 0.84;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(marginX, 0);
    ctx.lineTo(marginX, heightPx);
    ctx.stroke();

    if (paper.doubleMarginLine) {
      ctx.beginPath();
      ctx.moveTo(marginX - 4, 0);
      ctx.lineTo(marginX - 4, heightPx);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (paper.hasTopicDateBox) {
    const boxX = marginX + 10;
    const boxW = Math.max(240, widthPx - marginRightPx - boxX - 4);
    const boxH = 26;
    const boxY = Math.max(22, firstRuleY - boxH - 10);
    ctx.save();
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.rect(boxX, boxY, boxW, boxH);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = '500 9.5px sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Topic', boxX + 8, boxY + 18);

    const topicLineX1 = boxX + 38;
    const dateLabelX = boxX + boxW - 148;
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)';
    ctx.beginPath();
    ctx.moveTo(topicLineX1, boxY + 19);
    ctx.lineTo(dateLabelX - 10, boxY + 19);
    ctx.stroke();

    ctx.fillText('Date', dateLabelX, boxY + 18);
    ctx.beginPath();
    ctx.moveTo(dateLabelX + 26, boxY + 19);
    ctx.lineTo(boxX + boxW - 8, boxY + 19);
    ctx.stroke();
    ctx.restore();
  }

  if (paper.hasTopRightPageBox) {
    const boxW = 136;
    const boxH = 36;
    const boxX = widthPx - marginRightPx - boxW;
    const boxY = Math.max(8, firstRuleY - boxH - 8);
    ctx.save();
    ctx.strokeStyle = paper.marginLineColor;
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(boxX + 3, boxY + boxH * 0.5);
    ctx.lineTo(boxX + boxW - 3, boxY + boxH * 0.5);
    ctx.stroke();

    ctx.globalAlpha = 0.85;
    ctx.fillStyle = paper.marginLineColor;
    ctx.font = '500 8.5px sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Page No. :', boxX + 6, boxY + 13);
    ctx.fillText('Date :', boxX + 6, boxY + 30);
    ctx.restore();
  }

  drawBindingDetails(ctx, geometry, paper);
}

const cachedCleanSheetMap = new Map<string, HTMLCanvasElement>();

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

  const rng = createRng(hashStr(`wear-overlay-${pageNumber}-${wearMode}-${realismSeed}`));
  ctx.save();

  for (const fold of foldProfile.lines) {
    const dx = fold.x2 - fold.x1;
    const dy = fold.y2 - fold.y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const halfBand = 10;
    const midX = (fold.x1 + fold.x2) * 0.5;
    const midY = (fold.y1 + fold.y2) * 0.5;

    const bandGrad = ctx.createLinearGradient(
      midX - nx * halfBand,
      midY - ny * halfBand,
      midX + nx * halfBand,
      midY + ny * halfBand
    );
    bandGrad.addColorStop(0, 'rgba(71, 85, 105, 0)');
    bandGrad.addColorStop(0.44, `rgba(71, 85, 105, ${(0.03 * fold.strength).toFixed(3)})`);
    bandGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.34)');
    bandGrad.addColorStop(0.56, `rgba(51, 65, 85, ${(0.045 * fold.strength).toFixed(3)})`);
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
    cornerShade.addColorStop(0, `rgba(71, 85, 105, ${(0.045 * cf.strength).toFixed(3)})`);
    cornerShade.addColorStop(1, 'rgba(148, 163, 184, 0.01)');
    ctx.fillStyle = cornerShade;
    ctx.beginPath();
    ctx.moveTo(cx1, cy1);
    ctx.lineTo(cx2, cy2);
    ctx.lineTo(tipX, tipY);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = `rgba(100, 116, 139, ${(0.11 * cf.strength).toFixed(3)})`;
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
 * Renders single-sheet notebook paper with cached base stock + rulings for fast multi-page rendering.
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

  if (
    clone?.enabled &&
    clone.renderMode === 'exact-page' &&
    clonedBgImage &&
    clonedBgImage.naturalWidth > 0
  ) {
    ctx.fillStyle = clone.extractedPaperHex || paper.backgroundHex;
    ctx.fillRect(0, 0, widthPx, heightPx);
    ctx.drawImage(clonedBgImage, 0, 0, widthPx, heightPx);
    return drawPaperFoldsAndWear(ctx, geometry, pageNumber, wearMode, realismSeed);
  }

  // Use offscreen single-sheet paper template cache when rendering clean sheets (instant blit)
  if (wearMode === 'clean' && typeof document !== 'undefined') {
    const cacheKey = `${paper.id}|${widthPx}x${heightPx}|${geometry.marginTopPx},${geometry.marginRightPx},${geometry.marginBottomPx},${geometry.marginLeftPx}|${geometry.headerPx},${geometry.footerPx},${geometry.lineHeightPx}|${settings.showLeftMarginLine}`;
    let sheet = cachedCleanSheetMap.get(cacheKey);
    if (!sheet) {
      sheet = document.createElement('canvas');
      sheet.width = widthPx;
      sheet.height = heightPx;
      const sctx = sheet.getContext('2d');
      if (sctx) {
        drawCleanSheetStockAndRuling(sctx, geometry, paper, settings, 1, 'clean');
        if (cachedCleanSheetMap.size > 16) {
          const oldest = cachedCleanSheetMap.keys().next().value;
          if (oldest) cachedCleanSheetMap.delete(oldest);
        }
        cachedCleanSheetMap.set(cacheKey, sheet);
      }
    }
    if (sheet) {
      ctx.drawImage(sheet, 0, 0, widthPx, heightPx);
      return computePageFoldProfile({
        widthPx,
        heightPx,
        pageNumber,
        wearMode: 'clean',
        realismSeed,
      });
    }
  }

  drawCleanSheetStockAndRuling(ctx, geometry, paper, settings, pageNumber, wearMode);
  return drawPaperFoldsAndWear(ctx, geometry, pageNumber, wearMode, realismSeed);
}
