import { NEURAL_STROKE_BANK, NeuralGlyphVariant } from './neural-stroke-bank';
import { HandwritingJoinStyle } from './types';

/**
 * Contextual Glyph Variation Engine
 *
 * Solves repeated-glyph monotony on frequent lowercase letters (`a, e, t, s, r, h, g, l`, etc.)
 * by enriching genuine geometric stroke variants and selecting them based on:
 * - word position (initial, medial, final)
 * - adjacent letter geometry & double-letter disambiguation (`ll`, `ss`, `tt`, `ee`, etc.)
 * - profile join style & bias consistency (never mixing incompatible styles)
 * - recent-variant memory across consecutive words so repeated words vary naturally.
 */

export interface ExtendedGlyphVariant extends NeuralGlyphVariant {
  /** Whether this variant includes a cursive entry/loop better suited for connected cursive styles */
  cursiveOnly?: boolean;
  /** Optional contextual preference */
  positionHint?: 'any' | 'initial' | 'medial' | 'final';
}

const CONTEXTUAL_EXTRA_VARIANTS: Record<string, ExtendedGlyphVariant[]> = {
  // 'a': genuine narrower bowl vs crisp open-top cursive tail
  a: [
    {
      w: 1.08,
      en: [0.82, -0.94],
      ex: [1.08, -0.04],
      s: [
        [
          [0.82, -0.94],
          [0.6, -1.04],
          [0.34, -0.96],
          [0.12, -0.68],
          [0.04, -0.38],
          [0.08, -0.14],
          [0.24, -0.02],
          [0.48, -0.04],
          [0.7, -0.22],
          [0.84, -0.64],
          [0.86, -0.9],
          [0.84, -0.5],
          [0.89, -0.14],
          [0.98, -0.02],
          [1.08, -0.04],
        ],
      ],
    },
    {
      w: 1.16,
      en: [0.76, -0.96],
      ex: [1.16, -0.06],
      s: [
        [
          [0.76, -0.96],
          [0.52, -1.02],
          [0.24, -0.84],
          [0.06, -0.48],
          [0.05, -0.18],
          [0.22, 0.0],
          [0.52, -0.05],
          [0.74, -0.32],
          [0.82, -0.78],
          [0.78, -0.44],
          [0.84, -0.12],
          [1.02, -0.01],
          [1.16, -0.06],
        ],
      ],
    },
  ],

  // 'e': distinct open-eye crossbar vs compact high-loop
  e: [
    {
      w: 0.72,
      en: [0.06, -0.44],
      ex: [0.72, -0.07],
      s: [
        [
          [0.06, -0.44],
          [0.28, -0.48],
          [0.48, -0.56],
          [0.48, -0.78],
          [0.36, -0.96],
          [0.18, -0.92],
          [0.04, -0.66],
          [0.02, -0.32],
          [0.1, -0.08],
          [0.28, 0.0],
          [0.52, -0.02],
          [0.72, -0.08],
        ],
      ],
    },
    {
      w: 0.64,
      en: [0.04, -0.4],
      ex: [0.64, -0.04],
      s: [
        [
          [0.04, -0.4],
          [0.24, -0.44],
          [0.4, -0.54],
          [0.38, -0.82],
          [0.24, -0.96],
          [0.08, -0.84],
          [0.01, -0.5],
          [0.04, -0.18],
          [0.18, -0.02],
          [0.42, 0.0],
          [0.64, -0.05],
        ],
      ],
    },
  ],

  // 't': genuinely distinct stem curve, crossbar slant, and sweep (replacing identical 3-clone look)
  t: [
    {
      w: 0.64,
      en: [0.04, -0.72],
      ex: [0.62, -0.06],
      positionHint: 'medial',
      s: [
        [
          [0.28, -1.5],
          [0.25, -0.82],
          [0.26, -0.22],
          [0.34, -0.02],
          [0.54, -0.05],
        ],
        [
          [0.02, -0.78],
          [0.28, -0.8],
          [0.62, -0.83],
        ],
      ],
    },
    {
      w: 0.6,
      en: [0.04, -0.68],
      ex: [0.58, -0.03],
      positionHint: 'initial',
      s: [
        [
          [0.24, -1.42],
          [0.26, -0.68],
          [0.28, 0.01],
          [0.42, -0.02],
        ],
        [
          [0.04, -0.7],
          [0.26, -0.71],
          [0.54, -0.74],
        ],
      ],
    },
    {
      w: 0.72,
      en: [0.02, -0.66],
      ex: [0.72, -0.06],
      positionHint: 'final',
      s: [
        [
          [0.3, -1.36],
          [0.28, -0.6],
          [0.3, -0.1],
          [0.44, 0.02],
          [0.66, -0.07],
        ],
        [
          [0.0, -0.66],
          [0.32, -0.74],
          [0.72, -0.84],
        ],
      ],
    },
  ],

  // 's': genuine cursive peaked 's' (with right exit), crisp open-spine 's', and compact 's'
  s: [
    {
      w: 0.8,
      en: [0.04, -0.18],
      ex: [0.78, -0.08],
      cursiveOnly: true,
      positionHint: 'medial',
      s: [
        [
          [0.04, -0.18],
          [0.32, -0.6],
          [0.5, -0.95],
          [0.6, -0.62],
          [0.7, -0.24],
          [0.46, 0.01],
          [0.18, -0.04],
          [0.44, -0.03],
          [0.78, -0.08],
        ],
      ],
    },
    {
      w: 0.78,
      en: [0.68, -0.88],
      ex: [0.74, -0.08],
      positionHint: 'any',
      s: [
        [
          [0.68, -0.88],
          [0.44, -0.98],
          [0.16, -0.82],
          [0.14, -0.62],
          [0.64, -0.34],
          [0.66, -0.14],
          [0.42, 0.0],
          [0.1, -0.06],
        ],
      ],
    },
    {
      w: 0.72,
      en: [0.62, -0.92],
      ex: [0.64, -0.1],
      positionHint: 'final',
      s: [
        [
          [0.62, -0.92],
          [0.36, -0.98],
          [0.1, -0.76],
          [0.18, -0.58],
          [0.56, -0.32],
          [0.62, -0.14],
          [0.36, 0.01],
          [0.08, -0.09],
        ],
      ],
    },
  ],

  // 'r': cupped student plateau 'r', rounded arch 'r', brisk short 'r'
  r: [
    {
      w: 0.64,
      en: [0.02, -0.76],
      ex: [0.62, -0.72],
      positionHint: 'medial',
      s: [
        [
          [0.02, -0.76],
          [0.07, -0.32],
          [0.08, -0.01],
          [0.06, -0.54],
          [0.14, -0.86],
          [0.28, -0.94],
          [0.44, -0.86],
          [0.62, -0.74],
        ],
      ],
    },
    {
      w: 0.68,
      en: [0.02, -0.86],
      ex: [0.66, -0.66],
      positionHint: 'any',
      s: [
        [
          [0.02, -0.86],
          [0.05, -0.4],
          [0.06, 0.0],
          [0.1, -0.58],
          [0.28, -0.95],
          [0.52, -0.92],
          [0.66, -0.68],
        ],
      ],
    },
    {
      w: 0.56,
      en: [0.04, -0.78],
      ex: [0.54, -0.78],
      positionHint: 'final',
      s: [
        [
          [0.04, -0.78],
          [0.09, -0.34],
          [0.1, -0.02],
          [0.12, -0.54],
          [0.32, -0.88],
          [0.54, -0.78],
        ],
      ],
    },
  ],

  // 'h': straight wide arch, narrow tight arch, and slender cursive loop
  h: [
    {
      w: 0.98,
      en: [0.04, -1.48],
      ex: [0.98, -0.04],
      positionHint: 'any',
      s: [
        [
          [0.04, -1.48],
          [0.08, -0.74],
          [0.1, 0.0],
          [0.18, -0.62],
          [0.44, -0.96],
          [0.72, -0.92],
          [0.84, -0.5],
          [0.88, -0.04],
          [0.98, -0.04],
        ],
      ],
    },
    {
      w: 0.82,
      en: [0.04, -1.52],
      ex: [0.8, 0.0],
      positionHint: 'medial',
      s: [
        [
          [0.04, -1.52],
          [0.06, -0.72],
          [0.08, 0.02],
          [0.16, -0.68],
          [0.38, -0.96],
          [0.6, -0.86],
          [0.68, -0.32],
          [0.72, 0.01],
          [0.8, -0.02],
        ],
      ],
    },
    {
      w: 0.96,
      en: [0.02, -0.88],
      ex: [0.96, -0.06],
      cursiveOnly: true,
      positionHint: 'medial',
      s: [
        [
          [0.02, -0.88],
          [0.24, -1.46],
          [0.14, -1.52],
          [0.08, -0.78],
          [0.1, -0.02],
          [0.24, -0.64],
          [0.5, -0.96],
          [0.76, -0.86],
          [0.82, -0.06],
          [0.96, -0.06],
        ],
      ],
    },
  ],

  // 'g': straight-hook student g, closed-loop cursive g, and relaxed open-tail g
  g: [
    {
      w: 1.02,
      en: [0.92, -0.78],
      ex: [0.3, 0.62],
      positionHint: 'any',
      s: [
        [
          [0.92, -0.78],
          [0.64, -0.94],
          [0.32, -0.86],
          [0.1, -0.54],
          [0.12, -0.18],
          [0.36, 0.0],
          [0.68, -0.14],
          [0.94, -0.68],
          [0.92, 0.36],
          [0.76, 0.68],
          [0.52, 0.74],
          [0.28, 0.62],
        ],
      ],
    },
    {
      w: 1.04,
      en: [0.86, -0.82],
      ex: [1.02, -0.08],
      cursiveOnly: true,
      positionHint: 'medial',
      s: [
        [
          [0.86, -0.82],
          [0.54, -0.92],
          [0.2, -0.72],
          [0.1, -0.34],
          [0.28, -0.04],
          [0.64, -0.12],
          [0.88, -0.62],
          [0.82, 0.56],
          [0.64, 0.76],
          [0.42, 0.64],
          [0.66, 0.24],
          [1.02, -0.08],
        ],
      ],
    },
    {
      w: 1.06,
      en: [0.96, -0.74],
      ex: [0.44, 0.7],
      positionHint: 'final',
      s: [
        [
          [0.96, -0.74],
          [0.68, -0.9],
          [0.3, -0.78],
          [0.12, -0.4],
          [0.24, -0.06],
          [0.6, -0.12],
          [0.94, -0.64],
          [0.96, 0.44],
          [0.78, 0.72],
          [0.44, 0.7],
        ],
      ],
    },
  ],

  // 'l': refined straight stem, curved-foot stem, and slender cursive loop (more balanced than oversized w:0.54)
  l: [
    {
      w: 0.28,
      en: [0.1, -1.48],
      ex: [0.28, -0.03],
      positionHint: 'any',
      s: [
        [
          [0.1, -1.48],
          [0.12, -0.52],
          [0.16, 0.0],
          [0.28, -0.03],
        ],
      ],
    },
    {
      w: 0.34,
      en: [0.12, -1.52],
      ex: [0.34, -0.06],
      positionHint: 'final',
      s: [
        [
          [0.12, -1.52],
          [0.1, -0.34],
          [0.16, 0.02],
          [0.34, -0.06],
        ],
      ],
    },
    {
      w: 0.38,
      en: [0.02, -0.22],
      ex: [0.38, -0.04],
      cursiveOnly: true,
      positionHint: 'medial',
      s: [
        [
          [0.02, -0.22],
          [0.24, -1.16],
          [0.28, -1.46],
          [0.16, -1.48],
          [0.1, -0.62],
          [0.16, -0.04],
          [0.38, -0.04],
        ],
      ],
    },
  ],

  // 'i': distinct dot offset & stem tail hook so repeated 'i's look natural
  i: [
    {
      w: 0.28,
      en: [0.04, -0.84],
      ex: [0.28, -0.08],
      s: [
        [
          [0.1, -0.9],
          [0.09, -0.44],
          [0.1, -0.02],
          [0.18, 0.01],
          [0.28, -0.08],
        ],
        [
          [0.13, -1.34],
          [0.16, -1.31],
          [0.14, -1.27],
          [0.11, -1.31],
        ],
      ],
    },
    {
      w: 0.26,
      en: [0.06, -0.88],
      ex: [0.26, -0.04],
      s: [
        [
          [0.08, -0.92],
          [0.08, -0.38],
          [0.11, 0.0],
          [0.24, -0.04],
        ],
        [
          [0.09, -1.39],
          [0.13, -1.36],
          [0.1, -1.32],
        ],
      ],
    },
  ],

  // 'u': distinct open cup vs tight base exit
  u: [
    {
      w: 0.84,
      en: [0.04, -0.88],
      ex: [0.84, -0.05],
      s: [
        [
          [0.04, -0.88],
          [0.06, -0.32],
          [0.22, -0.02],
          [0.44, -0.04],
          [0.68, -0.42],
          [0.74, -0.86],
          [0.72, -0.18],
          [0.84, -0.05],
        ],
      ],
    },
    {
      w: 0.78,
      en: [0.04, -0.82],
      ex: [0.78, -0.02],
      s: [
        [
          [0.04, -0.82],
          [0.08, -0.2],
          [0.26, 0.01],
          [0.52, -0.16],
          [0.68, -0.8],
          [0.68, -0.12],
          [0.78, -0.02],
        ],
      ],
    },
  ],

  '{': [
    {
      w: 0.56,
      s: [
        [
          [0.54, -1.46],
          [0.36, -1.44],
          [0.27, -1.3],
          [0.27, -0.82],
          [0.08, -0.64],
          [0.08, -0.64],
          [0.27, -0.46],
          [0.27, 0.04],
          [0.36, 0.18],
          [0.54, 0.21],
        ],
      ],
    },
    {
      w: 0.54,
      s: [
        [
          [0.52, -1.48],
          [0.34, -1.42],
          [0.26, -1.26],
          [0.25, -0.8],
          [0.07, -0.62],
          [0.07, -0.62],
          [0.25, -0.44],
          [0.26, 0.02],
          [0.34, 0.17],
          [0.52, 0.2],
        ],
      ],
    },
  ],

  '}': [
    {
      w: 0.56,
      s: [
        [
          [0.06, -1.46],
          [0.24, -1.44],
          [0.33, -1.3],
          [0.33, -0.82],
          [0.52, -0.64],
          [0.52, -0.64],
          [0.33, -0.46],
          [0.33, 0.04],
          [0.24, 0.18],
          [0.06, 0.21],
        ],
      ],
    },
    {
      w: 0.54,
      s: [
        [
          [0.08, -1.48],
          [0.26, -1.42],
          [0.34, -1.26],
          [0.35, -0.8],
          [0.53, -0.62],
          [0.53, -0.62],
          [0.35, -0.44],
          [0.34, 0.02],
          [0.26, 0.17],
          [0.08, 0.2],
        ],
      ],
    },
  ],

  '[': [
    {
      w: 0.44,
      s: [
        [
          [0.42, -1.46],
          [0.14, -1.46],
          [0.14, -1.46],
          [0.14, 0.19],
          [0.14, 0.19],
          [0.42, 0.19],
        ],
      ],
    },
    {
      w: 0.44,
      s: [
        [
          [0.41, -1.48],
          [0.13, -1.47],
          [0.13, -1.47],
          [0.15, 0.18],
          [0.15, 0.18],
          [0.43, 0.19],
        ],
      ],
    },
  ],

  ']': [
    {
      w: 0.44,
      s: [
        [
          [0.06, -1.46],
          [0.34, -1.46],
          [0.34, -1.46],
          [0.34, 0.19],
          [0.34, 0.19],
          [0.06, 0.19],
        ],
      ],
    },
    {
      w: 0.44,
      s: [
        [
          [0.06, -1.48],
          [0.33, -1.47],
          [0.33, -1.47],
          [0.35, 0.18],
          [0.35, 0.18],
          [0.07, 0.19],
        ],
      ],
    },
  ],
};

