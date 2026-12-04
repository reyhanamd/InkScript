import {
  AssignmentSettings,
  HandwritingTemplate,
  PaperTemplate,
} from './types';
import { PageGeometry, PagePlan, RenderedLine } from './page-fitting';
import {
  LineSegment,
  PageFoldProfile,
  ResolvedPageFilterSettings,
  StrikeStyle,
  computeLineLayoutJitter,
  planLineCorrections,
  resolvePageFilterSettings,
} from './handwriting-realism';
import { resolveFormattingPreset } from './handwriting-analysis';
import { resolveClonedTemplates } from './handwriting-clone';
import { getDisplayPageNumberInfo } from './page-numbering';
import {
  drawNeuralWordRun,
  hasNeuralGlyph,
  measureNeuralTextWidth,
} from './neural-stroke-renderer';
import {
  drawSingleSheetPaperBackground,
  getLeftMarginRuleX,
} from './notebook-paper';
import { createLineMotorState } from './writing-rhythm';

export function resolveActiveStrokeEngine(
  template: HandwritingTemplate,
  settings?: Pick<AssignmentSettings, 'strokeEngineMode'>
): 'font' | 'neural-iam' {
  if (settings?.strokeEngineMode === 'neural-iam') return 'neural-iam';
  if (settings?.strokeEngineMode === 'font') return 'font';
  return template.strokeEngine ?? 'font';
}

export function resolveActiveNeuralBias(
  template: HandwritingTemplate,
  settings?: Pick<AssignmentSettings, 'neuralBias' | 'strokeEngineMode'>
): number {
  if (
    settings?.neuralBias !== undefined &&
    Number.isFinite(settings.neuralBias)
  ) {
    return settings.neuralBias;
  }
  return template.neuralBias ?? 1.35;
}

const cloneImageCache = new Map<string, HTMLImageElement>();

