import { NEURAL_STROKE_BANK, NeuralGlyphVariant } from './neural-stroke-bank';
import { HandwritingJoinStyle, HandwritingTemplate, PenTipType } from './types';

export interface NeuralDrawOptions {
  fontSizePx: number;
  penColor: string;
  penThickness: number;
  characterSpacing: number;
  wordSpacingVariation: number;
  baselineVariation: number;
  letterRotationRange: number;
  slantDegrees: number;
  joinStyle: HandwritingJoinStyle;
  bias: number; // 0.4 (loose organic) .. 2.0 (crisp consistent)
  inkVariation: boolean;
  bold?: boolean;
  startX: number;
  lineRefWidth: number;
  lineSlopePx: number;
  waveAmpPx: number;
  linePhase: number;
  foldDeflectY: number;
  hurried?: boolean;
  penTip?: PenTipType;
  charWidthScale?: number;
  xHeightScale?: number;
  writerVariantSeed?: number;
}

export function hasNeuralGlyph(ch: string): boolean {
  return Boolean(NEURAL_STROKE_BANK[ch]?.length);
}

/**
 * Deterministic hash-based selector for glyph stroke variants so identical words
 * vary naturally across a page and across distinct IAM writer profiles without flickering.
 */
function pickVariant(
  ch: string,
  rng: () => number,
  bias: number,
  writerVariantSeed = 0
): NeuralGlyphVariant | null {
  const list = NEURAL_STROKE_BANK[ch];
  if (!list || list.length === 0) return null;
  if (list.length === 1) return list[0];

  const clampedBias = Math.max(0.3, Math.min(2.2, bias));
  const preferredIdx =
    writerVariantSeed > 0 ? Math.abs(writerVariantSeed) % list.length : 0;
  // Higher bias favors the writer's signature glyph slightly more often while still mixing natural variants
  const leadPref = Math.min(0.56, 0.24 + (clampedBias - 0.5) * 0.2);
  const r = rng();
  if (r < leadPref) return list[preferredIdx];

  const offset = 1 + (Math.floor(rng() * (list.length - 1)) % (list.length - 1));
  return list[(preferredIdx + offset) % list.length];
}

export function getNeuralXHeightPx(
  fontSizePx: number,
  xHeightScale = 1.0
): number {
  const safeScale = Math.max(0.76, Math.min(1.28, xHeightScale));
  return Math.max(6.8, fontSizePx * 0.48 * safeScale);
}

export function computeNeuralGlyphAdvance(
  ch: string,
  variant: NeuralGlyphVariant | null,
  fontSizePx: number,
  characterSpacing: number,
  joinStyle: HandwritingJoinStyle,
  charWidthScale = 1.0,
  xHeightScale = 1.0
): number {
  const safeWidthScale = Math.max(0.74, Math.min(1.32, charWidthScale));
  const xH = getNeuralXHeightPx(fontSizePx, xHeightScale);
  if (ch === ' ') return Math.max(4, xH * 0.62 * safeWidthScale);
  if (!variant) {
    return Math.max(4, xH * 0.72 * safeWidthScale + characterSpacing);
  }
  // Cursive styles tuck lowercase letters closer so ligatures bridge seamlessly
  const isLower = ch >= 'a' && ch <= 'z';
  const isBracket = '()[]{}'.includes(ch);
  const kerningPadding = isBracket
    ? xH * 0.28
    : isLower && joinStyle === 'cursive'
    ? xH * 0.13
    : isLower && joinStyle === 'semi-cursive'
    ? xH * 0.18
    : xH * 0.24;
  const minW = '.,:;\'|!'.includes(ch)
    ? xH * 0.23
    : 'il1'.includes(ch)
    ? xH * 0.28
    : isBracket
    ? xH * 0.42
    : xH * 0.35;
  return Math.max(
    minW,
    variant.w * xH * safeWidthScale + kerningPadding + characterSpacing * 0.85
  );
}

