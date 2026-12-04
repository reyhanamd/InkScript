import { PaperPattern, PaperTemplate, PaperWearMode } from './types';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface SheetLightingProfile {
  lampSpotX: number;
  lampSpotY: number;
  lampInnerRadius: number;
  lampOuterRadius: number;
  cornerShadeAlpha: [number, number, number, number]; // TL, TR, BR, BL
  diagonalTiltX: number; // -1..1 ambient light vector
  diagonalTiltY: number;
  edgeShadowPx: number;
  edgeShadowAlpha: number;
  underlyingStackSide: 'right' | 'left' | 'none';
  underlyingStackWidthPx: number;
  ruleWaveAmpPx: number;
  ruleWavePhase: number;
  subtleWarmShift: number; // -1..1
}

export interface BinderHoleSpec {
  x: number;
  y: number;
  radiusPx: number;
  burrAngleRad: number;
  highlightAngleRad: number;
}

export interface PadEdgeProfile {
  hasPadStackSliver: boolean;
  sliverSide: 'right' | 'left';
  sliverWidthPx: number;
  hasSpiralTearTeeth: boolean;
  hasTopEdgePerforation: boolean;
  binderHoleCount: 0 | 2 | 3;
}

export function parseHexRgb(hex: string): RgbColor {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 248,
      g: parseInt(clean[1] + clean[1], 16) || 247,
      b: parseInt(clean[2] + clean[2], 16) || 243,
    };
  }
  if (clean.length >= 6) {
    return {
      r: parseInt(clean.slice(0, 2), 16) || 248,
      g: parseInt(clean.slice(2, 4), 16) || 247,
      b: parseInt(clean.slice(4, 6), 16) || 243,
    };
  }
  return { r: 248, g: 247, b: 243 };
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = parseHexRgb(hex);
  const srgb = [r / 255, g / 255, b / 255].map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