async function loadCloneBackgroundImage(
  dataUrl?: string
): Promise<HTMLImageElement | null> {
  if (!dataUrl || typeof Image === 'undefined') return null;
  const cached = cloneImageCache.get(dataUrl);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (cloneImageCache.size > 12) {
        const oldest = cloneImageCache.keys().next().value;
        if (oldest) cloneImageCache.delete(oldest);
      }
      cloneImageCache.set(dataUrl, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/**
 * Mulberry32 deterministic PRNG so every page renders consistently across
 * previews and exports with identical natural variations.
 */
export function createSeededRng(seed: number): () => number {
  let t = seed >>> 0;
  return function () {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Resolves the concrete font-family string loaded by Next.js Google Fonts via CSS variable.
 */
export function resolveCssFontFamily(
  cssVar: string,
  fallbackFont: string
): string {
  if (typeof window === 'undefined') return fallbackFont;
  const computed = getComputedStyle(document.documentElement)
    .getPropertyValue(cssVar)
    .trim();
  return computed ? `${computed}, ${fallbackFont}` : fallbackFont;
}

export async function ensureTemplateFontLoaded(
  template: HandwritingTemplate
): Promise<string> {
  const family = resolveCssFontFamily(template.cssVar, template.fallbackFont);
  if (typeof document !== 'undefined' && document.fonts) {
    try {
      await document.fonts.load(
        `${template.fontWeight} ${template.fontSize}px ${family}`
      );
      await document.fonts.ready;
    } catch {
      // Fall back silently to loaded system/cursive font if font API throws
    }
  }
  return family;
}

/**
 * Creates a pixel-accurate text measurer matching drawHandwrittenTextLine character spacing
 * so lines wrap at the actual right margin instead of leaving wasted blank space.
 */
export function createCanvasTextMeasurer(
  template: HandwritingTemplate,
  settings?: Pick<AssignmentSettings, 'strokeEngineMode'>
): ((s: string) => number) | undefined {
  const useNeural = resolveActiveStrokeEngine(template, settings) === 'neural-iam';
  let fontMeasureFn: ((s: string) => number) | undefined;

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const family = resolveCssFontFamily(template.cssVar, template.fallbackFont);
      ctx.font = `${template.fontWeight} ${template.fontSize}px ${family}`;
      fontMeasureFn = (s: string) => {
        if (!s) return 0;
        const base = ctx.measureText(s).width;
        let nonSpaceCount = 0;
        for (let i = 0; i < s.length; i++) {
          if (s[i] !== ' ') nonSpaceCount++;
        }
        return base + nonSpaceCount * template.characterSpacing + 2;
      };
    }
  }

  if (useNeural) {
    return (s: string) => measureNeuralTextWidth(s, template, fontMeasureFn);
  }
  return fontMeasureFn;
}

// Paper tooth & clean single-sheet template rendering now live in ./notebook-paper.ts

function getActiveFoldYForBaseline(
  foldProfile: PageFoldProfile,
  baselineY: number
): number | null {
  for (const line of foldProfile.lines) {
    if (line.orientation !== 'horizontal') continue;
    const avgY = (line.y1 + line.y2) * 0.5;
    if (Math.abs(baselineY - avgY) < 11) {
      return avgY;
    }
  }
  return null;
}

// Binding, rulings, and cached single-sheet backgrounds live in ./notebook-paper.ts

/**
 * Draws a human hand-sketched straight line segment with subtle curvature
 * so diagram frames and tables never look like sterile CAD rectangles.
 */
function strokeOrganicPenLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rng: () => number
) {
  const midX = (x1 + x2) / 2 + (rng() - 0.5) * 1.4;
  const midY = (y1 + y2) / 2 + (rng() - 0.5) * 1.4;
  ctx.beginPath();
  ctx.moveTo(x1 + (rng() - 0.5) * 0.6, y1 + (rng() - 0.5) * 0.6);
  ctx.quadraticCurveTo(
    midX,
    midY,
    x2 + (rng() - 0.5) * 0.6,
    y2 + (rng() - 0.5) * 0.6
  );
  ctx.stroke();
}

function drawStrikeOverlay(
  ctx: CanvasRenderingContext2D,
  startX: number,
  endX: number,
  centerY: number,
  xHeightPx: number,
  penColor: string,
  style: StrikeStyle,
  rng: () => number
) {
  const padStart = startX - 3;
  const padEnd = endX + 3.5;
  const w = Math.max(10, padEnd - padStart);
  const bandHalfH = Math.max(4, xHeightPx * 0.48);

  ctx.save();
  ctx.strokeStyle = penColor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (style === 'single-cut') {
    ctx.globalAlpha = 0.94;
    ctx.lineWidth = Math.max(1.55, xHeightPx * 0.16);
    const leftY = centerY + 1.4 + (rng() - 0.5) * 1.4;
    const rightY = centerY - 1.6 + (rng() - 0.5) * 1.4;
    ctx.beginPath();
    ctx.moveTo(padStart, leftY);
    ctx.quadraticCurveTo(
      padStart + w * 0.5,
      (leftY + rightY) * 0.5 + (rng() - 0.5) * 2.2,
      padEnd,
      rightY
    );
    ctx.stroke();
  } else if (style === 'double-slash') {
    for (let s = 0; s < 2; s++) {
      ctx.globalAlpha = s === 0 ? 0.92 : 0.84;
      ctx.lineWidth = Math.max(1.35, xHeightPx * 0.14);
      const offset = s === 0 ? -bandHalfH * 0.34 : bandHalfH * 0.34;
      const y1 = centerY + offset + (rng() - 0.5) * 1.2;
      const y2 = centerY - offset * 0.65 + (rng() - 0.5) * 1.4;
      ctx.beginPath();
      ctx.moveTo(padStart, y1);
      ctx.quadraticCurveTo(
        padStart + w * 0.52,
        (y1 + y2) * 0.5 + (rng() - 0.5) * 1.8,
        padEnd,
        y2
      );
      ctx.stroke();
    }
  } else {
    // Brisk looped scribble centered tightly across the letterforms
    ctx.globalAlpha = 0.88;
    ctx.lineWidth = Math.max(1.2, xHeightPx * 0.125);
    const loops = Math.max(4, Math.min(7, Math.round(w / 7.5)));
    ctx.beginPath();
    ctx.moveTo(padStart, centerY + 1.0);
    for (let k = 0; k < loops; k++) {
      const lx1 = padStart + ((k + 0.45) / loops) * w;
      const lx2 = padStart + ((k + 0.95) / loops) * w;
      const peakY = centerY - bandHalfH * (0.72 + rng() * 0.25);
      const valleyY = centerY + bandHalfH * (0.68 + rng() * 0.25);
      ctx.quadraticCurveTo(lx1, peakY, lx1 + (lx2 - lx1) * 0.45, valleyY);
      ctx.quadraticCurveTo(lx2, peakY + 1.8, lx2, centerY + (rng() - 0.5) * 1.6);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawCaretInsertion(
  ctx: CanvasRenderingContext2D,
  x: number,
  baselineY: number,
  lineHeightPx: number,
  insertedWord: string,
  template: HandwritingTemplate,
  fontFamily: string,
  penColor: string,
  rng: () => number,
  inkVariation: boolean,
  useNeuralEngine = false,
  neuralBias = 1.35
): number {
  const gapPx = 12;
  const caretCenterX = x + gapPx * 0.5;

  // Draw small handwritten caret ^ slightly below baseline
  ctx.save();
  ctx.strokeStyle = penColor;
  ctx.globalAlpha = 0.86;
  ctx.lineWidth = 1.05 * template.penThickness;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(caretCenterX - 3.8, baselineY + 3.8);
  ctx.lineTo(caretCenterX + (rng() - 0.5) * 0.7, baselineY - 2.0);
  ctx.lineTo(caretCenterX + 4.0, baselineY + 3.6);
  ctx.stroke();
  ctx.restore();

  // Draw inserted word neatly above the caret using the active stroke engine
  const smallSize = Math.max(11, Math.round(template.fontSize * 0.75));
  const insertY = baselineY - Math.max(11, lineHeightPx * 0.46);
  let canDrawNeural = useNeuralEngine;
  if (canDrawNeural) {
    for (let k = 0; k < insertedWord.length; k++) {
      if (!hasNeuralGlyph(insertedWord[k])) {
        canDrawNeural = false;
        break;
      }
    }
  }

  if (canDrawNeural) {
    const estW = measureNeuralTextWidth(insertedWord, {
      ...template,
      fontSize: smallSize,
    });
    drawNeuralWordRun(
      ctx,
      insertedWord,
      caretCenterX - estW * 0.44,
      insertY,
      rng,
      {
        fontSizePx: smallSize,
        penColor,
        penThickness: template.penThickness * 0.92,
        characterSpacing: template.characterSpacing,
        wordSpacingVariation: template.wordSpacingVariation,
        baselineVariation: template.baselineVariation * 0.75,
        letterRotationRange: template.letterRotationRange,
        slantDegrees: template.slantDegrees - 1.4,
        joinStyle: template.joinStyle ?? 'semi-cursive',
        bias: neuralBias,
        inkVariation,
        startX: caretCenterX - estW * 0.44,
        lineRefWidth: 180,
        lineSlopePx: -0.4,
        waveAmpPx: 0.25,
        linePhase: rng() * Math.PI * 2,
        foldDeflectY: 0,
        hurried: true,
        penTip: template.penTip,
        charWidthScale: template.charWidthScale,
        xHeightScale: template.xHeightScale,
        writerVariantSeed: template.writerVariantSeed,
      }
    );
    return x + gapPx;
  }

  ctx.save();
  ctx.font = `${template.fontWeight} ${smallSize}px ${fontFamily}`;
  const wordW = ctx.measureText(insertedWord).width;
  ctx.translate(caretCenterX - wordW * 0.44, insertY);
  ctx.rotate(((-2.2 + (rng() - 0.5) * 1.8) * Math.PI) / 180);
  ctx.fillStyle = penColor;
  ctx.globalAlpha = 0.9;
  ctx.fillText(insertedWord, 0, 0);
  if (inkVariation) {
    ctx.globalAlpha = 0.14 * template.penThickness;
    ctx.fillText(insertedWord, 0.3, 0.2);
  }
  ctx.restore();

  return x + gapPx;
}

function drawHandwrittenTextLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  startX: number,
  baselineY: number,
  template: HandwritingTemplate,
  fontFamily: string,
  penColor: string,
  rng: () => number,
  options?: {
    fontSizeScale?: number;
    bold?: boolean;
    mono?: boolean;
    underline?: boolean;
    lineWidthPx?: number;
    lineSlopePx?: number;
    waveAmpPx?: number;
    inkVariation?: boolean;
    foldY?: number | null;
    segments?: LineSegment[];
    lineHeightPx?: number;
    strokeEngine?: 'font' | 'neural-iam';
    neuralBias?: number;
    lastVariantByChar?: Map<string, number>;
  }
) {
  const fontSize = Math.round(template.fontSize * (options?.fontSizeScale ?? 1));
  const weight = options?.bold
    ? Math.min(700, template.fontWeight + 150)
    : template.fontWeight;
  const family = options?.mono ? `'JetBrains Mono', monospace` : fontFamily;
  const inkVariation = options?.inkVariation ?? true;
  const joinStyle = options?.mono ? 'print' : template.joinStyle ?? 'print';
  const useNeuralEngine =
    !options?.mono &&
    (options?.strokeEngine ?? template.strokeEngine ?? 'font') === 'neural-iam';
  const neuralBias = options?.neuralBias ?? template.neuralBias ?? 1.35;
  const lineMotorState = createLineMotorState(neuralBias, rng);

  ctx.save();
  if (inkVariation && !options?.mono) {
    ctx.globalCompositeOperation = 'multiply';
  }
  ctx.font = `${weight} ${fontSize}px ${family}`;
  ctx.fillStyle = penColor;
  ctx.textBaseline = 'alphabetic';

  const baseSlantRad = (template.slantDegrees * Math.PI) / 180;
  const linePhase = rng() * Math.PI * 2;
  const lineDriftAmp =
    options?.waveAmpPx ??
    Math.min(1.2, 0.42 + template.baselineVariation * 0.55);
  const lineSlopePx = options?.lineSlopePx ?? 0;
  const lineRefWidth = Math.max(120, options?.lineWidthPx ?? 600);

  let cursorX = startX;
  const segments: LineSegment[] =
    options?.segments && options.segments.length > 0
      ? options.segments
      : [{ kind: 'text', text }];

  const foldY = options?.foldY ?? null;
  const foldDeflectY =
    foldY !== null && Math.abs(baselineY - foldY) < 10
      ? (baselineY >= foldY ? 0.9 : -0.8)
      : 0;

  const drawWordRun = (
    word: string,
    hurried = false
  ): { avgBaselineY: number; minX: number; maxX: number } => {
    if (useNeuralEngine) {
      let allSupported = true;
      for (let k = 0; k < word.length; k++) {
        if (!hasNeuralGlyph(word[k])) {
          allSupported = false;
          break;
        }
      }
      if (allSupported) {
        const neuralRes = drawNeuralWordRun(ctx, word, cursorX, baselineY, rng, {
          fontSizePx: fontSize,
          penColor,
          penThickness: template.penThickness,
          characterSpacing: template.characterSpacing,
          wordSpacingVariation: template.wordSpacingVariation,
          baselineVariation: template.baselineVariation,
          letterRotationRange: template.letterRotationRange,
          slantDegrees: template.slantDegrees,
          joinStyle,
          bias: neuralBias,
          inkVariation,
          bold: options?.bold,
          startX,
          lineRefWidth,
          lineSlopePx,
          waveAmpPx: lineDriftAmp,
          linePhase,
          foldDeflectY,
          hurried,
          penTip: template.penTip,
          charWidthScale: template.charWidthScale,
          xHeightScale: template.xHeightScale,
          writerVariantSeed: template.writerVariantSeed,
          motorState: lineMotorState,
          lastVariantByChar: options?.lastVariantByChar,
        });
        cursorX = neuralRes.endX;
        return {
          avgBaselineY: neuralRes.avgBaselineY,
          minX: neuralRes.minX,
          maxX: neuralRes.maxX,
        };
      }
    }

    const wordSlopeOffset = (rng() - 0.5) * template.baselineVariation * 0.72;
    const wordSlantDelta =
      (((rng() - 0.5) * (hurried ? 1.8 : 1.05)) * Math.PI) / 180;
    const wordInkPressure =
      (inkVariation ? 0.85 + rng() * 0.13 : 0.92) *
      Math.min(1.05, template.penThickness) *
      (hurried ? 0.88 : 1);

    const clusterStep = joinStyle === 'cursive' ? 3 : 1;
    const minX = cursorX;
    let baselineSum = 0;
    let baselineCount = 0;

    for (let j = 0; j < word.length; ) {
      const len =
        clusterStep > 1
          ? Math.min(clusterStep, word.length - j)
          : 1;
      const chunk = word.slice(j, j + len);
      const prevPrefix = word.slice(0, j);
      const nextPrefix = word.slice(0, j + len);

      const kernAdvance =
        ctx.measureText(nextPrefix).width - ctx.measureText(prevPrefix).width;

      const progress = Math.max(
        0,
        Math.min(1.05, (cursorX - startX) / lineRefWidth)
      );
      const waveDriftY =
        Math.sin(progress * Math.PI * 1.5 + linePhase) * lineDriftAmp;
      const slopeY = lineSlopePx * progress;
      const jitterY =
        (rng() - 0.5) * 1.55 * template.baselineVariation +
        wordSlopeOffset +
        waveDriftY +
        slopeY +
        foldDeflectY;

      const charBaselineY = baselineY + jitterY;
      baselineSum += charBaselineY;
      baselineCount++;

      const rotRad =
        (((rng() - 0.5) * 2 * template.letterRotationRange * (joinStyle === 'cursive' ? 0.55 : 1)) *
          Math.PI) /
        180;

      const fatigueStretch = inkVariation ? 1 + progress * 0.025 : 1;
      const scaleY = (0.975 + rng() * 0.05) * (hurried ? 0.96 : 1);
      const scaleX = (0.985 + rng() * 0.032) * fatigueStretch;
      const wordFade =
        inkVariation && word.length > 4
          ? 1 - (j / word.length) * 0.06
          : 1;
      const alpha = inkVariation
        ? Math.min(
            0.97,
            Math.max(0.74, (wordInkPressure + (rng() - 0.5) * 0.08) * wordFade)
          )
        : 0.93;

      ctx.save();
      ctx.translate(cursorX, charBaselineY);
      if (baseSlantRad !== 0 || wordSlantDelta !== 0 || rotRad !== 0) {
        ctx.transform(1, 0, Math.tan(baseSlantRad + wordSlantDelta), 1, 0, 0);
        ctx.rotate(rotRad);
      }
      ctx.scale(scaleX, scaleY);

      ctx.globalAlpha = alpha;
      ctx.fillText(chunk, 0, 0);

      if (!options?.mono && inkVariation) {
        ctx.globalAlpha = 0.16 * template.penThickness;
        ctx.fillText(chunk, 0.34, 0.22);
        // Subtle ink pooling at word initial stroke & medium nib weight
        if (j === 0 && rng() > 0.35) {
          ctx.globalAlpha = 0.12 * template.penThickness;
          ctx.fillText(chunk, -0.22, 0.15);
        }
        if (template.penThickness > 1.0 && rng() > 0.6) {
          ctx.globalAlpha = 0.09;
          ctx.fillText(chunk, -0.18, 0.28);
        }
      }
      ctx.restore();

      const spacingJitter =
        joinStyle === 'cursive'
          ? (rng() - 0.5) * 0.14
          : (rng() - 0.5) * 0.34;
      const extraSpacing =
        options?.mono
          ? 0
          : len * template.characterSpacing + spacingJitter;
      cursorX += Math.max(1.5, kernAdvance + extraSpacing);
      j += len;
    }

    return {
      avgBaselineY: baselineCount > 0 ? baselineSum / baselineCount : baselineY,
      minX,
      maxX: cursorX,
    };
  };

  const spaceWidth = useNeuralEngine
    ? Math.max(5, fontSize * 0.31)
    : ctx.measureText(' ').width;

  for (const seg of segments) {
    if (seg.kind === 'pause-gap') {
      cursorX += seg.widthPx;
      continue;
    }

    if (seg.kind === 'caret-insert') {
      cursorX = drawCaretInsertion(
        ctx,
        cursorX,
        baselineY,
        options?.lineHeightPx ?? 28,
        seg.text,
        template,
        family,
        penColor,
        rng,
        inkVariation,
        useNeuralEngine,
        neuralBias
      );
      continue;
    }

    if (seg.kind === 'strike') {
      const strikeStart = cursorX + 1.5;
      cursorX = strikeStart;
      const runInfo = drawWordRun(seg.text, true);
      const measured = ctx.measureText(seg.text.toLowerCase());
      const ascent =
        typeof measured.actualBoundingBoxAscent === 'number' &&
        measured.actualBoundingBoxAscent > 3
          ? Math.min(fontSize * 0.65, measured.actualBoundingBoxAscent)
          : fontSize * 0.44;
      // Center cut stroke directly through the vertical body of the rendered letters
      const wordCenterY = runInfo.avgBaselineY - ascent * 0.52;
      drawStrikeOverlay(
        ctx,
        runInfo.minX,
        runInfo.maxX,
        wordCenterY,
        ascent,
        penColor,
        seg.style,
        rng
      );
      cursorX += 3;
      continue;
    }

    const parts = seg.text.split(/( )/);
    for (const part of parts) {
      if (part === '') continue;
      if (part === ' ') {
        const wordJitter = (rng() - 0.5) * template.wordSpacingVariation * 0.7;
        cursorX += Math.max(
          3,
          spaceWidth * lineMotorState.wordGapScale + wordJitter
        );
      } else {
        drawWordRun(part, false);
      }
    }
  }

  if (options?.underline && text.trim().length > 0) {
    ctx.save();
    ctx.strokeStyle = penColor;
    ctx.globalAlpha = 0.62;
    ctx.lineWidth = 1.05 * template.penThickness;
    ctx.lineCap = 'round';
    const endX = cursorX;
    const midX = (startX + endX) / 2;
    const startY = baselineY + 4.2 + (rng() - 0.5) * 1.1;
    const endY = baselineY + 3.6 + (rng() - 0.5) * 1.3;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(
      midX,
      baselineY + 4.4 + (rng() - 0.5) * 1.8,
      endX,
      endY
    );
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
  return cursorX;
}

let cachedNoisePatternCanvas: HTMLCanvasElement | null = null;

function getNoisePatternCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedNoisePatternCanvas) return cachedNoisePatternCanvas;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const nctx = c.getContext('2d');
  if (!nctx) return null;

  const img = nctx.createImageData(size, size);
  const data = img.data;
  const rng = createSeededRng(20260826);
  for (let i = 0; i < data.length; i += 4) {
    const v = Math.round(128 + (rng() - 0.5) * 110);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 48;
  }
  nctx.putImageData(img, 0, 0);
  cachedNoisePatternCanvas = c;
  return c;
}

function applyPagePostFilter(
  destCtx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  geometry: PageGeometry,
  paper: PaperTemplate,
  pageNumber: number,
  realismSeed: number,
  filterSettings: ResolvedPageFilterSettings,
  scale: number
) {
  const { widthPx, heightPx } = geometry;
  const scaledW = Math.round(widthPx * scale);
  const scaledH = Math.round(heightPx * scale);
  const rng = createSeededRng(
    hashString(`filter-${pageNumber}-${realismSeed}-${filterSettings.preset}`)
  );

  // Fill base background so subtle page tilt never exposes transparent pixels
  destCtx.save();
  destCtx.fillStyle = filterSettings.grayscale ? '#F8FAFC' : paper.backgroundHex;
  destCtx.fillRect(0, 0, scaledW, scaledH);

  // Build composite optical & tonal CSS filter string
  const filterParts: string[] = [];
  if (filterSettings.blurPx > 0.01) {
    filterParts.push(`blur(${(filterSettings.blurPx * scale).toFixed(2)}px)`);
  }
  if (Math.abs(filterSettings.contrast - 1) > 0.01) {
    filterParts.push(`contrast(${filterSettings.contrast.toFixed(2)})`);
  }
  if (Math.abs(filterSettings.brightness - 1) > 0.01) {
    filterParts.push(`brightness(${filterSettings.brightness.toFixed(2)})`);
  }
  if (filterSettings.grayscale) {
    filterParts.push('grayscale(1)');
  } else {
    if (Math.abs(filterSettings.saturate - 1) > 0.01) {
      filterParts.push(`saturate(${filterSettings.saturate.toFixed(2)})`);
    }
    if (filterSettings.sepia > 0.005) {
      filterParts.push(`sepia(${filterSettings.sepia.toFixed(2)})`);
    }
  }

  destCtx.save();
  if (filterSettings.pageTilt) {
    // Deterministic subtle per-page scanner/phone angle (-0.65° to +0.65°, avoiding dead 0°)
    const sign = (pageNumber + realismSeed) % 2 === 0 ? 1 : -1;
    const deg = sign * (0.28 + rng() * 0.38);
    const rad = (deg * Math.PI) / 180;
    destCtx.translate(scaledW * 0.5, scaledH * 0.5);
    destCtx.rotate(rad);
    destCtx.scale(1.022, 1.022);
    destCtx.translate(-scaledW * 0.5, -scaledH * 0.5);
  }

  if (filterParts.length > 0 && 'filter' in destCtx) {
    destCtx.filter = filterParts.join(' ');
  }
  destCtx.drawImage(sourceCanvas, 0, 0, scaledW, scaledH);
  destCtx.restore();

  // Warm indoor light or cool flatbed scanner color cast
  if (!filterSettings.grayscale && Math.abs(filterSettings.warmth) > 0.5) {
    destCtx.save();
    if (filterSettings.warmth > 0) {
      const alpha = Math.min(0.16, (filterSettings.warmth / 30) * 0.14);
      destCtx.fillStyle = `rgba(255, 204, 136, ${alpha.toFixed(3)})`;
    } else {
      const alpha = Math.min(0.12, (Math.abs(filterSettings.warmth) / 25) * 0.11);
      destCtx.fillStyle = `rgba(186, 218, 255, ${alpha.toFixed(3)})`;
    }
    destCtx.globalCompositeOperation = 'multiply';
    destCtx.fillRect(0, 0, scaledW, scaledH);
    destCtx.restore();
  }

  // Natural phone/desk-lamp directional ambient shadow across sheet
  if (filterSettings.lightingShadow > 0.01) {
    const s = filterSettings.lightingShadow;
    destCtx.save();
    destCtx.globalCompositeOperation = 'multiply';
    const cornerIdx = (pageNumber + Math.floor(rng() * 4)) % 4;
    const x0 = cornerIdx === 0 || cornerIdx === 2 ? 0 : scaledW;
    const y0 = cornerIdx === 0 || cornerIdx === 1 ? 0 : scaledH;
    const x1 = scaledW - x0;
    const y1 = scaledH - y0;

    const dirGrad = destCtx.createLinearGradient(x0, y0, x1, y1);
    dirGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    dirGrad.addColorStop(0.55, `rgba(245, 243, 238, ${(1 - 0.03 * s).toFixed(3)})`);
    dirGrad.addColorStop(
      1,
      `rgba(196, 198, 206, ${(1 - 0.16 * s).toFixed(3)})`
    );
    destCtx.fillStyle = dirGrad;
    destCtx.fillRect(0, 0, scaledW, scaledH);

    // Soft outer camera vignette
    const vig = destCtx.createRadialGradient(
      scaledW * 0.5,
      scaledH * 0.5,
      Math.min(scaledW, scaledH) * 0.34,
      scaledW * 0.5,
      scaledH * 0.5,
      Math.max(scaledW, scaledH) * 0.78
    );
    vig.addColorStop(0, 'rgba(255, 255, 255, 1)');
    vig.addColorStop(1, `rgba(182, 188, 198, ${(1 - 0.14 * s).toFixed(3)})`);
    destCtx.fillStyle = vig;
    destCtx.fillRect(0, 0, scaledW, scaledH);
    destCtx.restore();
  }

  // Photographic sensor grain / scanner luminance noise
  if (filterSettings.noise > 0.01) {
    const noiseTile = getNoisePatternCanvas();
    if (noiseTile) {
      const pattern = destCtx.createPattern(noiseTile, 'repeat');
      if (pattern) {
        destCtx.save();
        destCtx.globalAlpha = Math.min(0.45, filterSettings.noise * 0.36);
        destCtx.globalCompositeOperation = 'overlay';
        destCtx.translate(Math.round(rng() * 120), Math.round(rng() * 120));
        destCtx.fillStyle = pattern;
        destCtx.fillRect(-120, -120, scaledW + 240, scaledH + 240);
        destCtx.restore();
      }
    }

    // Subtle scanner/photocopy dust micro-specks when grain is noticeable
    if (filterSettings.noise >= 0.25) {
      const speckCount = Math.round(45 * filterSettings.noise);
      destCtx.save();
      for (let i = 0; i < speckCount; i++) {
        const sx = rng() * scaledW;
        const sy = rng() * scaledH;
        const sr = (0.5 + rng() * 0.9) * scale;
        destCtx.fillStyle = `rgba(51, 65, 85, ${(0.08 + rng() * 0.12).toFixed(2)})`;
        destCtx.fillRect(sx, sy, sr, sr);
      }
      destCtx.restore();
    }
  }

  destCtx.restore();
}

function drawCyanHighlighterBand(
  ctx: CanvasRenderingContext2D,
  startX: number,
  widthPx: number,
  baselineY: number,
  fontSize: number,
  rng: () => number
) {
  const padLeft = 2;
  const padRight = 1;
  const x1 = startX - padLeft;
  const x2 = startX + widthPx + padRight;
  const span = Math.max(20, x2 - x1);
  const centerY = baselineY - fontSize * 0.27;
  const bandWidth = Math.max(10.5, Math.round(fontSize * 0.66));
  const halfH = bandWidth * 0.5;
  const midY = centerY + (rng() - 0.5) * 1.1;
  const startDrift = (rng() - 0.5) * 1.2;
  const midDrift = (rng() - 0.5) * 1.6;
  const endDrift = (rng() - 0.5) * 1.4;
  const bevel = 3.2;

  ctx.save();
  ctx.globalCompositeOperation = 'multiply';

  // Primary translucent hand-swept chisel marker path with soft tapered angled ends (no flat box edge)
  ctx.fillStyle = 'rgba(134, 232, 248, 0.36)';
  ctx.beginPath();
  ctx.moveTo(x1 + bevel, midY - halfH + startDrift);
  ctx.quadraticCurveTo(
    x1 + span * 0.48,
    midY - halfH * 0.94 + midDrift,
    x2 - 1.5,
    midY - halfH * 0.88 + endDrift
  );
  // Natural angled felt-tip lift-off taper
  ctx.quadraticCurveTo(
    x2 + 2.8,
    midY - halfH * 0.12 + endDrift,
    x2 - bevel * 0.8,
    midY + halfH * 0.9 + endDrift
  );
  ctx.quadraticCurveTo(
    x1 + span * 0.52,
    midY + halfH * 0.96 + midDrift,
    x1 - 0.5,
    midY + halfH * 0.86 + startDrift
  );
  ctx.quadraticCurveTo(
    x1 - 2.4,
    midY + startDrift,
    x1 + bevel,
    midY - halfH + startDrift
  );
  ctx.closePath();
  ctx.fill();

  // Gentle soft feather pass along the middle & lower capillary pooling edge
  ctx.strokeStyle = 'rgba(165, 243, 252, 0.30)';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(4.5, bandWidth * 0.46);
  ctx.beginPath();
  ctx.moveTo(x1 + 2.5, midY + startDrift + 0.3);
  ctx.quadraticCurveTo(
    x1 + span * 0.5,
    midY + midDrift + 0.4,
    x2 - 3.0,
    midY + endDrift + 0.2
  );
  ctx.stroke();

  // Subtle translucent ink pooling along bottom sweep edge (softly feathered, not a box)
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.20)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x1 + 3, midY + halfH * 0.72 + startDrift);
  ctx.quadraticCurveTo(
    x1 + span * 0.5,
    midY + halfH * 0.78 + midDrift,
    x2 - 3.5,
    midY + halfH * 0.7 + endDrift
  );
  ctx.stroke();

  ctx.restore();
}