function pickRepresentativeVariant(
  ch: string,
  seedOffset: number
): NeuralGlyphVariant | null {
  const list = NEURAL_STROKE_BANK[ch];
  if (!list || list.length === 0) return null;
  if (list.length === 1) return list[0];
  const lead = list[Math.abs(seedOffset) % list.length];
  let sumW = 0;
  let maxW = 0;
  for (const v of list) {
    sumW += v.w;
    if (v.w > maxW) maxW = v.w;
  }
  const avgW = sumW / list.length;
  // Guard width slightly above lead/mean so random variant selection + motor scaleX never overflows margins
  const guardedW = Math.max(lead.w, avgW * 0.55 + maxW * 0.45);
  return { ...lead, w: guardedW * 1.045 };
}

export function measureNeuralWordWidth(
  word: string,
  template: HandwritingTemplate,
  fontSizeOverridePx?: number
): number {
  const fontSizePx = fontSizeOverridePx ?? template.fontSize;
  const joinStyle = template.joinStyle ?? 'semi-cursive';
  const charWidthScale = template.charWidthScale ?? 1.0;
  const xHeightScale = template.xHeightScale ?? 1.0;
  const seedOffset = template.writerVariantSeed ?? 0;

  let total = 0;
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    const variant = pickRepresentativeVariant(ch, seedOffset + i);
    total += computeNeuralGlyphAdvance(
      ch,
      variant,
      fontSizePx,
      template.characterSpacing,
      joinStyle,
      charWidthScale,
      xHeightScale
    );
  }
  return total;
}

export function measureNeuralTextWidth(
  text: string,
  template: HandwritingTemplate,
  fallbackMeasure?: (s: string) => number
): number {
  if (!text) return 0;
  let total = 0;
  let nonAsciiRun = '';
  const joinStyle = template.joinStyle ?? 'semi-cursive';
  const charWidthScale = template.charWidthScale ?? 1.0;
  const xHeightScale = template.xHeightScale ?? 1.0;
  const seedOffset = template.writerVariantSeed ?? 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ' ' || hasNeuralGlyph(ch)) {
      if (nonAsciiRun) {
        total += fallbackMeasure
          ? fallbackMeasure(nonAsciiRun)
          : nonAsciiRun.length * template.fontSize * 0.52;
        nonAsciiRun = '';
      }
      const variant = pickRepresentativeVariant(ch, seedOffset + i);
      total += computeNeuralGlyphAdvance(
        ch,
        variant,
        template.fontSize,
        template.characterSpacing,
        joinStyle,
        charWidthScale,
        xHeightScale
      );
    } else {
      nonAsciiRun += ch;
    }
  }
  if (nonAsciiRun) {
    total += fallbackMeasure
      ? fallbackMeasure(nonAsciiRun)
      : nonAsciiRun.length * template.fontSize * 0.52;
  }
  return total + 4;
}

/**
 * Draws a physically realistic, velocity- & nib-modulated pen spline stroke
 * supporting ballpoint, fine-liner, gel, fountain-pen tine shading, and marker nibs.
 */
