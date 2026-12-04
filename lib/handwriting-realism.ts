import { ContentBlockType } from './page-fitting';
import {
  AssignmentSettings,
  HumanMistakesMode,
  PageFilterPreset,
  PaperPattern,
  PaperWearMode,
  PdfFormationMode,
} from './types';

export type StrikeStyle = 'single-cut' | 'double-slash' | 'scribble';

export type LineSegment =
  | { kind: 'text'; text: string }
  | { kind: 'strike'; text: string; style: StrikeStyle }
  | { kind: 'caret-insert'; text: string }
  | { kind: 'pause-gap'; widthPx: number };

export interface LineLayoutJitter {
  startOffsetPx: number;
  lineSlopePx: number;
  waveAmpPx: number;
}

export interface FoldLineSpec {
  orientation: 'horizontal' | 'vertical' | 'diagonal';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  strength: number;
}

export interface CornerFoldSpec {
  corner: 'top-right' | 'bottom-right' | 'bottom-left';
  sizePx: number;
  strength: number;
}

export interface PageFoldProfile {
  lines: FoldLineSpec[];
  cornerFolds: CornerFoldSpec[];
  curlCorner: 'bottom-right' | 'bottom-left' | 'top-right';
  curlStrength: number;
}

export interface ResolvedPageFilterSettings {
  preset: PageFilterPreset;
  blurPx: number;
  contrast: number;
  brightness: number;
  warmth: number;
  lightingShadow: number;
  noise: number;
  pageTilt: boolean;
  grayscale: boolean;
  sepia: number;
  saturate: number;
  pdfFormationMode: PdfFormationMode;
  hasVisualFilter: boolean;
}

export interface PageFilterPresetDefinition {
  id: Exclude<PageFilterPreset, 'custom'>;
  label: string;
  description: string;
  blurPx: number;
  contrast: number;
  brightness: number;
  warmth: number;
  lightingShadow: number;
  noise: number;
  pageTilt: boolean;
  grayscale: boolean;
  sepia: number;
  saturate: number;
}

export const PAGE_FILTER_PRESETS: PageFilterPresetDefinition[] = [
  {
    id: 'none',
    label: 'Original Clean',
    description: 'Pure paper sheet with crisp ink and no camera or scan filter.',
    blurPx: 0,
    contrast: 1,
    brightness: 1,
    warmth: 0,
    lightingShadow: 0,
    noise: 0,
    pageTilt: false,
    grayscale: false,
    sepia: 0,
    saturate: 1,
  },
  {
    id: 'camscanner',
    label: 'CamScanner Clean',
    description: 'High-clarity phone scan look with boosted contrast, subtle edge shade, and light lens soften.',
    blurPx: 0.25,
    contrast: 1.18,
    brightness: 1.03,
    warmth: -4,
    lightingShadow: 0.22,
    noise: 0.18,
    pageTilt: true,
    grayscale: false,
    sepia: 0,
    saturate: 1.06,
  },
  {
    id: 'phone-photo',
    label: 'Natural Phone Photo',
    description: 'Authentic handheld desk photo with soft focus, uneven ambient light shadow, grain, and slight tilt.',
    blurPx: 0.4,
    contrast: 1.04,
    brightness: 0.98,
    warmth: 8,
    lightingShadow: 0.55,
    noise: 0.36,
    pageTilt: true,
    grayscale: false,
    sepia: 0.04,
    saturate: 0.96,
  },
  {
    id: 'flatbed-scan',
    label: 'Flatbed Scanner PDF',
    description: 'Crisp office scanner glass look with mild optical blur, neutral cool balance, and subtle scan noise.',
    blurPx: 0.3,
    contrast: 1.1,
    brightness: 1.01,
    warmth: -7,
    lightingShadow: 0.18,
    noise: 0.2,
    pageTilt: true,
    grayscale: false,
    sepia: 0,
    saturate: 0.95,
  },
  {
    id: 'xerox-bw',
    label: 'B&W Photocopy (Xerox)',
    description: 'Classic monochrome photocopy look converting ink & rulings to realistic grayscale toner.',
    blurPx: 0.35,
    contrast: 1.24,
    brightness: 1.02,
    warmth: 0,
    lightingShadow: 0.28,
    noise: 0.38,
    pageTilt: true,
    grayscale: true,
    sepia: 0,
    saturate: 0,
  },
  {
    id: 'warm-desk',
    label: 'Warm Desk Lamp',
    description: 'Cozy evening study lighting with warm tungsten cast, corner falloff shadow, and gentle lens blur.',
    blurPx: 0.45,
    contrast: 1.02,
    brightness: 0.96,
    warmth: 16,
    lightingShadow: 0.62,
    noise: 0.32,
    pageTilt: true,
    grayscale: false,
    sepia: 0.1,
    saturate: 0.95,
  },
  {
    id: 'vintage-print',
    label: 'Soft Aged Print',
    description: 'Softened low-contrast archival sheet with mild optical blur, warm tint, and organic film grain.',
    blurPx: 0.5,
    contrast: 0.95,
    brightness: 0.99,
    warmth: 14,
    lightingShadow: 0.35,
    noise: 0.42,
    pageTilt: false,
    grayscale: false,
    sepia: 0.16,
    saturate: 0.88,
  },
];