// Merged variant cache so repeated lookups are O(1) and zero-allocation
const mergedVariantCache = new Map<string, ExtendedGlyphVariant[]>();

export function getVariantsForChar(ch: string): ExtendedGlyphVariant[] {
  const cached = mergedVariantCache.get(ch);
  if (cached) return cached;

  const base = NEURAL_STROKE_BANK[ch] ?? [];
  const extras = CONTEXTUAL_EXTRA_VARIANTS[ch] ?? [];

  // For characters whose base bank had near-duplicate variants (t, s, r, h, g)
  // or subtle-notch punctuation ({, }, [, ]), prioritize our calibrated contextual variants.
  let merged: ExtendedGlyphVariant[];
  if (ch === '{' || ch === '}' || ch === '[' || ch === ']') {
    merged = [...extras];
  } else if (ch === 't' || ch === 's' || ch === 'r' || ch === 'h' || ch === 'g') {
    merged = [...extras, ...(base.length > 0 ? [base[0]] : [])];
  } else if (ch === 'l') {
    // Keep clean straight sticks from base [0,1] + our balanced contextual variants (drop bloated w:0.54 loop)
    merged = [
      ...(base.slice(0, 2) as ExtendedGlyphVariant[]),
      ...extras,
    ];
  } else {
    merged = [...(base as ExtendedGlyphVariant[]), ...extras];
  }

  mergedVariantCache.set(ch, merged);
  return merged;
}