function strokePenPolyline(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  nibWidth: number,
  inkVariation: boolean,
  alphaBase: number,
  penTip: PenTipType = 'ballpoint'
) {
  if (pts.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const haloScale =
    penTip === 'marker'
      ? 1.72
      : penTip === 'gel'
      ? 1.56
      : penTip === 'fountain'
      ? 1.5
      : penTip === 'fine-liner'
      ? 1.24
      : 1.46;

  const haloAlpha =
    penTip === 'marker'
      ? 0.22
      : penTip === 'gel'
      ? 0.2
      : penTip === 'fine-liner'
      ? 0.08
      : 0.16;

  // Paper capillary fiber absorption halo
  if (inkVariation || penTip === 'marker' || penTip === 'gel') {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
      const my = (pts[i][1] + pts[i + 1][1]) * 0.5;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    ctx.lineWidth = nibWidth * haloScale;
    ctx.globalAlpha = Math.min(0.28, alphaBase * haloAlpha);
    ctx.stroke();
  }

  // Velocity- & direction-modulated core stroke segments
  const segCount = pts.length - 1;
  let maxSegLen = 0.01;
  for (let i = 0; i < segCount; i++) {
    const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    if (d > maxSegLen) maxSegLen = d;
  }

  let prevMidX = pts[0][0];
  let prevMidY = pts[0][1];

  for (let i = 0; i < segCount; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const nextMidX = i < segCount - 1 ? (p1[0] + pts[i + 2][0]) * 0.5 : p1[0];
    const nextMidY = i < segCount - 1 ? (p1[1] + pts[i + 2][1]) * 0.5 : p1[1];
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const segLen = Math.hypot(dx, dy);
    const speedNorm = Math.min(1, segLen / maxSegLen);

    let widthFactor = 1.0;
    let alphaFactor = 0.96;

    if (penTip === 'fountain') {
      // Fountain nib: tine spreads on downward strokes (dy > 0), hairline on upstrokes
      const downBias = segLen > 0.01 ? dy / segLen : 0;
      const nibMod = downBias > 0 ? 1 + downBias * 0.28 : 1 + downBias * 0.22;
      widthFactor = (inkVariation ? 1.04 - 0.14 * speedNorm : 1.0) * nibMod;
      alphaFactor = inkVariation ? 1.01 - 0.08 * speedNorm : 0.97;
    } else if (penTip === 'fine-liner') {
      // Micro fine-liner: uniform architectural ink line with minimal velocity taper
      widthFactor = (inkVariation ? 0.94 - 0.08 * speedNorm : 0.92);
      alphaFactor = inkVariation ? 0.99 - 0.05 * speedNorm : 0.98;
    } else if (penTip === 'gel') {
      // Gel rollerball: darker, creamier continuous ink flow
      widthFactor = (inkVariation ? 1.14 - 0.14 * speedNorm : 1.08);
      alphaFactor = inkVariation ? 1.02 - 0.06 * speedNorm : 0.99;
    } else if (penTip === 'marker') {
      // Broad felt marker: wider fibrous tip with subtle dry-edge streak
      widthFactor = (inkVariation ? 1.28 - 0.16 * speedNorm : 1.22);
      alphaFactor = inkVariation ? 0.92 - 0.12 * speedNorm : 0.88;
    } else {
      // Classic ballpoint physics: slower cusps deposit slightly richer ink; fast sweeps thin slightly
      widthFactor = inkVariation ? 1.1 - 0.22 * speedNorm : 1.0;
      alphaFactor = inkVariation ? 1.02 - 0.12 * speedNorm : 0.96;
    }

    ctx.lineWidth = Math.max(0.7, nibWidth * widthFactor);
    ctx.globalAlpha = Math.min(0.99, alphaBase * alphaFactor);
    ctx.beginPath();
    ctx.moveTo(prevMidX, prevMidY);
    if (i < segCount - 1) {
      ctx.quadraticCurveTo(p1[0], p1[1], nextMidX, nextMidY);
    } else {
      ctx.lineTo(p1[0], p1[1]);
    }
    ctx.stroke();

    prevMidX = nextMidX;
    prevMidY = nextMidY;
  }

  // Micro ink-pooling dot on pen touch-down & lift-off
  if (inkVariation && penTip !== 'fine-liner') {
    const poolAlpha = penTip === 'gel' ? 0.48 : penTip === 'fountain' ? 0.45 : 0.42;
    const poolScale = penTip === 'marker' ? 0.56 : 0.46;
    ctx.globalAlpha = Math.min(0.6, alphaBase * poolAlpha);
    const r = Math.max(0.45, nibWidth * poolScale);
    const start = pts[0];
    const end = pts[pts.length - 1];
    ctx.beginPath();
    ctx.arc(start[0], start[1], r, 0, Math.PI * 2);
    ctx.arc(end[0], end[1], r * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export interface NeuralWordRenderResult {
  endX: number;
  avgBaselineY: number;
  minX: number;
  maxX: number;
}

/**
 * Renders a contiguous neural-stroke ASCII run (word) directly onto canvas
 * using sampled IAM-OnDB stroke trajectories + spline smoothing + cursive ligatures.
 */
export function drawNeuralWordRun(
  ctx: CanvasRenderingContext2D,
  word: string,
  cursorStartX: number,
  baselineY: number,
  rng: () => number,
  opts: NeuralDrawOptions
): NeuralWordRenderResult {
  const bias = Math.max(0.35, Math.min(2.1, opts.bias));
  // Lower bias increases natural motor freedom; higher bias increases neatness & baseline regularity
  const motorChaos = Math.max(0.35, Math.min(1.55, 1.5 - (bias - 0.5) * 0.55));
  const charWidthScale = opts.charWidthScale ?? 1.0;
  const xHeightScale = opts.xHeightScale ?? 1.0;
  const penTip: PenTipType = opts.penTip ?? 'ballpoint';
  const writerSeed = opts.writerVariantSeed ?? 0;

  const xH = getNeuralXHeightPx(opts.fontSizePx, xHeightScale);
  const nibBase =
    Math.max(1.0, opts.fontSizePx * 0.068) *
    opts.penThickness *
    (opts.bold ? 1.22 : 1.0) *
    (opts.hurried ? 0.92 : 1.0);

  const wordSlopeOffset =
    (rng() - 0.5) * opts.baselineVariation * 0.7 * motorChaos;
  const wordSlantRad =
    ((opts.slantDegrees * 0.48 +
      (rng() - 0.5) * (opts.hurried ? 1.7 : 0.95) * motorChaos) *
      Math.PI) /
    180;
  const wordInkPressure =
    (opts.inkVariation ? 0.86 + rng() * 0.12 : 0.94) *
    Math.min(1.08, opts.penThickness) *
    (opts.hurried ? 0.88 : 1);

  let cursorX = cursorStartX;
  const minX = cursorStartX;
  let baselineSum = 0;
  let baselineCount = 0;
  let prevExitPt: [number, number] | null = null;
  let prevWasConnectable = false;

  ctx.save();
  ctx.strokeStyle = opts.penColor;
  ctx.fillStyle = opts.penColor;
  if (opts.inkVariation) {
    ctx.globalCompositeOperation = 'multiply';
  }

  for (let j = 0; j < word.length; j++) {
    const ch = word[j];
    const variant = pickVariant(ch, rng, bias, writerSeed + j);
    const advance = computeNeuralGlyphAdvance(
      ch,
      variant,
      opts.fontSizePx,
      opts.characterSpacing,
      opts.joinStyle,
      charWidthScale,
      xHeightScale
    );

    const progress = Math.max(
      0,
      Math.min(1.05, (cursorX - opts.startX) / Math.max(120, opts.lineRefWidth))
    );
    const waveDriftY =
      Math.sin(progress * Math.PI * 1.5 + opts.linePhase) * opts.waveAmpPx;
    const slopeY = opts.lineSlopePx * progress;
    const jitterY =
      (rng() - 0.5) * 1.35 * opts.baselineVariation * motorChaos +
      wordSlopeOffset +
      waveDriftY +
      slopeY +
      opts.foldDeflectY;

    const charBaselineY = baselineY + jitterY;
    baselineSum += charBaselineY;
    baselineCount++;

    if (!variant) {
      cursorX += advance;
      prevExitPt = null;
      prevWasConnectable = false;
      continue;
    }

    const scaleX =
      (0.96 + rng() * 0.08 * motorChaos) *
      (1 + progress * 0.015) *
      charWidthScale;
    const scaleY = (0.96 + rng() * 0.08 * motorChaos) * (opts.hurried ? 0.95 : 1);
    const rotRad =
      (((rng() - 0.5) *
        1.8 *
        opts.letterRotationRange *
        motorChaos *
        (opts.joinStyle === 'cursive' ? 0.55 : 1)) *
        Math.PI) /
      180;
    const skewTan = Math.tan(wordSlantRad + rotRad * 0.5);

    const wordFade =
      opts.inkVariation && word.length > 4 ? 1 - (j / word.length) * 0.05 : 1;
    const alphaBase = opts.inkVariation
      ? Math.min(0.97, Math.max(0.75, (wordInkPressure + (rng() - 0.5) * 0.07) * wordFade))
      : 0.94;

    const mapPt = (nx: number, ny: number): [number, number] => {
      const lx = nx * xH * scaleX;
      const ly = ny * xH * scaleY;
      // Apply forward slant tilt around baseline
      const sx = lx - ly * skewTan;
      const sy = ly + lx * Math.sin(rotRad) * 0.35;
      return [cursorX + sx, charBaselineY + sy];
    };

    const isConnectable = /^[a-z]$/.test(ch);
    const mappedEntry = variant.en ? mapPt(variant.en[0], variant.en[1]) : null;

    // Subtle organic cursive/semi-cursive tail ligature joining consecutive lowercase letters
    const shouldJoin =
      prevWasConnectable &&
      isConnectable &&
      prevExitPt &&
      mappedEntry &&
      opts.joinStyle !== 'print' &&
      (opts.joinStyle === 'cursive' ? rng() < 0.82 : rng() < 0.42);

    if (shouldJoin && prevExitPt && mappedEntry) {
      const dx = mappedEntry[0] - prevExitPt[0];
      const dy = Math.abs(mappedEntry[1] - prevExitPt[1]);
      const dist = Math.hypot(dx, dy);
      const nearWritingBand =
        Math.abs(mappedEntry[1] - charBaselineY) < xH * 0.95 &&
        Math.abs(prevExitPt[1] - charBaselineY) < xH * 0.95;
      // Only connect smooth forward left-to-right pen transitions
      if (dx > 0.4 && dx < xH * 1.15 && dist < xH * 1.25 && dy < xH * 0.58 && nearWritingBand) {
        const ctrlX = (prevExitPt[0] + mappedEntry[0]) * 0.5;
        const ctrlY =
          Math.max(prevExitPt[1], mappedEntry[1]) + Math.min(1.6, dist * 0.11);
        const bridgePts: Array<[number, number]> = [
          prevExitPt,
          [(prevExitPt[0] + ctrlX) * 0.5, (prevExitPt[1] + ctrlY) * 0.5],
          [(ctrlX + mappedEntry[0]) * 0.5, (ctrlY + mappedEntry[1]) * 0.5],
          mappedEntry,
        ];
        strokePenPolyline(
          ctx,
          bridgePts,
          nibBase * 0.64,
          opts.inkVariation,
          alphaBase * 0.72,
          penTip
        );
      }
    }

    for (const stroke of variant.s) {
      const worldPts = stroke.map(([nx, ny], ptIdx) => {
        const microWobbleX =
          opts.inkVariation && ptIdx > 0 && ptIdx < stroke.length - 1
            ? (rng() - 0.5) * 0.24 * motorChaos
            : 0;
        const microWobbleY =
          opts.inkVariation && ptIdx > 0 && ptIdx < stroke.length - 1
            ? (rng() - 0.5) * 0.24 * motorChaos
            : 0;
        const [wx, wy] = mapPt(nx, ny);
        return [wx + microWobbleX, wy + microWobbleY] as [number, number];
      });
      strokePenPolyline(
        ctx,
        worldPts,
        nibBase,
        opts.inkVariation,
        alphaBase,
        penTip
      );
    }

    prevExitPt = variant.ex ? mapPt(variant.ex[0], variant.ex[1]) : null;
    prevWasConnectable = isConnectable;

    const spacingJitter =
      opts.joinStyle === 'cursive'
        ? (rng() - 0.5) * 0.22 * motorChaos
        : (rng() - 0.5) * 0.48 * motorChaos;
    cursorX += Math.max(2, advance + spacingJitter);
  }

  ctx.restore();
  return {
    endX: cursorX,
    avgBaselineY: baselineCount > 0 ? baselineSum / baselineCount : baselineY,
    minX,
    maxX: cursorX,
  };
}