export const PDF_FORMATION_OPTIONS: {
  id: PdfFormationMode;
  label: string;
  description: string;
  scale: number;
  jpegQuality: number;
  forceGrayscale: boolean;
}[] = [
  {
    id: 'standard',
    label: 'Clean Print PDF',
    description: 'High-DPI crisp PDF export with minimal compression.',
    scale: 2.75,
    jpegQuality: 0.95,
    forceGrayscale: false,
  },
  {
    id: 'scanned-pdf',
    label: 'Scanned PDF (App Scan)',
    description: 'Simulates mobile scan-to-PDF raster density and natural JPEG stroke artifacts.',
    scale: 1.95,
    jpegQuality: 0.8,
    forceGrayscale: false,
  },
  {
    id: 'compressed-pdf',
    label: 'Compact Portal PDF',
    description: 'Simulates portal-compressed upload PDFs with lighter resolution and soft scan quantization.',
    scale: 1.55,
    jpegQuality: 0.64,
    forceGrayscale: false,
  },
  {
    id: 'grayscale-pdf',
    label: 'Grayscale Scan PDF',
    description: 'Exports the entire assignment as a realistic black-and-white scanned PDF.',
    scale: 2.0,
    jpegQuality: 0.82,
    forceGrayscale: true,
  },
];

export function resolvePageFilterSettings(
  settings: AssignmentSettings
): ResolvedPageFilterSettings {
  const presetId = settings.pageFilterPreset ?? 'none';
  const preset =
    PAGE_FILTER_PRESETS.find((p) => p.id === presetId) || PAGE_FILTER_PRESETS[0];
  const pdfMode = settings.pdfFormationMode ?? 'standard';
  const pdfOption =
    PDF_FORMATION_OPTIONS.find((m) => m.id === pdfMode) || PDF_FORMATION_OPTIONS[0];

  const isCustom = presetId === 'custom';
  const blurPx =
    settings.filterBlurPx !== undefined
      ? Math.max(0, Math.min(1.5, settings.filterBlurPx))
      : preset.blurPx;
  const contrast =
    settings.filterContrast !== undefined
      ? Math.max(0.75, Math.min(1.45, settings.filterContrast))
      : preset.contrast;
  const brightness =
    settings.filterBrightness !== undefined
      ? Math.max(0.82, Math.min(1.18, settings.filterBrightness))
      : preset.brightness;
  const warmth =
    settings.filterWarmth !== undefined
      ? Math.max(-25, Math.min(30, settings.filterWarmth))
      : preset.warmth;
  const lightingShadow =
    settings.filterLightingShadow !== undefined
      ? Math.max(0, Math.min(1, settings.filterLightingShadow))
      : preset.lightingShadow;
  const noise =
    settings.filterNoise !== undefined
      ? Math.max(0, Math.min(1, settings.filterNoise))
      : preset.noise;
  const pageTilt =
    settings.filterPageTilt !== undefined
      ? settings.filterPageTilt
      : preset.pageTilt;

  const grayscale = preset.grayscale || pdfOption.forceGrayscale;
  const sepia = isCustom ? (warmth > 8 ? (warmth - 8) * 0.008 : 0) : preset.sepia;
  const saturate = grayscale ? 0 : preset.saturate;

  const hasVisualFilter =
    blurPx > 0.01 ||
    Math.abs(contrast - 1) > 0.01 ||
    Math.abs(brightness - 1) > 0.01 ||
    Math.abs(warmth) > 0.5 ||
    lightingShadow > 0.01 ||
    noise > 0.01 ||
    pageTilt ||
    grayscale ||
    sepia > 0.005;

  return {
    preset: presetId,
    blurPx,
    contrast,
    brightness,
    warmth,
    lightingShadow,
    noise,
    pageTilt,
    grayscale,
    sepia,
    saturate,
    pdfFormationMode: pdfMode,
    hasVisualFilter,
  };
}