function drawCircledNumberMarker(
  ctx: CanvasRenderingContext2D,
  numStr: string,
  centerX: number,
  baselineY: number,
  template: HandwritingTemplate,
  fontFamily: string,
  penColor: string,
  rng: () => number,
  strokeEngine: 'font' | 'neural-iam' = 'font',
  neuralBias = 1.35
) {
  const cleanNum = numStr.replace(/[^\dA-Za-z]/g, '') || numStr;
  const fontSize = Math.round(template.fontSize * 0.84);
  const circleY = baselineY - template.fontSize * 0.28;
  const rx = Math.max(8, template.fontSize * 0.46) + (rng() - 0.5) * 0.8;
  const ry = rx * 0.92 + (rng() - 0.5) * 0.8;

  // Hand-penned organic closed loop with slight overlap tail instead of robotic ellipse
  ctx.save();
  ctx.strokeStyle = penColor;
  ctx.globalAlpha = 0.84;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.02 * template.penThickness;
  ctx.beginPath();
  const startAngle = -Math.PI * 0.65 + (rng() - 0.5) * 0.25;
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = startAngle + t * Math.PI * 2.08;
    const wobble = 1 + Math.sin(ang * 3 + rng() * 0.3) * 0.045;
    const px = centerX + Math.cos(ang) * rx * wobble;
    const py = circleY + Math.sin(ang) * ry * wobble;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  let canDrawNeural = strokeEngine === 'neural-iam';
  if (canDrawNeural) {
    for (let k = 0; k < cleanNum.length; k++) {
      if (!hasNeuralGlyph(cleanNum[k])) {
        canDrawNeural = false;
        break;
      }
    }
  }

  if (canDrawNeural) {
    const numW = measureNeuralTextWidth(cleanNum, { ...template, fontSize });
    drawNeuralWordRun(
      ctx,
      cleanNum,
      centerX - numW * 0.44,
      baselineY - 0.5,
      rng,
      {
        fontSizePx: fontSize,
        penColor,
        penThickness: template.penThickness,
        characterSpacing: template.characterSpacing,
        wordSpacingVariation: template.wordSpacingVariation,
        baselineVariation: template.baselineVariation * 0.5,
        letterRotationRange: template.letterRotationRange,
        slantDegrees: template.slantDegrees,
        joinStyle: 'print',
        bias: neuralBias,
        inkVariation: true,
        startX: centerX - numW * 0.44,
        lineRefWidth: 60,
        lineSlopePx: 0,
        waveAmpPx: 0,
        linePhase: 0,
        foldDeflectY: 0,
        penTip: template.penTip,
        charWidthScale: template.charWidthScale,
        xHeightScale: template.xHeightScale,
        writerVariantSeed: template.writerVariantSeed,
      }
    );
  } else {
    ctx.font = `${template.fontWeight} ${fontSize}px ${fontFamily}`;
    ctx.fillStyle = penColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(cleanNum, centerX, baselineY - 0.5);
  }
  ctx.restore();
}

