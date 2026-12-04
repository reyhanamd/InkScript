/**
 * Continuous Correlated Writing Rhythm Engine
 *
 * Replaces independent per-letter random jitter with a smooth damped motor state
 * across lines, phrases, words, and characters—producing authentic human pen
 * momentum, gradual drift in baseline/size/slant, and steady recovery toward
 * the notebook ruling line.
 */

export interface LineMotorState {
  /** Smooth baseline offset in px relative to nominal ruled baseline */
  baselineOffsetPx: number;
  /** Phrase-level size scale envelope around 1.0 */
  sizeScale: number;
  /** Phrase-level width expansion around 1.0 */
  widthScale: number;
  /** Continuous wrist slant drift in degrees */
  slantDeltaDeg: number;
  /** Word-spacing multiplier around 1.0 */
  wordGapScale: number;
  /** Incremental ink pressure scalar */
  inkPressure: number;
  /** Line progression 0..1 */
  lineProgress: number;
}

export interface WordMotorSnapshot {
  wordBaselineOffsetPx: number;
  wordSlantDeg: number;
  wordWidthScale: number;
  wordHeightScale: number;
  wordInkPressure: number;
}

export interface CharMotorSnapshot {
  charBaselineYOffsetPx: number;
  scaleX: number;
  scaleY: number;
  rotRad: number;
  charSlantRad: number;
  alphaBase: number;
  spacingDeltaPx: number;
  ascenderScale: number;
  descenderScale: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Initializes smooth continuous motor state at the start of a notebook line.
 */
export function createLineMotorState(
  bias: number,
  rng: () => number
): LineMotorState {
  const freedom = clamp(1.38 - (bias - 0.5) * 0.48, 0.32, 1.35);
  return {
    baselineOffsetPx: (rng() - 0.5) * 0.65 * freedom,
    sizeScale: 1 + (rng() - 0.5) * 0.03 * freedom,
    widthScale: 1 + (rng() - 0.5) * 0.03 * freedom,
    slantDeltaDeg: (rng() - 0.5) * 0.8 * freedom,
    wordGapScale: 1 + (rng() - 0.5) * 0.06 * freedom,
    inkPressure: 0.91 + (rng() - 0.5) * 0.06,
    lineProgress: 0,
  };
}

/**
 * Advances motor state smoothly from word to word using correlated AR(1) momentum.
 */
export function stepWordMotorState(
  state: LineMotorState,
  opts: {
    lineProgress: number;
    baselineVariation: number;
    slantDegrees: number;
    penThickness: number;
    inkVariation: boolean;
    bias: number;
    hurried?: boolean;
    rng: () => number;
  }
): WordMotorSnapshot {
  const freedom = clamp(1.38 - (opts.bias - 0.5) * 0.48, 0.32, 1.35);
  const hurriedBoost = opts.hurried ? 1.25 : 1.0;

  // Correlated baseline drift gently pulled back toward ruled line (0)
  const baselineImpulse =
    (opts.rng() - 0.5) * 0.95 * opts.baselineVariation * freedom;
  state.baselineOffsetPx = clamp(
    state.baselineOffsetPx * 0.68 + baselineImpulse * 0.52,
    -2.6 * freedom,
    2.6 * freedom
  );

  // Smooth word size/width breath (correlated across adjacent words)
  const sizeImpulse = 1 + (opts.rng() - 0.5) * 0.055 * freedom;
  state.sizeScale = clamp(state.sizeScale * 0.72 + sizeImpulse * 0.28, 0.92, 1.09);

  const widthImpulse = 1 + (opts.rng() - 0.5) * 0.06 * freedom;
  state.widthScale = clamp(state.widthScale * 0.7 + widthImpulse * 0.3, 0.91, 1.1);

  // Wrist angle momentum
  const slantImpulse = (opts.rng() - 0.5) * 1.35 * freedom * hurriedBoost;
  state.slantDeltaDeg = clamp(
    state.slantDeltaDeg * 0.65 + slantImpulse * 0.45,
    -3.2,
    3.2
  );

  // Word gap cadence
  const gapImpulse = 1 + (opts.rng() - 0.5) * 0.16 * freedom;
  state.wordGapScale = clamp(state.wordGapScale * 0.6 + gapImpulse * 0.4, 0.84, 1.2);

  // Ink pressure evolves smoothly word-to-word instead of flashing
  if (opts.inkVariation) {
    const pressureTarget = 0.87 + opts.rng() * 0.11;
    state.inkPressure = clamp(
      state.inkPressure * 0.66 + pressureTarget * 0.34,
      0.78,
      0.98
    );
  } else {
    state.inkPressure = 0.94;
  }

  state.lineProgress = opts.lineProgress;

  return {
    wordBaselineOffsetPx: state.baselineOffsetPx,
    wordSlantDeg: opts.slantDegrees * 0.5 + state.slantDeltaDeg,
    wordWidthScale: state.widthScale * (1 + opts.lineProgress * 0.012),
    wordHeightScale: state.sizeScale * (opts.hurried ? 0.95 : 1.0),
    wordInkPressure:
      state.inkPressure *
      Math.min(1.08, opts.penThickness) *
      (opts.hurried ? 0.9 : 1.0),
  };
}

/**
 * Computes correlated per-character variation inside a word without chaotic random jitter.
 */
export function stepCharMotorState(
  wordSnap: WordMotorSnapshot,
  opts: {
    charIndex: number;
    wordLength: number;
    progress: number;
    lineSlopePx: number;
    waveAmpPx: number;
    linePhase: number;
    foldDeflectY: number;
    baselineVariation: number;
    letterRotationRange: number;
    isCursive: boolean;
    inkVariation: boolean;
    bias: number;
    charWidthScale: number;
    prevBaselineDeltaPx: number;
    rng: () => number;
  }
): CharMotorSnapshot {
  const freedom = clamp(1.38 - (opts.bias - 0.5) * 0.48, 0.32, 1.35);

  // Smooth wave + line tilt + correlated character-to-character step (AR1 weight 0.55)
  const waveY =
    Math.sin(opts.progress * Math.PI * 1.4 + opts.linePhase) * opts.waveAmpPx;
  const slopeY = opts.lineSlopePx * opts.progress;
  const charMicroDelta =
    opts.prevBaselineDeltaPx * 0.52 +
    (opts.rng() - 0.5) * 0.72 * opts.baselineVariation * freedom;

  const charBaselineYOffsetPx =
    wordSnap.wordBaselineOffsetPx +
    charMicroDelta +
    waveY +
    slopeY +
    opts.foldDeflectY;

  // Gentle proportional breathing rather than noisy distortion
  const scaleX =
    wordSnap.wordWidthScale *
    (0.985 + opts.rng() * 0.032 * freedom) *
    opts.charWidthScale;
  const scaleY = wordSnap.wordHeightScale * (0.985 + opts.rng() * 0.032 * freedom);

  // Slight organic ascender / descender freedom across letters
  const ascenderScale = 0.97 + opts.rng() * 0.065 * freedom;
  const descenderScale = 0.96 + opts.rng() * 0.075 * freedom;

  const rotDeg =
    (opts.rng() - 0.5) *
    1.15 *
    opts.letterRotationRange *
    freedom *
    (opts.isCursive ? 0.5 : 0.9);
  const rotRad = (rotDeg * Math.PI) / 180;
  const charSlantRad = ((wordSnap.wordSlantDeg + rotDeg * 0.35) * Math.PI) / 180;

  // Gradual ink fade across long words + slight touch variation
  const wordFade =
    opts.inkVariation && opts.wordLength > 4
      ? 1 - (opts.charIndex / opts.wordLength) * 0.045
      : 1;
  const alphaBase = opts.inkVariation
    ? clamp((wordSnap.wordInkPressure + (opts.rng() - 0.5) * 0.04) * wordFade, 0.78, 0.97)
    : 0.94;

  const spacingDeltaPx = opts.isCursive
    ? (opts.rng() - 0.5) * 0.16 * freedom
    : (opts.rng() - 0.5) * 0.32 * freedom;

  return {
    charBaselineYOffsetPx,
    scaleX,
    scaleY,
    rotRad,
    charSlantRad,
    alphaBase,
    spacingDeltaPx,
    ascenderScale,
    descenderScale,
  };
}