function deterministicUnit(seed: number, step: number): number {
  const x =
    Math.sin(seed * 0.0019 + step * 17.3137 + 3.14159) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Computes natural asymmetric desk/camera lighting, paper bow wave, and pad stack edge
 * cues so every rendered sheet feels like an authentic photographed assignment sheet
 * without ever degrading ink contrast or introducing muddy center stripes.
 */
export function computeSheetLightingProfile(params: {
  widthPx: number;
  heightPx: number;
  pageNumber: number;
  realismSeed: number;
  paperPattern: PaperPattern;
  wearMode: PaperWearMode;
}): SheetLightingProfile {
  const {
    widthPx,
    heightPx,
    pageNumber,
    realismSeed,
    paperPattern,
    wearMode,
  } = params;

  const mix =
    ((pageNumber * 9187231) ^ ((realismSeed + 3) * 2654435761)) >>> 0;
  const u = (step: number) => deterministicUnit(mix, step);

  const wearScale =
    wearMode === 'creased' ? 1.35 : wearMode === 'subtle' ? 1.12 : 0.85;

  // Off-center natural ambient window/lamp hotspot
  const lampSpotX = widthPx * (0.34 + u(1) * 0.34);
  const lampSpotY = heightPx * (0.24 + u(2) * 0.34);
  const minDim = Math.min(widthPx, heightPx);
  const maxDim = Math.max(widthPx, heightPx);

  // Subtle natural corner light falloff ("bit odd like real pic")
  const baseCorner = 0.024 * wearScale;
  const cornerShadeAlpha: [number, number, number, number] = [
    Number((baseCorner + u(3) * 0.025 * wearScale).toFixed(4)),
    Number((baseCorner + u(4) * 0.028 * wearScale).toFixed(4)),
    Number((baseCorner + 0.012 + u(5) * 0.032 * wearScale).toFixed(4)),
    Number((baseCorner + 0.008 + u(6) * 0.028 * wearScale).toFixed(4)),
  ];

  // Pad/notebook stack sliver on one outer edge for physical notebook/assignment sheets
  const padPatterns = new Set<PaperPattern>([
    'ruled',
    'wide-ruled',
    'college-ruled',
    'narrow-ruled',
    'slightly-gray',
    'assignment-sheet',
    'practical',
    'exam-sheet',
    'bluebook',
    'loose-leaf',
    'spiral',
    'cream',
    'light-blue',
    'legal-pad',
    'composition',
    'iam-script',
  ]);

  const hasStack = padPatterns.has(paperPattern);
  const underlyingStackSide: SheetLightingProfile['underlyingStackSide'] =
    !hasStack
      ? 'none'
      : paperPattern === 'spiral' || paperPattern === 'composition'
      ? 'right'
      : pageNumber % 2 === 1
      ? 'right'
      : 'right';

  const underlyingStackWidthPx =
    underlyingStackSide === 'none'
      ? 0
      : Number((3.2 + u(7) * 2.2).toFixed(2));

  // Micro paper bow along horizontal ruling lines (0.25-0.65px in clean, 0.5-1.0px in subtle)
  const isGridOrPlain =
    paperPattern === 'plain' ||
    paperPattern === 'linen' ||
    paperPattern === 'graph' ||
    paperPattern === 'engineering' ||
    paperPattern === 'millimeter' ||
    paperPattern === 'iam-grid';

  const ruleWaveAmpPx = isGridOrPlain
    ? 0
    : Number(((wearMode === 'clean' ? 0.34 : 0.62) + u(8) * 0.28).toFixed(3));
  const ruleWavePhase = Number((u(9) * Math.PI * 2).toFixed(3));

  return {
    lampSpotX: Number(lampSpotX.toFixed(1)),
    lampSpotY: Number(lampSpotY.toFixed(1)),
    lampInnerRadius: Number((minDim * 0.14).toFixed(1)),
    lampOuterRadius: Number((maxDim * 0.86).toFixed(1)),
    cornerShadeAlpha,
    diagonalTiltX: Number(((u(10) - 0.5) * 2).toFixed(3)),
    diagonalTiltY: Number(((u(11) - 0.5) * 2).toFixed(3)),
    edgeShadowPx: Number((3.0 + wearScale * 1.4).toFixed(2)),
    edgeShadowAlpha: Number((0.055 * wearScale).toFixed(4)),
    underlyingStackSide,
    underlyingStackWidthPx,
    ruleWaveAmpPx,
    ruleWavePhase,
    subtleWarmShift: Number(((u(12) - 0.42) * 0.9).toFixed(3)),
  };
}

/**
 * Determines realistic edge hardware & pad characteristics for each paper template.
 */
export function computePadEdgeCharacteristics(
  paper: PaperTemplate
): PadEdgeProfile {
  const isTwoHole =
    paper.id === 'punched-assignment-pad' || paper.pattern === 'practical';
  const binderHoleCount: 0 | 2 | 3 = paper.hasBinderHoles
    ? isTwoHole
      ? 2
      : 3
    : 0;

  const hasSpiralTearTeeth =
    paper.hasSpiralWire === true || paper.id === 'spiral-assignment-pad';

  const hasTopEdgePerforation =
    paper.pattern === 'legal-pad' ||
    paper.pattern === 'engineering' ||
    paper.id === 'assignment-sheet';

  const hasPadStackSliver =
    paper.pattern !== 'plain' &&
    paper.pattern !== 'linen' &&
    paper.pattern !== 'iam-grid';

  return {
    hasPadStackSliver,
    sliverSide: 'right',
    sliverWidthPx:
      paper.pattern === 'slightly-gray' ||
      paper.pattern === 'assignment-sheet' ||
      paper.pattern === 'exam-sheet' ||
      paper.pattern === 'bluebook'
        ? 4.6
        : 3.4,
    hasSpiralTearTeeth,
    hasTopEdgePerforation,
    binderHoleCount,
  };
}

/**
 * Computes physical binder-hole coordinates with natural slight punch variance.
 */
export function computeBinderHoleSpecs(params: {
  paper: PaperTemplate;
  heightPx: number;
  pageNumber: number;
  realismSeed: number;
}): BinderHoleSpec[] {
  const { paper, heightPx, pageNumber, realismSeed } = params;
  const edge = computePadEdgeCharacteristics(paper);
  if (edge.binderHoleCount === 0) return [];

  const mix = ((pageNumber * 49157) ^ ((realismSeed + 5) * 196613)) >>> 0;
  const u = (s: number) => deterministicUnit(mix, s);

  const holeX = 27 + (u(1) - 0.5) * 1.6;
  const ratios =
    edge.binderHoleCount === 2 ? [0.32, 0.62] : [0.16, 0.5, 0.84];

  return ratios.map((ratio, idx) => ({
    x: Number((holeX + (u(idx * 3 + 2) - 0.5) * 0.9).toFixed(2)),
    y: Number((heightPx * ratio + (u(idx * 3 + 3) - 0.5) * 2.4).toFixed(2)),
    radiusPx: edge.binderHoleCount === 2 ? 9.5 : 10.2,
    burrAngleRad: Number((u(idx * 3 + 4) * Math.PI * 2).toFixed(3)),
    highlightAngleRad: Number((Math.PI * (0.78 + u(idx + 20) * 0.18)).toFixed(3)),
  }));
}