function renderAssignmentHeaderZone(
  ctx: CanvasRenderingContext2D,
  page: PagePlan,
  geometry: PageGeometry,
  template: HandwritingTemplate,
  paper: PaperTemplate,
  settings: AssignmentSettings,
  fontFamily: string,
  penColor: string,
  naturalMarginDrift: boolean,
  inkVariation: boolean,
  rng: () => number
) {
  const firstRuleY = geometry.marginTopPx + geometry.headerPx;
  const leftMarginRuleX = getLeftMarginRuleX(geometry, paper);

  const studentLineParts = settings.showHeader
    ? [
        settings.studentName?.trim(),
        settings.rollNumber?.trim(),
        settings.classSection?.trim(),
      ].filter((v): v is string => Boolean(v))
    : [];
  const studentHeaderStr = studentLineParts.join('  -  ');
  const titleStr = settings.showHeader ? settings.headerTitle.trim() : '';
  const dateStr = settings.showHeader ? settings.headerDate?.trim() || '' : '';

  const strokeEngine = resolveActiveStrokeEngine(template, settings);
  const neuralBias = resolveActiveNeuralBias(template, settings);

  // Fill top-right printed Page No. / Date box if paper has one (only write Page No. when kept)
  if (paper.hasTopRightPageBox) {
    const boxW = 136;
    const boxH = 36;
    const boxX = geometry.widthPx - geometry.marginRightPx - boxW;
    const boxY = Math.max(8, firstRuleY - boxH - 8);
    const pageInfo = getDisplayPageNumberInfo(page.pageNumber, 1, settings);
    if (pageInfo.visible) {
      drawHandwrittenTextLine(
        ctx,
        pageInfo.boxLabel,
        boxX + 58,
        boxY + 14,
        template,
        fontFamily,
        penColor,
        rng,
        { fontSizeScale: 0.74, lineWidthPx: 70, inkVariation, strokeEngine, neuralBias }
      );
    }
    if (dateStr) {
      drawHandwrittenTextLine(
        ctx,
        dateStr,
        boxX + 42,
        boxY + 30.5,
        template,
        fontFamily,
        penColor,
        rng,
        { fontSizeScale: 0.7, lineWidthPx: 86, inkVariation, strokeEngine, neuralBias }
      );
    }
  }

  // Fill University Assignment Sheet printed Topic / Date box
  if (paper.hasTopicDateBox) {
    const boxX = leftMarginRuleX + 10;
    const boxW = Math.max(
      240,
      geometry.widthPx - geometry.marginRightPx - boxX - 4
    );
    const boxH = 26;
    const boxY = Math.max(22, firstRuleY - boxH - 10);

    if (page.pageNumber === 1 && studentHeaderStr) {
      let sw = 0;
      if (strokeEngine === 'neural-iam') {
        sw = measureNeuralTextWidth(studentHeaderStr, {
          ...template,
          fontSize: Math.round(template.fontSize * 0.9),
        });
      } else {
        ctx.save();
        ctx.font = `${template.fontWeight} ${Math.round(
          template.fontSize * 0.9
        )}px ${fontFamily}`;
        sw = ctx.measureText(studentHeaderStr).width;
        ctx.restore();
      }
      const sx = Math.max(boxX + 4, boxX + (boxW - sw) * 0.35);
      drawHandwrittenTextLine(
        ctx,
        studentHeaderStr,
        sx,
        Math.max(15, boxY - 4),
        template,
        fontFamily,
        penColor,
        rng,
        { fontSizeScale: 0.9, lineWidthPx: boxW, inkVariation, strokeEngine, neuralBias }
      );
    }

    if (titleStr && page.pageNumber === 1) {
      drawHandwrittenTextLine(
        ctx,
        titleStr,
        boxX + 42,
        boxY + 18,
        template,
        fontFamily,
        penColor,
        rng,
        {
          fontSizeScale: 0.84,
          lineWidthPx: boxW - 195,
          inkVariation,
          strokeEngine,
          neuralBias,
        }
      );
    } else if (titleStr) {
      ctx.save();
      ctx.globalAlpha = 0.62;
      drawHandwrittenTextLine(
        ctx,
        titleStr,
        boxX + 42,
        boxY + 18,
        template,
        fontFamily,
        penColor,
        rng,
        {
          fontSizeScale: 0.76,
          lineWidthPx: boxW - 195,
          inkVariation,
          strokeEngine,
          neuralBias,
        }
      );
      ctx.restore();
    }

    if (dateStr) {
      drawHandwrittenTextLine(
        ctx,
        dateStr,
        boxX + boxW - 118,
        boxY + 18,
        template,
        fontFamily,
        penColor,
        rng,
        { fontSizeScale: 0.78, lineWidthPx: 112, inkVariation, strokeEngine, neuralBias }
      );
    }
    return;
  }

  // Standard sheets: render optional student info + assignment title neatly above firstRuleY
  const rightReservedPx = paper.hasTopRightPageBox ? 146 : 0;
  const availableHeaderW = Math.max(
    180,
    geometry.printableWidthPx - rightReservedPx
  );
  const headerY = Math.max(24, firstRuleY - 12);

  if (page.pageNumber === 1) {
    if (studentHeaderStr && titleStr) {
      // Student name/roll/section neatly on top line, assignment title below it
      drawHandwrittenTextLine(
        ctx,
        studentHeaderStr,
        geometry.marginLeftPx + (naturalMarginDrift ? (rng() - 0.4) * 4 : 0),
        Math.max(14, headerY - 18),
        template,
        fontFamily,
        penColor,
        rng,
        { fontSizeScale: 0.76, lineWidthPx: availableHeaderW, inkVariation, strokeEngine, neuralBias }
      );
    } else if (studentHeaderStr && !titleStr) {
      drawHandwrittenTextLine(
        ctx,
        studentHeaderStr,
        geometry.marginLeftPx + (naturalMarginDrift ? (rng() - 0.4) * 4 : 0),
        headerY,
        template,
        fontFamily,
        penColor,
        rng,
        { fontSizeScale: 0.84, lineWidthPx: availableHeaderW, inkVariation, strokeEngine, neuralBias }
      );
    }

    if (titleStr) {
      let titleW = 0;
      if (strokeEngine === 'neural-iam') {
        titleW = measureNeuralTextWidth(titleStr, {
          ...template,
          fontSize: Math.round(template.fontSize * 0.94),
        });
      } else {
        ctx.save();
        ctx.font = `${Math.min(700, template.fontWeight + 150)} ${Math.round(
          template.fontSize * 0.94
        )}px ${fontFamily}`;
        titleW = ctx.measureText(titleStr).width;
        ctx.restore();
      }
      const titleX =
        paper.hasTopRightPageBox && titleW < availableHeaderW - 24
          ? geometry.marginLeftPx +
            Math.max(0, (availableHeaderW - titleW) * 0.42)
          : geometry.marginLeftPx + (naturalMarginDrift ? (rng() - 0.4) * 5 : 0);

      drawHandwrittenTextLine(
        ctx,
        titleStr,
        titleX,
        headerY,
        template,
        fontFamily,
        penColor,
        rng,
        {
          fontSizeScale: 0.94,
          bold: true,
          underline: true,
          lineWidthPx: availableHeaderW,
          inkVariation,
          strokeEngine,
          neuralBias,
        }
      );
    }

    if (
      dateStr &&
      !paper.hasTopRightPageBox &&
      settings.pageNumberPosition !== 'top-right'
    ) {
      drawHandwrittenTextLine(
        ctx,
        `Date: ${dateStr}`,
        geometry.widthPx - geometry.marginRightPx - 120,
        headerY,
        template,
        fontFamily,
        penColor,
        rng,
        { fontSizeScale: 0.76, lineWidthPx: 118, inkVariation, strokeEngine, neuralBias }
      );
    }
  } else if (titleStr) {
    ctx.save();
    ctx.globalAlpha = 0.65;
    drawHandwrittenTextLine(
      ctx,
      titleStr,
      geometry.marginLeftPx + (naturalMarginDrift ? (rng() - 0.4) * 4 : 0),
      headerY,
      template,
      fontFamily,
      penColor,
      rng,
      {
        fontSizeScale: 0.78,
        lineWidthPx: availableHeaderW,
        inkVariation,
        strokeEngine,
        neuralBias,
      }
    );
    ctx.restore();
  }
}