export function getPdfExportProfile(settings: AssignmentSettings) {
  const mode = settings.pdfFormationMode ?? 'standard';
  return (
    PDF_FORMATION_OPTIONS.find((m) => m.id === mode) || PDF_FORMATION_OPTIONS[0]
  );
}

/**
 * Generates genuinely varied fold placements and wear patterns per page
 * so consecutive pages never all fold at the exact same spot.
 */
export function computePageFoldProfile(params: {
  widthPx: number;
  heightPx: number;
  pageNumber: number;
  wearMode: PaperWearMode;
  realismSeed: number;
}): PageFoldProfile {
  const { widthPx, heightPx, pageNumber, wearMode, realismSeed } = params;
  if (wearMode === 'clean') {
    return {
      lines: [],
      cornerFolds: [],
      curlCorner: 'bottom-right',
      curlStrength: 0,
    };
  }

  // Mix pageNumber & realismSeed with prime multipliers for deterministic variety
  const hashVal = Math.abs(
    ((pageNumber * 73856093) ^ ((realismSeed + 1) * 19349663)) >>> 0
  );
  const unit = (step: number) => {
    const x = Math.sin(hashVal * 0.0017 + step * 12.9898 + pageNumber * 7.23) * 43758.5453;
    return x - Math.floor(x);
  };

  const baseStrength = wearMode === 'creased' ? 1.4 : 1.0;
  const variant = (pageNumber + (realismSeed % 5) + Math.floor(unit(1) * 3)) % 6;
  const lines: FoldLineSpec[] = [];
  const cornerFolds: CornerFoldSpec[] = [];

  if (variant === 0) {
    // Upper-third tri-fold with slight natural tilt
    const y = heightPx * (0.28 + unit(2) * 0.09);
    const tilt = (unit(3) - 0.5) * 18;
    lines.push({
      orientation: 'horizontal',
      x1: 0,
      y1: y - tilt * 0.5,
      x2: widthPx,
      y2: y + tilt * 0.5,
      strength: baseStrength,
    });
  } else if (variant === 1) {
    // Lower-third letter fold
    const y = heightPx * (0.63 + unit(2) * 0.11);
    const tilt = (unit(3) - 0.5) * 20;
    lines.push({
      orientation: 'horizontal',
      x1: 0,
      y1: y - tilt * 0.5,
      x2: widthPx,
      y2: y + tilt * 0.5,
      strength: baseStrength,
    });
  } else if (variant === 2) {
    // Subtle outer-edge vertical bend (strictly away from center)
    const isLeftSide = unit(4) > 0.5;
    const x = widthPx * (isLeftSide ? 0.14 + unit(2) * 0.08 : 0.78 + unit(2) * 0.09);
    const tilt = (unit(3) - 0.5) * 14;
    lines.push({
      orientation: 'vertical',
      x1: x - tilt * 0.5,
      y1: 0,
      x2: x + tilt * 0.5,
      y2: heightPx,
      strength: baseStrength * 0.65,
    });
  } else if (variant === 3) {
    // Diagonal bag/corner bend across one quadrant
    const fromTop = unit(4) > 0.5;
    if (fromTop) {
      lines.push({
        orientation: 'diagonal',
        x1: widthPx * (0.58 + unit(2) * 0.18),
        y1: 0,
        x2: widthPx,
        y2: heightPx * (0.18 + unit(3) * 0.14),
        strength: baseStrength * 0.75,
      });
    } else {
      lines.push({
        orientation: 'diagonal',
        x1: 0,
        y1: heightPx * (0.72 + unit(2) * 0.12),
        x2: widthPx * (0.28 + unit(3) * 0.14),
        y2: heightPx,
        strength: baseStrength * 0.75,
      });
    }
  } else if (variant === 4) {
    // Gentle lower corner dog-ear + subtle outer corner diagonal crease (away from center)
    const isBottom = unit(4) > 0.35;
    cornerFolds.push({
      corner: isBottom ? 'bottom-right' : 'top-right',
      sizePx: 40 + unit(2) * 28,
      strength: baseStrength * 0.85,
    });
    lines.push({
      orientation: 'diagonal',
      x1: widthPx * (0.72 + unit(3) * 0.12),
      y1: isBottom ? heightPx : 0,
      x2: widthPx,
      y2: isBottom ? heightPx * (0.82 - unit(5) * 0.08) : heightPx * (0.16 + unit(5) * 0.08),
      strength: baseStrength * 0.6,
    });
  } else {
    // Corner dog-ear fold + gentle partial side bend
    const cornerPick = Math.floor(unit(5) * 3);
    const corner: CornerFoldSpec['corner'] =
      cornerPick === 0
        ? 'top-right'
        : cornerPick === 1
        ? 'bottom-right'
        : 'bottom-left';
    cornerFolds.push({
      corner,
      sizePx: 48 + unit(2) * 36,
      strength: baseStrength,
    });
    const y = heightPx * (0.34 + unit(3) * 0.34);
    lines.push({
      orientation: 'horizontal',
      x1: widthPx * (0.38 + unit(6) * 0.2),
      y1: y,
      x2: widthPx,
      y2: y + (unit(7) - 0.5) * 18,
      strength: baseStrength * 0.72,
    });
  }

  // When heavily creased, add secondary perpendicular/corner wear in a distinct spot
  if (wearMode === 'creased') {
    const secondaryCorner: CornerFoldSpec['corner'] =
      variant % 2 === 0 ? 'top-right' : 'bottom-left';
    if (!cornerFolds.some((c) => c.corner === secondaryCorner)) {
      cornerFolds.push({
        corner: secondaryCorner,
        sizePx: 42 + unit(8) * 30,
        strength: 1.1,
      });
    }
    const secY = heightPx * (variant === 0 ? 0.66 + unit(9) * 0.1 : 0.31 + unit(9) * 0.14);
    if (!lines.some((l) => l.orientation === 'horizontal')) {
      lines.push({
        orientation: 'horizontal',
        x1: 0,
        y1: secY - 4,
        x2: widthPx,
        y2: secY + 5,
        strength: 0.95,
      });
    } else {
      const secX = widthPx * (0.32 + unit(10) * 0.38);
      lines.push({
        orientation: 'vertical',
        x1: secX - 3,
        y1: 0,
        x2: secX + 4,
        y2: heightPx,
        strength: 0.85,
      });
    }
  }

  const curlOptions: PageFoldProfile['curlCorner'][] = [
    'bottom-right',
    'bottom-left',
    'top-right',
  ];
  const curlCorner = curlOptions[(pageNumber + Math.floor(unit(11) * 3)) % 3];

  return {
    lines,
    cornerFolds,
    curlCorner,
    curlStrength: baseStrength,
  };
}