export interface ContextualVariantQuery {
  ch: string;
  prevCh?: string;
  nextCh?: string;
  wordIndex: number;
  wordLength: number;
  joinStyle: HandwritingJoinStyle;
  bias: number;
  writerVariantSeed?: number;
  lastVariantIdxByChar?: Map<string, number>;
  rng: () => number;
}

export interface ContextualVariantSelection {
  variant: ExtendedGlyphVariant | null;
  variantIndex: number;
}

/**
 * Selects a natural contextual glyph variant for `ch` while preserving
 * profile consistency and avoiding duplicate shapes on consecutive/repeated letters.
 */
export function selectContextualGlyphVariant(
  query: ContextualVariantQuery
): ContextualVariantSelection {
  const list = getVariantsForChar(query.ch);
  if (list.length === 0) return { variant: null, variantIndex: -1 };
  if (list.length === 1) return { variant: list[0], variantIndex: 0 };

  const isPrintLike = query.joinStyle === 'print' || query.bias >= 1.6;
  const pos: 'initial' | 'medial' | 'final' =
    query.wordIndex === 0
      ? 'initial'
      : query.wordIndex === query.wordLength - 1
      ? 'final'
      : 'medial';

  const prevSame = query.prevCh === query.ch;
  const lastIdx = query.lastVariantIdxByChar?.get(query.ch);
  const seed = Math.abs(query.writerVariantSeed ?? 0);

  // Build compatibility weights for each variant
  const weights: number[] = list.map((v, idx) => {
    if (isPrintLike && v.cursiveOnly) {
      return 0.08;
    }

    let w = 1.0;

    // Writer signature preference modulated gently by bias
    const preferredIdx = (seed + (pos === 'final' ? 1 : 0)) % list.length;
    if (idx === preferredIdx) {
      w += Math.min(0.85, Math.max(0.15, (query.bias - 0.5) * 0.42));
    }

    // Position affinity (initial / medial / final)
    if (v.positionHint && v.positionHint !== 'any') {
      w *= v.positionHint === pos ? 1.65 : 0.72;
    }

    // Cursive join affinity
    if (query.joinStyle === 'cursive' && v.cursiveOnly) {
      w *= 1.55;
    }

    // Adjacent ascender clearance (avoid super wide variants squeezed between tall stems)
    const nextIsTall = query.nextCh ? 'bdfhkltBDFHKLT'.includes(query.nextCh) : false;
    if (nextIsTall && v.w > 1.25) {
      w *= 0.78;
    }

    // Strict double-letter disambiguation (`ll`, `ss`, `tt`, `ee`, `pp`, `oo`, etc.)
    // Never pick the exact same variant twice in a row on doubled characters
    if (prevSame && lastIdx === idx) {
      return 0;
    }

    // Soft memory decay: reduce chance of repeating identical variant on recent occurrences
    if (!prevSame && lastIdx === idx) {
      w *= 0.22;
    }

    return Math.max(0.02, w);
  });

  let sum = 0;
  for (const w of weights) sum += w;
  if (sum <= 0) {
    const fallbackIdx = lastIdx !== undefined ? (lastIdx + 1) % list.length : 0;
    query.lastVariantIdxByChar?.set(query.ch, fallbackIdx);
    return { variant: list[fallbackIdx], variantIndex: fallbackIdx };
  }

  let r = query.rng() * sum;
  for (let i = 0; i < list.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      query.lastVariantIdxByChar?.set(query.ch, i);
      return { variant: list[i], variantIndex: i };
    }
  }

  const last = list.length - 1;
  query.lastVariantIdxByChar?.set(query.ch, last);
  return { variant: list[last], variantIndex: last };
}