export function getLineBaselineY(
  geometry: PageGeometry,
  lineIndex: number,
  isExactClonedPage = false
): number {
  const firstRuleY = geometry.marginTopPx + geometry.headerPx;
  return isExactClonedPage
    ? firstRuleY + (lineIndex + 1) * geometry.lineHeightPx - 4
    : firstRuleY + (lineIndex + 1) * geometry.lineHeightPx - 5;
}

function renderRawPageToContext(
  ctx: CanvasRenderingContext2D,
  page: PagePlan,
  totalPages: number,
  geometry: PageGeometry,
  template: HandwritingTemplate,
  paper: PaperTemplate,
  settings: AssignmentSettings,
  fontFamily: string,
  penColor: string,
  clonedBgImage?: HTMLImageElement | null
) {
  const foldProfile = drawSingleSheetPaperBackground(
    ctx,
    geometry,
    paper,
    settings,
    page.pageNumber,
    clonedBgImage
  );

  const mistakesMode = settings.humanMistakes ?? 'subtle';
  const naturalMarginDrift = settings.naturalMarginDrift ?? true;
  const inkVariation = settings.inkVariation ?? true;
  const realismSeed = settings.realismSeed ?? 1;
  const strokeEngine = resolveActiveStrokeEngine(template, settings);
  const neuralBias = resolveActiveNeuralBias(template, settings);
  const formatting = resolveFormattingPreset(template, settings);
  const useHandwrittenCode = formatting.handwrittenCode;

  const isExactClonedPage = Boolean(
    settings.clonedHandwriting?.enabled &&
      settings.clonedHandwriting.renderMode === 'exact-page' &&
      clonedBgImage
  );

  const pageSeedStr = `${realismSeed}-${page.pageNumber}-${template.id}-${paper.id}-${strokeEngine}-${neuralBias}-${page.lines
    .map((l) => l.text)
    .join('|')}`;
  const rng = createSeededRng(hashString(pageSeedStr));
  const pageVariantMemory = new Map<string, number>();

  const firstRuleY = geometry.marginTopPx + geometry.headerPx;
  const leftMarginRuleX = isExactClonedPage
    ? Math.max(36, geometry.marginLeftPx - 10)
    : getLeftMarginRuleX(geometry, paper);
  const minLeftMarginEdge =
    paper.hasBinderHoles || paper.hasSpiralWire ? 44 : 14;

  renderAssignmentHeaderZone(
    ctx,
    page,
    geometry,
    isExactClonedPage ? { ...template, fontSize: Math.min(18, template.fontSize) } : template,
    isExactClonedPage
      ? { ...paper, hasTopicDateBox: false, hasTopRightPageBox: false }
      : paper,
    settings,
    fontFamily,
    penColor,
    naturalMarginDrift,
    inkVariation,
    rng
  );

  const approxCharW = Math.max(5.5, template.fontSize * 0.39 + template.characterSpacing);
  let prevMarginOffsetPx = 0;
  let correctionsOnPage = 0;

  for (let idx = 0; idx < page.lines.length; idx++) {
    const line: RenderedLine = page.lines[idx];
    const baselineY = getLineBaselineY(geometry, idx, isExactClonedPage);

    if (!line.text && !line.tableRow) continue;

    // Optional left-margin label ("Q1.", "1)", "Ans.") placed cleanly left of the margin rule
    if (line.marginMarker) {
      const markerText = line.marginMarker;
      let mw = 0;
      if (strokeEngine === 'neural-iam') {
        mw = measureNeuralTextWidth(markerText, {
          ...template,
          fontSize: Math.round(template.fontSize * 0.94),
        });
      } else {
        ctx.save();
        ctx.font = `${Math.min(700, template.fontWeight + 150)} ${Math.round(
          template.fontSize * 0.94
        )}px ${fontFamily}`;
        mw = ctx.measureText(markerText).width;
        ctx.restore();
      }
      const markerX = Math.max(
        minLeftMarginEdge,
        leftMarginRuleX - Math.max(24, mw + 10)
      );
      drawHandwrittenTextLine(
        ctx,
        markerText,
        markerX,
        baselineY,
        template,
        fontFamily,
        penColor,
        rng,
        {
          fontSizeScale: 0.94,
          bold: true,
          underline:
            markerText === 'Ans.' ||
            (markerText.startsWith('Q') && formatting.highlightHeadings === 'cyan'),
          lineWidthPx: 50,
          inkVariation,
          foldY: getActiveFoldYForBaseline(foldProfile, baselineY),
          strokeEngine,
          neuralBias,
          lastVariantByChar: pageVariantMemory,
        }
      );
    }

    const foldY = getActiveFoldYForBaseline(foldProfile, baselineY);
    const prevLine = idx > 0 ? page.lines[idx - 1] : null;
    const isFirstLineOfParagraph =
      line.blockType === 'paragraph' &&
      (!prevLine ||
        prevLine.text.trim() === '' ||
        prevLine.blockType !== 'paragraph');

    const layoutJitter = computeLineLayoutJitter({
      lineIndex: idx,
      prevMarginOffsetPx,
      blockType: line.blockType,
      isFirstLineOfParagraph,
      paperPattern: paper.pattern,
      enabled: naturalMarginDrift,
      rng,
    });
    prevMarginOffsetPx = layoutJitter.startOffsetPx;

    const baseX = geometry.marginLeftPx + line.indentPx;
    const x =
      line.isCode || line.tableRow || line.isDiagram
        ? baseX
        : Math.max(geometry.marginLeftPx - 5, baseX + layoutJitter.startOffsetPx);

    let rawMeasuredW = 0;
    if (strokeEngine === 'neural-iam' && !line.isCode) {
      rawMeasuredW = measureNeuralTextWidth(line.text, template);
    } else {
      ctx.save();
      ctx.font = `${template.fontWeight} ${template.fontSize}px ${fontFamily}`;
      rawMeasuredW = ctx.measureText(line.text).width;
      ctx.restore();
    }
    const availableRightPx = Math.max(
      0,
      geometry.marginLeftPx + geometry.printableWidthPx - (x + rawMeasuredW)
    );

    const lineSegments = planLineCorrections({
      lineText: line.text,
      blockType: line.blockType,
      availableExtraWidthPx: availableRightPx,
      avgCharWidthPx: approxCharW,
      mode: mistakesMode,
      correctionsOnPageSoFar: correctionsOnPage,
      rng,
    });
    if (
      lineSegments.some(
        (s) => s.kind === 'strike' || s.kind === 'caret-insert'
      )
    ) {
      correctionsOnPage++;
    }

    if (line.blockType === 'question-header') {
      drawHandwrittenTextLine(
        ctx,
        line.text,
        x,
        baselineY,
        template,
        fontFamily,
        penColor,
        rng,
        {
          fontSizeScale: 1.0,
          bold: true,
          lineWidthPx: geometry.printableWidthPx,
          lineSlopePx: layoutJitter.lineSlopePx,
          waveAmpPx: layoutJitter.waveAmpPx,
          inkVariation,
          foldY,
          strokeEngine,
          neuralBias,
          lastVariantByChar: pageVariantMemory,
        }
      );
    } else if (line.blockType === 'heading' || line.blockType === 'subheading') {
      const headingScale = line.blockType === 'heading' ? 1.03 : 0.98;
      const headingWeight = Math.min(700, template.fontWeight + 150);
      if (line.highlightColor === 'cyan') {
        let measuredHiW = 0;
        if (strokeEngine === 'neural-iam') {
          measuredHiW =
            measureNeuralTextWidth(line.text, {
              ...template,
              fontSize: Math.round(template.fontSize * headingScale),
            }) * 0.94;
        } else {
          ctx.save();
          ctx.font = `${headingWeight} ${Math.round(
            template.fontSize * headingScale
          )}px ${fontFamily}`;
          measuredHiW =
            ctx.measureText(line.text).width +
            Math.max(0, line.text.replace(/\s/g, '').length * template.characterSpacing);
          ctx.restore();
        }
        drawCyanHighlighterBand(
          ctx,
          x,
          measuredHiW,
          baselineY,
          Math.round(template.fontSize * headingScale),
          rng
        );
      }
      drawHandwrittenTextLine(
        ctx,
        line.text,
        x,
        baselineY,
        template,
        fontFamily,
        penColor,
        rng,
        {
          fontSizeScale: headingScale,
          bold: true,
          underline: true,
          lineWidthPx: geometry.printableWidthPx,
          lineSlopePx: layoutJitter.lineSlopePx,
          waveAmpPx: layoutJitter.waveAmpPx,
          inkVariation,
          foldY,
          strokeEngine,
          neuralBias,
          lastVariantByChar: pageVariantMemory,
        }
      );
    } else if (line.marker) {
      if (line.isCircledNumber) {
        drawCircledNumberMarker(
          ctx,
          line.marker,
          geometry.marginLeftPx + 11 + layoutJitter.startOffsetPx * 0.35,
          baselineY,
          template,
          fontFamily,
          penColor,
          rng,
          strokeEngine,
          neuralBias
        );
      } else {
        drawHandwrittenTextLine(
          ctx,
          line.marker,
          geometry.marginLeftPx + 4 + layoutJitter.startOffsetPx * 0.45,
          baselineY,
          template,
          fontFamily,
          penColor,
          rng,
        { bold: true, lineWidthPx: 40, inkVariation, foldY, strokeEngine, neuralBias, lastVariantByChar: pageVariantMemory }
        );
      }

      drawHandwrittenTextLine(
        ctx,
        line.text,
        x,
        baselineY,
        template,
        fontFamily,
        penColor,
        rng,
        {
          lineWidthPx: geometry.printableWidthPx - line.indentPx,
          lineSlopePx: layoutJitter.lineSlopePx,
          waveAmpPx: layoutJitter.waveAmpPx,
          inkVariation,
          foldY,
          segments: lineSegments,
          lineHeightPx: geometry.lineHeightPx,
          strokeEngine,
          neuralBias,
          lastVariantByChar: pageVariantMemory,
        }
      );

      // Underline concise lead-in title before ':' or ' - ' if unedited line matches
      if (
        line.underlinePrefix &&
        lineSegments.length === 1 &&
        lineSegments[0].kind === 'text' &&
        line.text.startsWith(line.underlinePrefix)
      ) {
        ctx.save();
        let prefixW = 0;
        if (strokeEngine === 'neural-iam') {
          prefixW = measureNeuralTextWidth(line.underlinePrefix, template);
        } else {
          ctx.font = `${template.fontWeight} ${template.fontSize}px ${fontFamily}`;
          prefixW =
            ctx.measureText(line.underlinePrefix).width +
            line.underlinePrefix.replace(/\s/g, '').length * template.characterSpacing;
        }
        ctx.strokeStyle = penColor;
        ctx.globalAlpha = 0.56;
        ctx.lineWidth = 0.95 * template.penThickness;
        ctx.beginPath();
        ctx.moveTo(x, baselineY + 3.5);
        ctx.quadraticCurveTo(
          x + prefixW * 0.5,
          baselineY + 4.1,
          x + prefixW,
          baselineY + 3.4
        );
        ctx.stroke();
        ctx.restore();
      }
    } else if (line.isCode) {
      if (useHandwrittenCode) {
        // Render code cleanly in the selected handwriting style preserving indentation
        const leadCount = line.text.match(/^( +)/)?.[1].length ?? 0;
        const codeText = line.text.trimStart();
        const codeX = baseX + leadCount * 6.5 + (naturalMarginDrift ? (rng() - 0.5) * 2.5 : 0);
        if (codeText) {
          drawHandwrittenTextLine(
            ctx,
            codeText,
            codeX,
            baselineY,
            template,
            fontFamily,
            penColor,
            rng,
            {
              fontSizeScale: 0.93,
              lineWidthPx: geometry.printableWidthPx - line.indentPx,
              lineSlopePx: layoutJitter.lineSlopePx * 0.55,
              waveAmpPx: layoutJitter.waveAmpPx * 0.65,
              inkVariation,
              foldY,
              strokeEngine,
              neuralBias,
              lastVariantByChar: pageVariantMemory,
            }
          );
        }
      } else {
        ctx.save();
        ctx.fillStyle = 'rgba(241, 245, 249, 0.42)';
        ctx.fillRect(
          geometry.marginLeftPx + 6,
          baselineY - geometry.lineHeightPx + 7,
          geometry.printableWidthPx - 12,
          geometry.lineHeightPx
        );
        ctx.strokeStyle = penColor;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 1.0;
        strokeOrganicPenLine(
          ctx,
          geometry.marginLeftPx + 6,
          baselineY - geometry.lineHeightPx + 7,
          geometry.marginLeftPx + 6,
          baselineY + 7,
          rng
        );
        ctx.restore();

        drawHandwrittenTextLine(
          ctx,
          line.text,
          x,
          baselineY,
          template,
          fontFamily,
          penColor,
          rng,
          {
            fontSizeScale: 0.78,
            mono: true,
            lineWidthPx: geometry.printableWidthPx,
            inkVariation: false,
          }
        );
      }
    } else if (line.isEquation) {
      drawHandwrittenTextLine(
        ctx,
        line.text,
        x + 12,
        baselineY,
        template,
        fontFamily,
        penColor,
        rng,
        {
          fontSizeScale: 0.96,
          bold: true,
          lineWidthPx: geometry.printableWidthPx,
          lineSlopePx: layoutJitter.lineSlopePx * 0.5,
          waveAmpPx: layoutJitter.waveAmpPx,
          inkVariation,
          foldY,
          strokeEngine,
          neuralBias,
          lastVariantByChar: pageVariantMemory,
        }
      );
    } else if (line.isDiagram) {
      const boxX = baseX - 4;
      const boxY = baselineY - geometry.lineHeightPx + 7;
      const boxW = geometry.printableWidthPx - 20;
      const boxH = geometry.lineHeightPx;
      ctx.save();
      ctx.strokeStyle = penColor;
      ctx.globalAlpha = 0.46;
      ctx.lineWidth = 1.05;
      ctx.setLineDash([4, 3]);
      strokeOrganicPenLine(ctx, boxX, boxY, boxX + boxW, boxY, rng);
      strokeOrganicPenLine(ctx, boxX + boxW, boxY, boxX + boxW, boxY + boxH, rng);
      strokeOrganicPenLine(ctx, boxX + boxW, boxY + boxH, boxX, boxY + boxH, rng);
      strokeOrganicPenLine(ctx, boxX, boxY + boxH, boxX, boxY, rng);
      ctx.restore();

      drawHandwrittenTextLine(
        ctx,
        line.text,
        baseX + 4,
        baselineY,
        template,
        fontFamily,
        penColor,
        rng,
        { fontSizeScale: 0.9, lineWidthPx: geometry.printableWidthPx, inkVariation, strokeEngine, neuralBias, lastVariantByChar: pageVariantMemory }
      );
    } else if (line.tableRow) {
      const cols = line.tableRow.length || 1;
      const boxX = geometry.marginLeftPx + 4;
      const boxY = baselineY - geometry.lineHeightPx + 7;
      const boxW = geometry.printableWidthPx - 12;
      const boxH = geometry.lineHeightPx;
      const colW = boxW / cols;
      ctx.save();
      ctx.strokeStyle = penColor;
      ctx.globalAlpha = 0.36;
      ctx.lineWidth = 0.9;
      strokeOrganicPenLine(ctx, boxX, boxY, boxX + boxW, boxY, rng);
      strokeOrganicPenLine(ctx, boxX + boxW, boxY, boxX + boxW, boxY + boxH, rng);
      strokeOrganicPenLine(ctx, boxX + boxW, boxY + boxH, boxX, boxY + boxH, rng);
      strokeOrganicPenLine(ctx, boxX, boxY + boxH, boxX, boxY, rng);
      for (let c = 1; c < cols; c++) {
        const cx = boxX + c * colW;
        strokeOrganicPenLine(ctx, cx, boxY, cx, boxY + boxH, rng);
      }
      ctx.restore();

      line.tableRow.forEach((cell, cIdx) => {
        const cellX = geometry.marginLeftPx + 10 + cIdx * colW;
        drawHandwrittenTextLine(
          ctx,
          cell,
          cellX,
          baselineY,
          template,
          fontFamily,
          penColor,
          rng,
          {
            fontSizeScale: 0.85,
            bold: line.isTableHeader,
            lineWidthPx: colW,
            inkVariation,
            strokeEngine,
            neuralBias,
            lastVariantByChar: pageVariantMemory,
          }
        );
      });
    } else {
      drawHandwrittenTextLine(
        ctx,
        line.text,
        x,
        baselineY,
        template,
        fontFamily,
        penColor,
        rng,
        {
          lineWidthPx: geometry.printableWidthPx - line.indentPx,
          lineSlopePx: layoutJitter.lineSlopePx,
          waveAmpPx: layoutJitter.waveAmpPx,
          inkVariation,
          foldY,
          segments: lineSegments,
          lineHeightPx: geometry.lineHeightPx,
          strokeEngine,
          neuralBias,
          lastVariantByChar: pageVariantMemory,
        }
      );
    }
  }

  // Page numbering (avoid colliding with top-right Page No. box if present)
  const pageInfo = getDisplayPageNumberInfo(
    page.pageNumber,
    totalPages,
    settings
  );
  if (
    pageInfo.visible &&
    !(paper.hasTopRightPageBox && settings.pageNumberPosition === 'top-right')
  ) {
    const label = pageInfo.footerLabel;
    const footerY =
      geometry.heightPx - Math.max(14, Math.min(26, geometry.marginBottomPx * 0.68));
    let px = geometry.widthPx - geometry.marginRightPx - 95;
    if (settings.pageNumberPosition === 'top-right') {
      const topY = Math.max(20, firstRuleY - 9);
      drawHandwrittenTextLine(
        ctx,
        label,
        geometry.widthPx - geometry.marginRightPx - 90,
        topY,
        template,
        fontFamily,
        penColor,
        rng,
        { fontSizeScale: 0.78, lineWidthPx: 120, inkVariation, strokeEngine, neuralBias, lastVariantByChar: pageVariantMemory }
      );
    } else {
      if (settings.pageNumberPosition === 'bottom-center') {
        px = geometry.widthPx / 2 - 42;
      }
      drawHandwrittenTextLine(
        ctx,
        label,
        px,
        footerY,
        template,
        fontFamily,
        penColor,
        rng,
        { fontSizeScale: 0.78, lineWidthPx: 120, inkVariation, strokeEngine, neuralBias, lastVariantByChar: pageVariantMemory }
      );
    }
  }
}