const COMMON_HUMAN_TYPOS: Record<string, string> = {
  the: 'teh',
  because: 'becuase',
  receive: 'recieve',
  separate: 'seperate',
  algorithm: 'algoritm',
  process: 'proecss',
  between: 'betwen',
  through: 'thrugh',
  example: 'exmaple',
  function: 'fucntion',
  structure: 'structre',
  memory: 'memroy',
  different: 'diferent',
  important: 'importnt',
  solution: 'soluton',
  system: 'systm',
  variable: 'varible',
  element: 'elment',
  computer: 'compter',
  network: 'netowrk',
  energy: 'enrgy',
  voltage: 'volatge',
};

const CARET_INSERT_CANDIDATES = new Set([
  'the',
  'is',
  'are',
  'in',
  'to',
  'of',
  'for',
  'and',
  'a',
  'an',
  'by',
  'or',
  'as',
  'at',
]);

/**
 * Computes organic human margin wobble, subtle line tilt, and posture drift
 * so consecutive lines never start at the exact same corner pixel.
 */
export function computeLineLayoutJitter(params: {
  lineIndex: number;
  prevMarginOffsetPx: number;
  blockType: ContentBlockType;
  isFirstLineOfParagraph: boolean;
  paperPattern: PaperPattern;
  enabled: boolean;
  rng: () => number;
}): LineLayoutJitter {
  const {
    prevMarginOffsetPx,
    blockType,
    isFirstLineOfParagraph,
    paperPattern,
    enabled,
    rng,
  } = params;

  if (!enabled) {
    return {
      startOffsetPx: 0,
      lineSlopePx: 0,
      waveAmpPx: 0.35,
    };
  }

  // Smooth random walk around the left margin (-3.5px to +9.5px) so lines breathe organically
  const targetWander = (rng() - 0.38) * 11.5;
  let startOffsetPx = prevMarginOffsetPx * 0.45 + targetWander * 0.55;

  if (blockType === 'question-header') {
    startOffsetPx = -2.5 + (rng() - 0.5) * 4.5;
  } else if (blockType === 'heading' || blockType === 'subheading') {
    startOffsetPx = (rng() - 0.4) * 6.5;
  } else if (isFirstLineOfParagraph && blockType === 'paragraph') {
    startOffsetPx += 4 + rng() * 9;
  }

  startOffsetPx = Math.max(-5, Math.min(18, Number(startOffsetPx.toFixed(2))));

  const isUnruled =
    paperPattern === 'plain' ||
    paperPattern === 'linen' ||
    paperPattern === 'dotted';
  const maxSlope = isUnruled ? 4.2 : 2.1;
  const lineSlopePx = Number(((rng() - 0.47) * 2 * maxSlope).toFixed(2));
  const waveAmpPx = Number(((isUnruled ? 1.15 : 0.65) + rng() * 0.7).toFixed(2));

  return {
    startOffsetPx,
    lineSlopePx,
    waveAmpPx,
  };
}

