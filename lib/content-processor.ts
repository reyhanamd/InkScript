/**
 * Content & Notation Processor for Handwritten Assignment Rendering
 *
 * Cleanly removes/converts Markdown syntax and technical/LaTeX math markers
 * into readable handwritten text while preserving numbers, dates, spelling,
 * code indentation, and programming syntax verbatim.
 */

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  a: 'ₐ',
  e: 'ₑ',
  i: 'ᵢ',
  j: 'ⱼ',
  k: 'ₖ',
  n: 'ₙ',
  o: 'ₒ',
  x: 'ₓ',
};

const LATEX_SYMBOL_MAP: Array<[RegExp, string]> = [
  [/\\alpha\b/g, 'α'],
  [/\\beta\b/g, 'β'],
  [/\\gamma\b/g, 'γ'],
  [/\\delta\b/g, 'δ'],
  [/\\Delta\b/g, 'Δ'],
  [/\\theta\b/g, 'θ'],
  [/\\lambda\b/g, 'λ'],
  [/\\mu\b/g, 'μ'],
  [/\\pi\b/g, 'π'],
  [/\\sigma\b/g, 'σ'],
  [/\\Sigma\b/g, 'Σ'],
  [/\\omega\b/g, 'ω'],
  [/\\Omega\b/g, 'Ω'],
  [/\\phi\b/g, 'φ'],
  [/\\le(?:q)?\b/g, '≤'],
  [/\\ge(?:q)?\b/g, '≥'],
  [/\\ne(?:q)?\b/g, '≠'],
  [/\\approx\b/g, '≈'],
  [/\\equiv\b/g, '≡'],
  [/\\times\b/g, '×'],
  [/\\cdot\b/g, '·'],
  [/\\div\b/g, '÷'],
  [/\\pm\b/g, '±'],
  [/\\infty\b/g, '∞'],
  [/\\sum\b/g, '∑'],
  [/\\prod\b/g, '∏'],
  [/\\int\b/g, '∫'],
  [/\\partial\b/g, '∂'],
  [/\\nabla\b/g, '∇'],
  [/\\forall\b/g, '∀'],
  [/\\exists\b/g, '∃'],
  [/\\in\b/g, '∈'],
  [/\\notin\b/g, '∉'],
  [/\\subset\b/g, '⊂'],
  [/\\subseteq\b/g, '⊆'],
  [/\\cup\b/g, '∪'],
  [/\\cap\b/g, '∩'],
  [/\\rightarrow\b|\\to\b/g, '→'],
  [/\\leftarrow\b/g, '←'],
  [/\\Rightarrow\b/g, '⇒'],
  [/\\leftrightarrow\b/g, '↔'],
  [/\\degree\b/g, '°'],
];

function toScriptChars(raw: string, map: Record<string, string>): string | null {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const mapped = map[raw[i]];
    if (!mapped) return null;
    out += mapped;
  }
  return out;
}

/**
 * Normalizes LaTeX-style mathematical notation into clean handwritten readable math
 * without altering ordinary numbers, dates, units, or variable identifiers.
 */
export function normalizeMathNotation(input: string): string {
  let out = input;

  // Replace \frac{a}{b} (iteratively for simple nested cases)
  for (let pass = 0; pass < 3; pass++) {
    const next = out.replace(
      /\\(?:d?frac)\{([^{}]+)\}\{([^{}]+)\}/g,
      (_, num: string, den: string) => {
        const n = num.trim();
        const d = den.trim();
        const needsNumParens = /[+\-\s]/.test(n) && !/^\(.+\)$/.test(n);
        const needsDenParens = /[+\-\s]/.test(d) && !/^\(.+\)$/.test(d);
        return `${needsNumParens ? `(${n})` : n}/${needsDenParens ? `(${d})` : d}`;
      }
    );
    if (next === out) break;
    out = next;
  }

  // \sqrt{x} -> √(x) or √x
  out = out.replace(/\\sqrt\{([^{}]+)\}/g, (_, inner: string) => {
    const clean = inner.trim();
    return clean.length === 1 ? `√${clean}` : `√(${clean})`;
  });

  // Strip \text{...}, \mathrm{...}, \mathbf{...}, \left, \right
  out = out
    .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^{}]*)\}/g, '$1')
    .replace(/\\left\b|\\right\b/g, '');

  for (const [pattern, glyph] of LATEX_SYMBOL_MAP) {
    out = out.replace(pattern, glyph);
  }

  // Convert braced or single-char superscripts like x^{2}, 10^{-3}, x^2
  out = out.replace(/\^\{([^{}]+)\}/g, (match, exp: string) => {
    const converted = toScriptChars(exp.trim(), SUPERSCRIPT_MAP);
    return converted ?? `^(${exp.trim()})`;
  });
  out = out.replace(/\^([0-9ni])(?![a-zA-Z0-9])/g, (match, ch: string) => {
    return SUPERSCRIPT_MAP[ch] ?? match;
  });

  // Convert braced or single-digit subscripts inside math expressions like x_{i}, a_0
  out = out.replace(/([A-Za-z)\]])_\{([^{}]+)\}/g, (match, base: string, sub: string) => {
    const converted = toScriptChars(sub.trim(), SUBSCRIPT_MAP);
    return converted ? `${base}${converted}` : `${base}_${sub.trim()}`;
  });
  out = out.replace(/([A-Za-z)\]])_([0-9ijn])(?![A-Za-z0-9_])/g, (match, base: string, sub: string) => {
    const converted = SUBSCRIPT_MAP[sub];
    return converted ? `${base}${converted}` : match;
  });

  // Clean unescaped display spacing commands like \, \; \! \quad
  out = out.replace(/\\[,;!]/g, ' ').replace(/\\q?quad\b/g, '  ');

  return out;
}

