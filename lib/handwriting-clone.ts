import {
  AssignmentSettings,
  ClonedHandwritingConfig,
  HandwritingTemplate,
  PaperTemplate,
} from './types';

export interface AnalyzedSampleMetrics {
  inkHex: string;
  paperHex: string;
  rulingHex: string;
  marginHex: string;
  hasHorizontalRulings: boolean;
  hasLeftMarginRule: boolean;
  firstRuleYRatio: number;
  lineSpacingRatio: number;
  leftMarginRatio: number;
  estimatedSlantDegrees: number;
  estimatedStrokeThickness: number;
  estimatedFontSizePx: number;
}

export interface VisionCloneStyleHints {
  baseTemplateId?: string;
  slantDegrees?: number;
  fontSizePx?: number;
  penThickness?: number;
  characterSpacing?: number;
  writingDensity?: 'compact' | 'medium' | 'spacious';
  inkHex?: string;
  questionNumberStyle?: 'Q1.' | '1)';
  includeAnswerLabel?: boolean;
  highlightHeadings?: 'none' | 'cyan';
  summary?: string;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 30,
      g: parseInt(clean[1] + clean[1], 16) || 58,
      b: parseInt(clean[2] + clean[2], 16) || 138,
    };
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return { r: 30, g: 58, b: 138 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function medianSorted(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) * 0.5
    : sorted[mid];
}

/**
 * Pure pixel-buffer analyzer for notebook handwriting samples.
 * Extracts paper stock color, pen ink hex, ruling interval, and left margin line X
 * deterministically so both unit tests and browser canvases share identical logic.
 */