export function createHumanSlip(word: string, rng: () => number): string {
  const lower = word.toLowerCase();
  const known = COMMON_HUMAN_TYPOS[lower];
  if (known) {
    return word[0] === word[0].toUpperCase()
      ? known[0].toUpperCase() + known.slice(1)
      : known;
  }

  if (word.length >= 5 && rng() < 0.55) {
    const swapIdx = 1 + Math.floor(rng() * (word.length - 3));
    const arr = word.split('');
    if (arr[swapIdx] !== arr[swapIdx + 1]) {
      const tmp = arr[swapIdx];
      arr[swapIdx] = arr[swapIdx + 1];
      arr[swapIdx + 1] = tmp;
      return arr.join('');
    }
  }

  const cutLen = Math.min(word.length - 1, word.length >= 7 ? 4 : 3);
  return word.slice(0, Math.max(2, cutLen));
}

/**
 * Plans realistic human imperfections (crossed-out false starts, missed-word carets,
 * and natural hesitation spacing) while strictly guaranteeing no right-margin overflow.
 */
export function planLineCorrections(params: {
  lineText: string;
  blockType: ContentBlockType;
  availableExtraWidthPx: number;
  avgCharWidthPx: number;
  mode: HumanMistakesMode;
  correctionsOnPageSoFar: number;
  rng: () => number;
}): LineSegment[] {
  const {
    lineText,
    blockType,
    availableExtraWidthPx,
    avgCharWidthPx,
    mode,
    correctionsOnPageSoFar,
    rng,
  } = params;

  const trimmed = lineText.trim();
  if (
    mode === 'none' ||
    (blockType !== 'paragraph' &&
      blockType !== 'bullet' &&
      blockType !== 'numbered') ||
    trimmed.length < 24
  ) {
    return [{ kind: 'text', text: lineText }];
  }

  const maxPerPage = mode === 'realistic' ? 5 : 2;
  const baseProb = mode === 'realistic' ? 0.18 : 0.09;

  if (correctionsOnPageSoFar >= maxPerPage) {
    return [{ kind: 'text', text: lineText }];
  }

  const roll = rng();
  if (roll > baseProb) {
    if (mode === 'realistic' && roll < baseProb + 0.1) {
      const commaIdx = lineText.indexOf(', ');
      if (commaIdx > 8 && commaIdx < lineText.length - 10 && availableExtraWidthPx >= 10) {
        return [
          { kind: 'text', text: lineText.slice(0, commaIdx + 2) },
          { kind: 'pause-gap', widthPx: 4 + rng() * 4 },
          { kind: 'text', text: lineText.slice(commaIdx + 2) },
        ];
      }
    }
    return [{ kind: 'text', text: lineText }];
  }

  const words = lineText.split(' ');
  if (words.length < 5) {
    return [{ kind: 'text', text: lineText }];
  }

  const preferCaret = rng() < 0.28;

  if (preferCaret) {
    const caretCandidates: number[] = [];
    for (let i = 1; i < words.length - 1; i++) {
      const clean = words[i].replace(/[^a-zA-Z]/g, '').toLowerCase();
      if (CARET_INSERT_CANDIDATES.has(clean) && words[i] === clean) {
        caretCandidates.push(i);
      }
    }
    if (caretCandidates.length > 0) {
      const idx = caretCandidates[Math.floor(rng() * caretCandidates.length)];
      const before = words.slice(0, idx).join(' ');
      const missed = words[idx];
      const after = words.slice(idx + 1).join(' ');
      return [
        { kind: 'text', text: before },
        { kind: 'caret-insert', text: missed },
        { kind: 'text', text: after },
      ];
    }
  }

  const strikeCandidates: number[] = [];
  for (let i = 1; i < words.length - 1; i++) {
    if (/^[A-Za-z]{4,11}$/.test(words[i])) {
      strikeCandidates.push(i);
    }
  }

  if (strikeCandidates.length > 0) {
    const pick = strikeCandidates[Math.floor(rng() * strikeCandidates.length)];
    const slip = createHumanSlip(words[pick], rng);
    const neededWidth = (slip.length + 1.5) * Math.max(5.5, avgCharWidthPx);

    if (availableExtraWidthPx >= neededWidth + 10) {
      const styleRoll = rng();
      const style: StrikeStyle =
        styleRoll < 0.34
          ? 'single-cut'
          : styleRoll < 0.68
          ? 'double-slash'
          : 'scribble';

      const before = words.slice(0, pick).join(' ') + ' ';
      const rest = ' ' + words.slice(pick).join(' ');
      return [
        { kind: 'text', text: before },
        { kind: 'strike', text: slip, style },
        { kind: 'text', text: rest },
      ];
    }
  }

  return [{ kind: 'text', text: lineText }];
}
