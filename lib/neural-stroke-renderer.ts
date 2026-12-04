import { NeuralGlyphVariant } from './neural-stroke-bank';
import {
  getVariantsForChar,
  selectContextualGlyphVariant,
} from './glyph-variation';
import {
  LineMotorState,
  createLineMotorState,
  stepCharMotorState,
  stepWordMotorState,
} from './writing-rhythm';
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
  /** Optional continuous motor state shared across words on the same line */
  motorState?: LineMotorState;
  /** Optional recent variant index memory shared across words on the same page/line */
  lastVariantByChar?: Map<string, number>;
}

export function hasNeuralGlyph(ch: string): boolean {
  return getVariantsForChar(ch).length > 0;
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
  const list = getVariantsForChar(ch);
  if (list.length === 0) return null;
  if (list.length === 1) return list[0];
  const lead = list[Math.abs(seedOffset) % list.length];
  let sumW = 0;
  let maxW = 0;
  for (const v of list) {
    sumW += v.w;
    if (v.w > maxW) maxW = v.w;
  }
  const avgW = sumW / list.length;
  const guardedW = lead.w * 0.45 + avgW * 0.4 + maxW * 0.15;
  return { ...lead, w: guardedW };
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
 * Draws a crisp, physically believable pen spline stroke with velocity + curvature
 * ink-flow dynamics without muddy halos or digital jitter.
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

  // Crisp, restrained capillary paper edge (prevents artificial blurriness)
  const haloScale =
    penTip === 'marker'
      ? 1.44
      : penTip === 'gel'
      ? 1.24
      : penTip === 'fountain'
      ? 1.22
      : penTip === 'fine-liner'
      ? 1.08
      : 1.18;

  const haloAlpha =
    penTip === 'marker'
      ? 0.16
      : penTip === 'gel'
      ? 0.11
      : penTip === 'fine-liner'
      ? 0.04
      : 0.08;

  if ((inkVariation && haloAlpha > 0.05) || penTip === 'marker') {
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
    ctx.globalAlpha = Math.min(0.2, alphaBase * haloAlpha);
    ctx.stroke();
  }

  // Velocity- & curvature-modulated core stroke segments
  const segCount = pts.length - 1;
  let maxSegLen = 0.01;
  for (let i = 0; i < segCount; i++) {
    const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    if (d > maxSegLen) maxSegLen = d;
  }

  let prevMidX = pts[0][0];
  let prevMidY = pts[0][1];
  let prevUx = 0;
  let prevUy = 0;

  for (let i = 0; i < segCount; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const nextMidX = i < segCount - 1 ? (p1[0] + pts[i + 2][0]) * 0.5 : p1[0];
    const nextMidY = i < segCount - 1 ? (p1[1] + pts[i + 2][1]) * 0.5 : p1[1];
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const segLen = Math.hypot(dx, dy);
    const speedNorm = Math.min(1, segLen / maxSegLen);

    // Detect sharp direction change (cusp / loop turn) where pen slows and deposits richer ink
    let turnFactor = 0;
    if (segLen > 0.01) {
      const ux = dx / segLen;
      const uy = dy / segLen;
      if (i > 0) {
        const dot = ux * prevUx + uy * prevUy;
        turnFactor = Math.max(0, Math.min(1, (1 - dot) * 0.5));
      }
      prevUx = ux;
      prevUy = uy;
    }

    let widthFactor = 1.0;
    let alphaFactor = 0.96;

    if (penTip === 'fountain') {
      const downBias = segLen > 0.01 ? dy / segLen : 0;
      const nibMod = downBias > 0 ? 1 + downBias * 0.25 : 1 + downBias * 0.2;
      widthFactor =
        (inkVariation ? 1.02 - 0.12 * speedNorm + 0.08 * turnFactor : 1.0) * nibMod;
      alphaFactor = inkVariation ? 1.01 - 0.07 * speedNorm + 0.04 * turnFactor : 0.97;
    } else if (penTip === 'fine-liner') {
      widthFactor = inkVariation ? 0.94 - 0.06 * speedNorm + 0.04 * turnFactor : 0.92;
      alphaFactor = inkVariation ? 0.99 - 0.04 * speedNorm : 0.98;
    } else if (penTip === 'gel') {
      widthFactor = inkVariation ? 1.11 - 0.1 * speedNorm + 0.07 * turnFactor : 1.07;
      alphaFactor = inkVariation ? 1.01 - 0.05 * speedNorm + 0.03 * turnFactor : 0.99;
    } else if (penTip === 'marker') {
      widthFactor = inkVariation ? 1.24 - 0.14 * speedNorm : 1.2;
      alphaFactor = inkVariation ? 0.93 - 0.1 * speedNorm : 0.89;
    } else {
      // Ballpoint ink physics: crisp core with gentle richness on turns and slight thinning on fast strokes
      widthFactor = inkVariation
        ? 1.05 - 0.16 * speedNorm + 0.09 * turnFactor
        : 1.0;
      alphaFactor = inkVariation
        ? 1.0 - 0.1 * speedNorm + 0.05 * turnFactor
        : 0.96;
    }

    ctx.lineWidth = Math.max(0.72, nibWidth * widthFactor);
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

  // Subtle touchdown / lift-off pooling (restrained so endpoints never look blobby)
  if (inkVariation && penTip !== 'fine-liner') {
    const poolAlpha = penTip === 'gel' ? 0.32 : penTip === 'fountain' ? 0.3 : 0.28;
    const poolScale = penTip === 'marker' ? 0.48 : 0.38;
    ctx.globalAlpha = Math.min(0.45, alphaBase * poolAlpha);
    const r = Math.max(0.4, nibWidth * poolScale);
    const start = pts[0];
    const end = pts[pts.length - 1];
    ctx.beginPath();
    ctx.arc(start[0], start[1], r, 0, Math.PI * 2);
    ctx.arc(end[0], end[1], r * 0.8, 0, Math.PI * 2);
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
 * Renders a contiguous neural-stroke ASCII run (word) onto canvas using
 * contextual glyph variants, continuous correlated motor rhythm, and clean cursive ligatures.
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
  const charWidthScale = opts.charWidthScale ?? 1.0;
  const xHeightScale = opts.xHeightScale ?? 1.0;
  const penTip: PenTipType = opts.penTip ?? 'ballpoint';
  const writerSeed = opts.writerVariantSeed ?? 0;

  const xH = getNeuralXHeightPx(opts.fontSizePx, xHeightScale);
  const nibBase =
    Math.max(1.0, opts.fontSizePx * 0.068) *
    opts.penThickness *
    (opts.bold ? 1.2 : 1.0) *
    (opts.hurried ? 0.93 : 1.0);

  const motorState = opts.motorState ?? createLineMotorState(bias, rng);
  const startProgress = Math.max(
    0,
    Math.min(1.0, (cursorStartX - opts.startX) / Math.max(120, opts.lineRefWidth))
  );
  const wordSnap = stepWordMotorState(motorState, {
    lineProgress: startProgress,
    baselineVariation: opts.baselineVariation,
    slantDegrees: opts.slantDegrees,
    penThickness: opts.penThickness,
    inkVariation: opts.inkVariation,
    bias,
    hurried: opts.hurried,
    rng,
  });

  const variantMemory = opts.lastVariantByChar ?? new Map<string, number>();

  let cursorX = cursorStartX;
  const minX = cursorStartX;
  let baselineSum = 0;
  let baselineCount = 0;
  let prevExitPt: [number, number] | null = null;
  let prevWasConnectable = false;
  let prevBaselineDeltaPx = 0;

  ctx.save();
  ctx.strokeStyle = opts.penColor;
  ctx.fillStyle = opts.penColor;
  if (opts.inkVariation) {
    ctx.globalCompositeOperation = 'multiply';
  }

  for (let j = 0; j < word.length; j++) {
    const ch = word[j];
    const prevCh = j > 0 ? word[j - 1] : undefined;
    const nextCh = j < word.length - 1 ? word[j + 1] : undefined;

    const { variant } = selectContextualGlyphVariant({
      ch,
      prevCh,
      nextCh,
      wordIndex: j,
      wordLength: word.length,
      joinStyle: opts.joinStyle,
      bias,
      writerVariantSeed: writerSeed,
      lastVariantIdxByChar: variantMemory,
      rng,
    });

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

    const charMotor = stepCharMotorState(wordSnap, {
      charIndex: j,
      wordLength: word.length,
      progress,
      lineSlopePx: opts.lineSlopePx,
      waveAmpPx: opts.waveAmpPx,
      linePhase: opts.linePhase,
      foldDeflectY: opts.foldDeflectY,
      baselineVariation: opts.baselineVariation,
      letterRotationRange: opts.letterRotationRange,
      isCursive: opts.joinStyle === 'cursive',
      inkVariation: opts.inkVariation,
      bias,
      charWidthScale,
      prevBaselineDeltaPx,
      rng,
    });
    prevBaselineDeltaPx = charMotor.charBaselineYOffsetPx - wordSnap.wordBaselineOffsetPx;

    const charBaselineY = baselineY + charMotor.charBaselineYOffsetPx;
    baselineSum += charBaselineY;
    baselineCount++;

    if (!variant) {
      cursorX += advance;
      prevExitPt = null;
      prevWasConnectable = false;
      continue;
    }

    const skewTan = Math.tan(charMotor.charSlantRad);

    const mapPt = (nx: number, ny: number): [number, number] => {
      const lx = nx * xH * charMotor.scaleX;
      // Gently apply natural ascender/descender height proportion without shifting baseline
      const verticalZoneScale =
        ny < -1.02
          ? charMotor.ascenderScale
          : ny > 0.15
          ? charMotor.descenderScale
          : 1.0;
      const ly = ny * xH * charMotor.scaleY * verticalZoneScale;
      const sx = lx - ly * skewTan;
      const sy = ly + lx * Math.sin(charMotor.rotRad) * 0.32;
      return [cursorX + sx, charBaselineY + sy];
    };

    const isConnectable = /^[a-z]$/.test(ch);
    const mappedEntry = variant.en ? mapPt(variant.en[0], variant.en[1]) : null;

    // Smooth cursive/semi-cursive tail ligature joining consecutive lowercase letters
    const shouldJoin =
      prevWasConnectable &&
      isConnectable &&
      prevExitPt &&
      mappedEntry &&
      opts.joinStyle !== 'print' &&
      (opts.joinStyle === 'cursive' ? rng() < 0.84 : rng() < 0.42);

    if (shouldJoin && prevExitPt && mappedEntry) {
      const dx = mappedEntry[0] - prevExitPt[0];
      const dy = Math.abs(mappedEntry[1] - prevExitPt[1]);
      const dist = Math.hypot(dx, dy);
      const nearWritingBand =
        Math.abs(mappedEntry[1] - charBaselineY) < xH * 0.95 &&
        Math.abs(prevExitPt[1] - charBaselineY) < xH * 0.95;

      if (
        dx > 0.4 &&
        dx < xH * 1.15 &&
        dist < xH * 1.25 &&
        dy < xH * 0.58 &&
        nearWritingBand
      ) {
        const ctrlX = (prevExitPt[0] + mappedEntry[0]) * 0.5;
        const ctrlY =
          Math.max(prevExitPt[1], mappedEntry[1]) + Math.min(1.4, dist * 0.1);
        const bridgePts: Array<[number, number]> = [
          prevExitPt,
          [(prevExitPt[0] + ctrlX) * 0.5, (prevExitPt[1] + ctrlY) * 0.5],
          [(ctrlX + mappedEntry[0]) * 0.5, (ctrlY + mappedEntry[1]) * 0.5],
          mappedEntry,
        ];
        strokePenPolyline(
          ctx,
          bridgePts,
          nibBase * 0.62,
          opts.inkVariation,
          charMotor.alphaBase * 0.72,
          penTip
        );
      }
    }

    for (const stroke of variant.s) {
      const worldPts = stroke.map(([nx, ny], ptIdx) => {
        // Ultra-subtle organic hand tremor only on inner control vertices
        const microScale = opts.inkVariation && ptIdx > 0 && ptIdx < stroke.length - 1 ? 0.14 : 0;
        const microWobbleX = microScale > 0 ? (rng() - 0.5) * microScale : 0;
        const microWobbleY = microScale > 0 ? (rng() - 0.5) * microScale : 0;
        const [wx, wy] = mapPt(nx, ny);
        return [wx + microWobbleX, wy + microWobbleY] as [number, number];
      });
      strokePenPolyline(
        ctx,
        worldPts,
        nibBase,
        opts.inkVariation,
        charMotor.alphaBase,
        penTip
      );
    }

    prevExitPt = variant.ex ? mapPt(variant.ex[0], variant.ex[1]) : null;
    prevWasConnectable = isConnectable;

    cursorX += Math.max(2, advance + charMotor.spacingDeltaPx);
  }

  ctx.restore();
  return {
    endX: cursorX,
    avgBaselineY: baselineCount > 0 ? baselineSum / baselineCount : baselineY,
    minX,
    maxX: cursorX,
  };
}