export async function renderPageToCanvas(
  canvas: HTMLCanvasElement,
  page: PagePlan,
  totalPages: number,
  geometry: PageGeometry,
  template: HandwritingTemplate,
  paper: PaperTemplate,
  settings: AssignmentSettings,
  scale = 1.0
): Promise<void> {
  const resolvedClone = resolveClonedTemplates(template, paper, settings);
  const effTemplate = resolvedClone.template;
  const effPaper = resolvedClone.paper;
  const penColor = resolvedClone.penColor;

  const fontFamily = await ensureTemplateFontLoaded(effTemplate);
  const clonedBgImage =
    settings.clonedHandwriting?.enabled &&
    settings.clonedHandwriting.renderMode === 'exact-page'
      ? await loadCloneBackgroundImage(settings.clonedHandwriting.cleanedPageDataUrl)
      : null;

  const filterSettings = resolvePageFilterSettings(settings);
  const realismSeed = settings.realismSeed ?? 1;

  const targetW = Math.round(geometry.widthPx * scale);
  const targetH = Math.round(geometry.heightPx * scale);
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (!filterSettings.hasVisualFilter || typeof document === 'undefined') {
    ctx.save();
    ctx.scale(scale, scale);
    renderRawPageToContext(
      ctx,
      page,
      totalPages,
      geometry,
      effTemplate,
      effPaper,
      settings,
      fontFamily,
      penColor,
      clonedBgImage
    );
    ctx.restore();
    return;
  }

  // Render onto an offscreen working canvas first, then apply optical blur, lighting shadow, tilt & grain
  const workCanvas = document.createElement('canvas');
  workCanvas.width = targetW;
  workCanvas.height = targetH;
  const workCtx = workCanvas.getContext('2d');
  if (!workCtx) return;

  workCtx.save();
  workCtx.scale(scale, scale);
  renderRawPageToContext(
    workCtx,
    page,
    totalPages,
    geometry,
    effTemplate,
    effPaper,
    settings,
    fontFamily,
    penColor,
    clonedBgImage
  );
  workCtx.restore();

  applyPagePostFilter(
    ctx,
    workCanvas,
    geometry,
    effPaper,
    page.pageNumber,
    realismSeed,
    filterSettings,
    scale
  );
}