/**
 * Strips Markdown formatting artifacts (*italic*, _italic_, **bold**, __bold__,
 * `inline code`, [text](url), ~~strike~~, heading/blockquote markers) from prose
 * while carefully preserving snake_case identifiers, numbers, and mathematical formulas.
 */
export function cleanInlineMarkdown(text: string): string {
  if (!text) return '';
  let out = text;

  // Convert Markdown links [label](https://...) -> label
  out = out.replace(/\[([^\]]+)\]\((?:https?:\/\/|mailto:|#)[^)\s]*\)/gi, '$1');

  // Unwrap inline $$...$$ and $...$ LaTeX math segments cleanly before italic/underscore passes
  out = out.replace(/\$\$([^$\n]{1,180}?)\$\$/g, (_, mathBody: string) => {
    return normalizeMathNotation(mathBody.trim());
  });
  out = out.replace(/\$([^$\n]{1,140})\$/g, (_, mathBody: string) => {
    return normalizeMathNotation(mathBody.trim());
  });

  // Unwrap bold **text** and __text__
  out = out.replace(/\*\*(.+?)\*\*/g, '$1');
  out = out.replace(/(^|[\s(])__(.+?)__(?=$|[\s).,;:!?])/g, '$1$2');

  // Unwrap strikethrough ~~text~~
  out = out.replace(/~~(.+?)~~/g, '$1');

  // Unwrap inline code `identifier`
  out = out.replace(/`([^`]+)`/g, '$1');

  // Unwrap single-asterisk *italic* (avoid touching multiplication like 2 * 3 or a*b)
  out = out.replace(/(^|[\s(>])\*([^\s*][^*]*?[^\s*]|[^\s*])\*(?=$|[\s).,;:!?<])/g, '$1$2');

  // Unwrap single-underscore _italic_ at word boundaries (preserve snake_case like user_name)
  out = out.replace(/(^|[\s(>])_([^\s_][^_]*?[^\s_]|[^\s_])_(?=$|[\s).,;:!?<])/g, '$1$2');

  // Strip stray leading blockquote '>' markers if passed inline
  out = out.replace(/^\s*>\s?/, '');

  // Clean escaped markdown punctuation like \* \_ \#
  out = out.replace(/\\([*_#`~])/g, '$1');

  // Apply gentle LaTeX symbol normalization if bare TeX commands remain
  if (out.includes('\\')) {
    out = normalizeMathNotation(out);
  }

  return out.trim();
}

/**
 * Processes an equation block text cleanly without altering numbers or variable names.
 */
export function cleanEquationText(rawEquation: string): string {
  return normalizeMathNotation(
    rawEquation
      .replace(/^\$\$|\$\$$/g, '')
      .replace(/^Equation:\s*/i, '')
      .trim()
  ).trim();
}

/**
 * Extracts a concise lead-in label before `:`, ` - `, or ` — ` for underlined list points.
 */
export function extractLeadTitlePrefix(text: string): string | undefined {
  const dashIdx = text.indexOf(' - ');
  const enDashIdx = text.indexOf(' — ');
  const colonIdx = text.indexOf(': ');
  const candidates = [dashIdx, enDashIdx, colonIdx].filter((i) => i > 2 && i <= 42);
  if (candidates.length === 0) return undefined;
  const cut = Math.min(...candidates);
  return text.slice(0, cut).trim();
}