export function analyzeSamplePixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): AnalyzedSampleMetrics {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const stepX = Math.max(1, Math.floor(safeW / 240));
  const stepY = Math.max(1, Math.floor(safeH / 320));

  const paperR: number[] = [];
  const paperG: number[] = [];
  const paperB: number[] = [];

  // 1. Sample brightness distribution in interior to establish clean paper tone
  const lums: number[] = [];
  const xMin = Math.floor(safeW * 0.08);
  const xMax = Math.floor(safeW * 0.92);
  const yMin = Math.floor(safeH * 0.06);
  const yMax = Math.floor(safeH * 0.94);

  for (let y = yMin; y < yMax; y += stepY) {
    for (let x = xMin; x < xMax; x += stepX) {
      const idx = (y * safeW + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      lums.push(luminance(r, g, b));
    }
  }

  const sortedLums = [...lums].sort((a, b) => a - b);
  const p65Lum =
    sortedLums[Math.min(sortedLums.length - 1, Math.floor(sortedLums.length * 0.65))] ??
    235;
  const p92Lum =
    sortedLums[Math.min(sortedLums.length - 1, Math.floor(sortedLums.length * 0.92))] ??
    248;
  const paperFloor = Math.max(120, p65Lum - 6);

  for (let y = yMin; y < yMax; y += stepY) {
    for (let x = xMin; x < xMax; x += stepX) {
      const idx = (y * safeW + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const l = luminance(r, g, b);
      if (l >= paperFloor && l <= p92Lum + 6) {
        paperR.push(r);
        paperG.push(g);
        paperB.push(b);
      }
    }
  }

  paperR.sort((a, b) => a - b);
  paperG.sort((a, b) => a - b);
  paperB.sort((a, b) => a - b);

  const pR = paperR.length > 0 ? medianSorted(paperR) : 246;
  const pG = paperG.length > 0 ? medianSorted(paperG) : 244;
  const pB = paperB.length > 0 ? medianSorted(paperB) : 239;
  const paperLum = luminance(pR, pG, pB);

  // 2. Collect dark ink strokes inside writing region (avoiding left 20% margin rule & binder edges)
  const inkR: number[] = [];
  const inkG: number[] = [];
  const inkB: number[] = [];
  const inkDarkThresh = Math.max(45, paperLum * 0.56);
  const writeXMin = Math.floor(safeW * 0.22);
  const writeXMax = Math.floor(safeW * 0.88);
  const writeYMin = Math.floor(safeH * 0.14);
  const writeYMax = Math.floor(safeH * 0.88);

  let darkPixels = 0;
  let totalSampledWrite = 0;
  for (let y = writeYMin; y < writeYMax; y += Math.max(1, Math.floor(stepY * 0.8))) {
    for (let x = writeXMin; x < writeXMax; x += Math.max(1, Math.floor(stepX * 0.8))) {
      totalSampledWrite++;
      const idx = (y * safeW + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const l = luminance(r, g, b);
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      // Exclude pinkish-red margin lines when picking handwriting ink
      const isPinkMargin = r > g + 22 && r > b + 15 && l > 110;
      if (l < inkDarkThresh && !isPinkMargin) {
        darkPixels++;
        if (chroma >= 12 || l < paperLum * 0.48) {
          inkR.push(r);
          inkG.push(g);
          inkB.push(b);
        }
      }
    }
  }

  inkR.sort((a, b) => a - b);
  inkG.sort((a, b) => a - b);
  inkB.sort((a, b) => a - b);

  const iR = inkR.length > 8 ? medianSorted(inkR) : 32;
  const iG = inkG.length > 8 ? medianSorted(inkG) : 56;
  const iB = inkB.length > 8 ? medianSorted(inkB) : 132;

  // 3. Detect horizontal notebook ruling lines via row-wise light-dip signal across quiet columns
  const rowDrop: number[] = new Array(safeH).fill(0);
  const colStep = Math.max(2, Math.floor(safeW / 120));
  for (let y = 0; y < safeH; y++) {
    let rulingHit = 0;
    let totalCols = 0;
    for (let x = Math.floor(safeW * 0.15); x < Math.floor(safeW * 0.9); x += colStep) {
      totalCols++;
      const idx = (y * safeW + x) * 4;
      const l = luminance(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
      const diff = paperLum - l;
      // Rulings are moderately darker than paper (12..85 lum units) across the whole width
      if (diff >= 10 && diff <= 95) {
        rulingHit++;
      }
    }
    rowDrop[y] = totalCols > 0 ? rulingHit / totalCols : 0;
  }

  const ruleYs: number[] = [];
  const minGap = Math.max(10, Math.round(safeH * 0.016));
  const ySearchStart = Math.floor(safeH * 0.06);
  const ySearchEnd = Math.floor(safeH * 0.94);

  for (let y = ySearchStart; y < ySearchEnd; y++) {
    const score = rowDrop[y];
    if (score >= 0.38) {
      // Local peak within +-3 rows
      let isPeak = true;
      for (let dy = -3; dy <= 3; dy++) {
        const ny = y + dy;
        if (ny >= 0 && ny < safeH && rowDrop[ny] > score) {
          isPeak = false;
          break;
        }
      }
      if (isPeak) {
        if (ruleYs.length === 0 || y - ruleYs[ruleYs.length - 1] >= minGap) {
          ruleYs.push(y);
        }
      }
    }
  }

  // Compute robust median spacing between consecutive detected horizontal rulings
  const gaps: number[] = [];
  for (let i = 1; i < ruleYs.length; i++) {
    const g = ruleYs[i] - ruleYs[i - 1];
    if (g >= safeH * 0.018 && g <= safeH * 0.08) {
      gaps.push(g);
    }
  }
  gaps.sort((a, b) => a - b);

  const hasHorizontalRulings = gaps.length >= 3;
  const medianGapPx = hasHorizontalRulings
    ? medianSorted(gaps)
    : Math.round(safeH * 0.032);
  const lineSpacingRatio = Math.max(0.02, Math.min(0.065, medianGapPx / safeH));
  const firstRuleYRatio =
    hasHorizontalRulings && ruleYs.length > 0
      ? Math.max(0.05, Math.min(0.24, ruleYs[0] / safeH))
      : 0.115;

  // Estimate ruling color around detected ruling rows
  let rulingHex = '#9BB5D6';
  if (hasHorizontalRulings && ruleYs.length > 1) {
    const sampleY = ruleYs[Math.min(2, ruleYs.length - 1)];
    const rVals: number[] = [];
    const gVals: number[] = [];
    const bVals: number[] = [];
    for (let x = Math.floor(safeW * 0.25); x < Math.floor(safeW * 0.85); x += colStep) {
      const idx = (sampleY * safeW + x) * 4;
      const l = luminance(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
      const diff = paperLum - l;
      if (diff >= 10 && diff <= 95) {
        rVals.push(rgba[idx]);
        gVals.push(rgba[idx + 1]);
        bVals.push(rgba[idx + 2]);
      }
    }
    if (rVals.length > 4) {
      rVals.sort((a, b) => a - b);
      gVals.sort((a, b) => a - b);
      bVals.sort((a, b) => a - b);
      rulingHex = rgbToHex(
        medianSorted(rVals),
        medianSorted(gVals),
        medianSorted(bVals)
      );
    }
  }

  // 4. Detect left vertical margin rule in [7% .. 24%] width band
  let bestMarginCol = -1;
  let bestMarginScore = 0;
  let bestMarginHex = '#D98292';
  const mColStart = Math.floor(safeW * 0.07);
  const mColEnd = Math.floor(safeW * 0.25);
  const ySampleStep = Math.max(2, Math.floor(safeH / 160));

  for (let x = mColStart; x <= mColEnd; x++) {
    let hits = 0;
    let total = 0;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    for (let y = Math.floor(safeH * 0.1); y < Math.floor(safeH * 0.9); y += ySampleStep) {
      total++;
      const idx = (y * safeW + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const l = luminance(r, g, b);
      const diff = paperLum - l;
      const reddish = r > g + 8 && r > b + 4;
      if ((diff >= 12 && diff <= 115) || (reddish && diff >= 6)) {
        hits++;
        sumR += r;
        sumG += g;
        sumB += b;
      }
    }
    const score = total > 0 ? hits / total : 0;
    if (score > bestMarginScore) {
      bestMarginScore = score;
      bestMarginCol = x;
      if (hits > 0) {
        bestMarginHex = rgbToHex(sumR / hits, sumG / hits, sumB / hits);
      }
    }
  }

  const hasLeftMarginRule = bestMarginScore >= 0.42 && bestMarginCol > 0;
  const leftMarginRatio = hasLeftMarginRule
    ? Math.max(0.08, Math.min(0.24, (bestMarginCol + Math.round(safeW * 0.012)) / safeW))
    : 0.135;

  // 5. Estimate ink density -> stroke thickness & font size tuned to detected ruling height
  const inkCoverage = totalSampledWrite > 0 ? darkPixels / totalSampledWrite : 0.04;
  const estimatedStrokeThickness = Number(
    Math.max(0.86, Math.min(1.18, 0.9 + inkCoverage * 2.1)).toFixed(2)
  );
  const referenceLineHeightAtA4 = lineSpacingRatio * 1123;
  const estimatedFontSizePx = Math.round(
    Math.max(16, Math.min(25, referenceLineHeightAtA4 * 0.62))
  );

  return {
    inkHex: rgbToHex(iR, iG, iB),
    paperHex: rgbToHex(pR, pG, pB),
    rulingHex,
    marginHex: bestMarginHex,
    hasHorizontalRulings,
    hasLeftMarginRule,
    firstRuleYRatio: Number(firstRuleYRatio.toFixed(4)),
    lineSpacingRatio: Number(lineSpacingRatio.toFixed(4)),
    leftMarginRatio: Number(leftMarginRatio.toFixed(4)),
    estimatedSlantDegrees: -1.8,
    estimatedStrokeThickness,
    estimatedFontSizePx,
  };
}

/**
 * Removes existing handwritten ink strokes cleanly from an RGBA notebook image buffer
 * while preserving the original sheet texture, lighting gradient, paper folds, margin line,
 * and pale horizontal notebook rulings.
 */
export function inpaintInkFromPagePixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inkHex: string
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const inkRgb = hexToRgb(inkHex);
  const inkLum = luminance(inkRgb.r, inkRgb.g, inkRgb.b);

  // Build row-wise clean paper color median & ink mask
  const isInk = new Uint8Array(width * height);
  const rowPaperR = new Float32Array(height);
  const rowPaperG = new Float32Array(height);
  const rowPaperB = new Float32Array(height);

  // First pass: estimate clean row brightness baseline from brightest 45% of pixels in each row
  const colSampleStep = Math.max(1, Math.floor(width / 160));
  for (let y = 0; y < height; y++) {
    const samples: Array<{ lum: number; r: number; g: number; b: number }> = [];
    for (let x = 0; x < width; x += colSampleStep) {
      const idx = (y * width + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      samples.push({ lum: luminance(r, g, b), r, g, b });
    }
    samples.sort((a, b) => a.lum - b.lum);
    const keepStart = Math.floor(samples.length * 0.55);
    let sR = 0;
    let sG = 0;
    let sB = 0;
    let cnt = 0;
    for (let i = keepStart; i < samples.length; i++) {
      sR += samples[i].r;
      sG += samples[i].g;
      sB += samples[i].b;
      cnt++;
    }
    rowPaperR[y] = cnt > 0 ? sR / cnt : 245;
    rowPaperG[y] = cnt > 0 ? sG / cnt : 243;
    rowPaperB[y] = cnt > 0 ? sB / cnt : 238;
  }

  // Classify handwriting ink pixels carefully without erasing red margins or light gray rules
  for (let y = 0; y < height; y++) {
    const baseLum = luminance(rowPaperR[y], rowPaperG[y], rowPaperB[y]);
    // Ink pixels are noticeably darker than the paper row OR strongly close to the detected pen ink hue
    const darkCutoff = Math.max(inkLum + 55, baseLum * 0.68);
    const leftEdgeGuard = Math.floor(width * 0.035);
    const rightEdgeGuard = Math.floor(width * 0.965);

    for (let x = leftEdgeGuard; x < rightEdgeGuard; x++) {
      const pIdx = y * width + x;
      const idx = pIdx * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const l = luminance(r, g, b);

      // Protect pink/red vertical margin lines unless very dark
      const isPinkMargin = r > g + 20 && r > b + 12 && l > 98;
      if (isPinkMargin) continue;

      const distToInk = Math.hypot(r - inkRgb.r, g - inkRgb.g, b - inkRgb.b);
      const dropFromPaper = baseLum - l;

      // Remove residual highlighter streaks (cyan/yellow) from uploaded sample pages
      const isCyanHighlighter =
        b - r >= 18 && g - r >= 12 && l > 95 && l < baseLum + 14;
      const isYellowHighlighter =
        r - b >= 26 && g - b >= 22 && l > 135 && l < baseLum + 14;
      // Top-right Page No. / Date box markings on standard printed notebook sheets
      const isTopBoxMark =
        y < height * 0.115 && x > width * 0.62 && dropFromPaper > 22;

      // Protect faint rulings (small drop across entire row)
      const isStrongInk =
        dropFromPaper > 38 && (l < darkCutoff || distToInk < 96);

      if (
        isStrongInk ||
        isCyanHighlighter ||
        isYellowHighlighter ||
        isTopBoxMark
      ) {
        isInk[pIdx] = 1;
      }
    }
  }

  // Dilate ink mask by 1px to catch anti-aliased pen fringe cleanly
  const dilated = new Uint8Array(isInk);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const pIdx = y * width + x;
      if (isInk[pIdx]) {
        dilated[pIdx - 1] = 1;
        dilated[pIdx + 1] = 1;
        dilated[pIdx - width] = 1;
        dilated[pIdx + width] = 1;
      }
    }
  }

  // Horizontal span interpolation: replaces ink span with nearest clean left & right paper/rule pixels
  // blended slightly with the clean row background so horizontal rulings bridge seamlessly!
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width) {
      const pIdx = y * width + x;
      if (!dilated[pIdx]) {
        x++;
        continue;
      }
      const spanStart = x;
      while (x < width && dilated[y * width + x]) {
        x++;
      }
      const spanEnd = x - 1;
      const leftCleanX = Math.max(0, spanStart - 2);
      const rightCleanX = Math.min(width - 1, spanEnd + 2);
      const lIdx = (y * width + leftCleanX) * 4;
      const rIdx = (y * width + rightCleanX) * 4;

      const useLeft = spanStart >= 2 && !dilated[y * width + leftCleanX];
      const useRight = spanEnd + 2 < width && !dilated[y * width + rightCleanX];

      const lR = useLeft ? rgba[lIdx] : rowPaperR[y];
      const lG = useLeft ? rgba[lIdx + 1] : rowPaperG[y];
      const lB = useLeft ? rgba[lIdx + 2] : rowPaperB[y];
      const rR = useRight ? rgba[rIdx] : rowPaperR[y];
      const rG = useRight ? rgba[rIdx + 1] : rowPaperG[y];
      const rB = useRight ? rgba[rIdx + 2] : rowPaperB[y];

      const spanLen = Math.max(1, spanEnd - spanStart + 1);
      const wideBlend = spanLen > width * 0.22 ? 0.35 : 0;
      for (let sx = spanStart; sx <= spanEnd; sx++) {
        const t = (sx - spanStart + 0.5) / spanLen;
        // Subtle deterministic grain (-1.5 .. +1.5) so filled ink patches match natural paper tooth
        const grain = (((sx * 73856093) ^ (y * 19349663)) & 3) - 1.5;
        const edgeR = lR * (1 - t) + rR * t;
        const edgeG = lG * (1 - t) + rG * t;
        const edgeB = lB * (1 - t) + rB * t;
        const idx = (y * width + sx) * 4;
        out[idx] = clampByte(
          edgeR * (1 - wideBlend) + rowPaperR[y] * wideBlend + grain
        );
        out[idx + 1] = clampByte(
          edgeG * (1 - wideBlend) + rowPaperG[y] * wideBlend + grain
        );
        out[idx + 2] = clampByte(
          edgeB * (1 - wideBlend) + rowPaperB[y] * wideBlend + grain
        );
        out[idx + 3] = rgba[idx + 3];
      }
    }
  }

  return out;
}

function normalizeCleanPaperHex(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  const lum = luminance(r, g, b);
  if (lum >= 234) return rgbToHex(r, g, b);
  const targetLum = 244;
  const delta = targetLum - lum;
  return rgbToHex(
    Math.min(252, r + delta + (r - lum) * 0.25),
    Math.min(252, g + delta + (g - lum) * 0.25),
    Math.min(252, b + delta + (b - lum) * 0.25)
  );
}

export function buildClonedHandwritingConfig(params: {
  fileName: string;
  cleanedPageDataUrl: string;
  sourcePreviewDataUrl?: string;
  metrics: AnalyzedSampleMetrics;
  visionHints?: VisionCloneStyleHints | null;
  renderMode?: 'exact-page' | 'same-style-paper';
}): ClonedHandwritingConfig {
  const { metrics, visionHints } = params;
  const baseTemplateId =
    visionHints?.baseTemplateId?.trim() || 'fine-cursive-assignment';
  const slantDegrees =
    typeof visionHints?.slantDegrees === 'number'
      ? Math.max(-8, Math.min(4, visionHints.slantDegrees))
      : metrics.estimatedSlantDegrees;
  const fontSizePx =
    typeof visionHints?.fontSizePx === 'number'
      ? Math.max(15, Math.min(26, Math.round(visionHints.fontSizePx)))
      : metrics.estimatedFontSizePx;
  const penThickness =
    typeof visionHints?.penThickness === 'number'
      ? Math.max(0.82, Math.min(1.25, visionHints.penThickness))
      : metrics.estimatedStrokeThickness;
  const characterSpacing =
    typeof visionHints?.characterSpacing === 'number'
      ? Math.max(-0.5, Math.min(0.6, visionHints.characterSpacing))
      : 0.0;
  const inkHex = visionHints?.inkHex?.trim() || metrics.inkHex;

  const summary =
    visionHints?.summary?.trim() ||
    `Cloned ${inkHex} ink (${fontSizePx}px, ${slantDegrees.toFixed(
      1
    )}° slant) aligned to ${
      metrics.hasHorizontalRulings ? 'detected notebook rulings' : 'plain sheet flow'
    }.`;

  return {
    enabled: true,
    sourceFileName: params.fileName,
    sourcePreviewDataUrl: params.sourcePreviewDataUrl,
    cleanedPageDataUrl: params.cleanedPageDataUrl,
    renderMode: params.renderMode ?? 'exact-page',
    baseTemplateId,
    extractedInkHex: inkHex,
    extractedPaperHex: metrics.paperHex,
    extractedRulingHex: metrics.rulingHex,
    extractedMarginHex: metrics.marginHex,
    hasHorizontalRulings: metrics.hasHorizontalRulings,
    hasLeftMarginRule: metrics.hasLeftMarginRule,
    fontSizePx,
    slantDegrees,
    penThickness,
    characterSpacing,
    baselineVariation: 0.72,
    wordSpacingVariation: 1.35,
    firstRuleYRatio: metrics.firstRuleYRatio,
    lineSpacingRatio: metrics.lineSpacingRatio,
    leftMarginRatio: metrics.leftMarginRatio,
    questionNumberStyle: visionHints?.questionNumberStyle,
    includeAnswerLabel: visionHints?.includeAnswerLabel,
    highlightHeadings: visionHints?.highlightHeadings,
    summary,
  };
}

/**
 * Resolves the effective HandwritingTemplate + PaperTemplate overrides when
 * Handwriting & Page Cloning is active, keeping all downstream pagination
 * and canvas rendering cleanly unified.
 */
export function resolveClonedTemplates(
  baseTemplate: HandwritingTemplate,
  basePaper: PaperTemplate,
  settings: AssignmentSettings
): {
  template: HandwritingTemplate;
  paper: PaperTemplate;
  penColor: string;
} {
  const clone = settings.clonedHandwriting;
  if (!clone?.enabled) {
    return {
      template: baseTemplate,
      paper: basePaper,
      penColor: settings.penColorOverride || baseTemplate.penColor,
    };
  }

  const resolvedTemplate: HandwritingTemplate = {
    ...baseTemplate,
    fontSize: clone.fontSizePx || baseTemplate.fontSize,
    slantDegrees:
      typeof clone.slantDegrees === 'number'
        ? clone.slantDegrees
        : baseTemplate.slantDegrees,
    penThickness: clone.penThickness || baseTemplate.penThickness,
    characterSpacing:
      typeof clone.characterSpacing === 'number'
        ? clone.characterSpacing
        : baseTemplate.characterSpacing,
    baselineVariation: clone.baselineVariation || baseTemplate.baselineVariation,
    wordSpacingVariation:
      clone.wordSpacingVariation || baseTemplate.wordSpacingVariation,
    penColor: clone.extractedInkHex || baseTemplate.penColor,
  };

  const resolvedPaper: PaperTemplate =
    clone.renderMode === 'same-style-paper'
      ? {
          ...basePaper,
          backgroundHex: clone.extractedPaperHex
            ? normalizeCleanPaperHex(clone.extractedPaperHex)
            : basePaper.backgroundHex,
          lineColor: clone.extractedRulingHex || basePaper.lineColor,
          marginLineColor: clone.extractedMarginHex || basePaper.marginLineColor,
          showLeftMarginLine: clone.hasLeftMarginRule,
          pattern: clone.hasHorizontalRulings ? 'ruled' : 'plain',
          lineSpacingPx: Math.max(
            22,
            Math.min(44, Math.round((clone.lineSpacingRatio || 0.032) * 1123))
          ),
        }
      : basePaper;

  return {
    template: resolvedTemplate,
    paper: resolvedPaper,
    penColor:
      settings.penColorOverride ||
      clone.extractedInkHex ||
      baseTemplate.penColor,
  };
}
