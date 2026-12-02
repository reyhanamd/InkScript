import {
  AssignmentSettings,
  HandwritingFormattingPreset,
  HandwritingStyleAnalysis,
  HandwritingTemplate,
} from './types';

/**
 * 15-point Handwriting Style Analysis Configurations extracted from the three
 * reference handwritten assignments (stored purely as reusable visual rules;
 * zero reference text or background imagery is copied).
 */
export const FINE_CURSIVE_ANALYSIS: HandwritingStyleAnalysis = {
  letterSlant: 'Slight rightward forward slant (-2.6°)',
  letterHeight: 'Medium balanced x-height (~19px) with clean ascenders',
  characterWidth: 'Moderate oval proportions with gentle cursive extension',
  wordSpacing: 'Consistent medium spacing (~7.5px average, ±1.3px)',
  characterSpacing: 'Close connected rhythm (-0.15px natural cursive join)',
  lineSpacing: 'Steady single-ruled notebook spacing (1.0×)',
  baselineConsistency: 'Consistent horizontal alignment (±0.65px organic wave)',
  strokeThickness: 'Fine 0.5mm ballpoint nib (0.94× stroke weight)',
  penColor: 'Fine blue-gray / slate navy (#243963)',
  letterConnections: 'Connected lowercase cursive strokes with clean lifts on capitals',
  caseDistinction: 'Distinct printed-loop capitals paired with connected lowercase',
  naturalIrregularities: 'Subtle horizontal word drift and mild stroke pressure fade',
  paragraphDensity: 'Moderate academic density (~82 characters per line)',
  headingAppearance: 'Simple clean underlined section labels (Example:, Conclusion:)',
  overallNeatness: 'Careful, composed student assignment penmanship',
};

export const SPACIOUS_STUDENT_ANALYSIS: HandwritingStyleAnalysis = {
  letterSlant: 'Gentle natural forward tilt (-2.0°)',
  letterHeight: 'Larger rounded letterforms (~24px) with open loops',
  characterWidth: 'Generous rounded bowls and open loop spacing',
  wordSpacing: 'Spacious word separation (~10px average, ±1.7px)',
  characterSpacing: 'Comfortable semi-connected gap (+0.15px)',
  lineSpacing: 'Slightly wider comfortable line rhythm (1.04×)',
  baselineConsistency: 'Relaxed natural baseline flow (±0.85px)',
  strokeThickness: 'Smooth medium gel/ballpoint nib (1.04× weight)',
  penColor: 'Dark navy-charcoal ink (#1B253A)',
  letterConnections: 'Natural connected semi-cursive within words',
  caseDistinction: 'Large clear uppercase initials and rounded lowercase glyphs',
  naturalIrregularities: 'First-line paragraph indentation and organic line-start drift',
  paragraphDensity: 'Spacious breathing room (~68 characters per line)',
  headingAppearance: 'Clean underlined subheadings and clear 1) margin question numbers',
  overallNeatness: 'Thoughtful, well-paced university assignment pages',
};

export const NEAT_BLUE_NOTES_ANALYSIS: HandwritingStyleAnalysis = {
  letterSlant: 'Mild consistent rightward slant (-1.4°)',
  letterHeight: 'Medium crisp student height (~19px)',
  characterWidth: 'Even vertical-oval proportions for fast reading',
  wordSpacing: 'Structured balanced word spacing (~8px, ±1.2px)',
  characterSpacing: 'Semi-connected crisp letter spacing (+0.08px)',
  lineSpacing: 'Aligned squarely on notebook lines (1.0×)',
  baselineConsistency: 'High notebook line alignment (±0.55px)',
  strokeThickness: 'Medium royal blue ballpoint tip (1.02× weight)',
  penColor: 'Crisp royal medium-blue ballpoint (#1E4499)',
  letterConnections: 'Light semi-cursive joins preserving individual letter clarity',
  caseDistinction: 'Sharp uppercase/lowercase contrast with neat underlines',
  naturalIrregularities: 'Subtle margin breathing and natural emphasis underlines',
  paragraphDensity: 'Balanced structured study layout (~80 characters per line)',
  headingAppearance: 'Underlined headings with subtle light-cyan highlight stroke',
  overallNeatness: 'Neat, organized academic assignment notes with circled points',
};