export class PageRenderCache {
  private cache = new Map<string, string>();

  getKey(
    page: PagePlan,
    totalPages: number,
    templateId: string,
    paperId: string,
    settings: AssignmentSettings
  ): string {
    const lineSig = page.lines.map((l) => `${l.blockType}:${l.text}`).join('\n');
    const f = resolvePageFilterSettings(settings);
    const cloneSig = settings.clonedHandwriting?.enabled
      ? `${settings.clonedHandwriting.renderMode}:${settings.clonedHandwriting.extractedInkHex}:${settings.clonedHandwriting.fontSizePx}:${settings.clonedHandwriting.slantDegrees}:${hashString(
          settings.clonedHandwriting.cleanedPageDataUrl.slice(0, 200)
        )}`
      : 'no-clone';
    return `${page.pageNumber}/${totalPages}|${templateId}|${paperId}|${cloneSig}|${
      settings.penColorOverride || ''
    }|${settings.pageSize}|${settings.margins.top},${settings.margins.right},${
      settings.margins.bottom
    },${settings.margins.left}|${settings.lineSpacingMultiplier}|${
      settings.showLeftMarginLine
    }|${settings.pageNumberPosition}:${settings.startPageNumber ?? 1}|${settings.showHeader}:${
      settings.headerTitle
    }|${settings.studentName || ''}:${settings.rollNumber || ''}:${
      settings.classSection || ''
    }:${settings.headerDate || ''}|${settings.questionNumberPlacement || ''}:${
      settings.questionNumberStyle || ''
    }:${settings.includeAnswerLabel ?? ''}:${settings.highlightHeadings || ''}:${
      settings.handwrittenCode ?? ''
    }:${settings.circledNumbers ?? ''}|${settings.naturalMarginDrift ?? true}|${
      settings.humanMistakes ?? 'subtle'
    }|${settings.paperWear ?? 'clean'}|${settings.inkVariation ?? true}|${
      settings.realismSeed ?? 1
    }|${settings.strokeEngineMode ?? 'auto'}:${settings.neuralBias ?? ''}|${
      f.preset
    }:${f.blurPx}:${f.contrast}:${f.brightness}:${f.warmth}:${
      f.lightingShadow
    }:${f.noise}:${f.pageTilt}:${f.pdfFormationMode}|${hashString(lineSig)}`;
  }

  get(key: string): string | undefined {
    return this.cache.get(key);
  }

  set(key: string, dataUrl: string): void {
    if (this.cache.size > 80) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) this.cache.delete(firstKey);
    }
    this.cache.set(key, dataUrl);
  }

  clear(): void {
    this.cache.clear();
  }
}