export const DEFAULT_FORMATTING_PRESET: HandwritingFormattingPreset = {
  questionNumberPlacement: 'inline',
  questionNumberStyle: 'Q1.',
  includeAnswerLabel: false,
  highlightHeadings: 'none',
  handwrittenCode: true,
  circledNumbers: false,
  underlinedHeadingTitles: true,
  arrowSubMarkers: false,
};

export function deriveStyleAnalysis(
  template: HandwritingTemplate
): HandwritingStyleAnalysis {
  if (template.styleAnalysis) return template.styleAnalysis;

  const slantDesc =
    Math.abs(template.slantDegrees) < 0.8
      ? `Nearly upright (${template.slantDegrees.toFixed(1)}°)`
      : `Forward rightward slant (${template.slantDegrees.toFixed(1)}°)`;

  const heightDesc =
    template.writingDensity === 'spacious'
      ? `Larger open glyphs (~${template.fontSize}px)`
      : template.writingDensity === 'compact'
      ? `Compact tight glyphs (~${template.fontSize}px)`
      : `Medium balanced height (~${template.fontSize}px)`;

  const connDesc =
    template.joinStyle === 'cursive'
      ? 'Fluid connected lowercase cursive strokes'
      : template.joinStyle === 'semi-cursive'
      ? 'Natural semi-connected strokes inside words'
      : 'Clean unjoined print letters with subtle natural tilt';

  return {
    letterSlant: slantDesc,
    letterHeight: heightDesc,
    characterWidth: `${template.writingDensity} proportional width`,
    wordSpacing: `${template.writingDensity} word gaps (±${template.wordSpacingVariation.toFixed(1)}px)`,
    characterSpacing: `${template.characterSpacing >= 0 ? '+' : ''}${template.characterSpacing.toFixed(2)}px spacing`,
    lineSpacing: `${template.lineSpacing.toFixed(2)}× notebook rule spacing`,
    baselineConsistency: `±${template.baselineVariation.toFixed(2)}px organic baseline flow`,
    strokeThickness: `${template.penThickness.toFixed(2)}× ballpoint pressure weight`,
    penColor: template.penColor,
    letterConnections: connDesc,
    caseDistinction: 'Clear uppercase/lowercase letter contrast',
    naturalIrregularities: `±${template.letterRotationRange.toFixed(1)}° glyph tilt & gentle word drift`,
    paragraphDensity: `~${template.charsPerLineApprox} chars/line (${template.writingDensity})`,
    headingAppearance: 'Underlined handwritten section titles',
    overallNeatness: template.category,
  };
}

export function resolveFormattingPreset(
  template: HandwritingTemplate,
  settings: AssignmentSettings
): HandwritingFormattingPreset {
  const base = template.formattingPreset || DEFAULT_FORMATTING_PRESET;
  return {
    questionNumberPlacement:
      settings.questionNumberPlacement ?? base.questionNumberPlacement,
    questionNumberStyle:
      settings.questionNumberStyle ?? base.questionNumberStyle,
    includeAnswerLabel: settings.includeAnswerLabel ?? base.includeAnswerLabel,
    highlightHeadings: settings.highlightHeadings ?? base.highlightHeadings,
    handwrittenCode: settings.handwrittenCode ?? base.handwrittenCode,
    circledNumbers: settings.circledNumbers ?? base.circledNumbers,
    underlinedHeadingTitles: base.underlinedHeadingTitles,
    arrowSubMarkers: base.arrowSubMarkers,
  };
}
