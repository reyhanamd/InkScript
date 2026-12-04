export type HandwritingCategory =
  | 'Neat student handwriting'
  | 'Natural handwritten print'
  | 'Cursive handwriting'
  | 'Slightly slanted handwriting'
  | 'Compact handwriting'
  | 'Large handwriting'
  | 'Rounded handwriting'
  | 'Formal assignment handwriting'
  | 'Simple school handwriting'
  | 'Mixed print and cursive';

export type WritingDensity = 'compact' | 'medium' | 'spacious';

export type HandwritingJoinStyle = 'print' | 'semi-cursive' | 'cursive';

export type HumanMistakesMode = 'none' | 'subtle' | 'realistic';

export type PaperWearMode = 'clean' | 'subtle' | 'creased';

export type StrokeEngineMode = 'auto' | 'neural-iam' | 'font';

export type PenTipType =
  | 'ballpoint'
  | 'fine-liner'
  | 'gel'
  | 'fountain'
  | 'marker';

export type PageFilterPreset =
  | 'none'
  | 'camscanner'
  | 'phone-photo'
  | 'flatbed-scan'
  | 'xerox-bw'
  | 'warm-desk'
  | 'vintage-print'
  | 'custom';

export type PdfFormationMode =
  | 'standard'
  | 'scanned-pdf'
  | 'compressed-pdf'
  | 'grayscale-pdf';

export type QuestionNumberPlacement = 'margin' | 'inline';
export type QuestionNumberStyle = 'Q1.' | '1)';
export type HeadingHighlightMode = 'none' | 'cyan';

export interface HandwritingFormattingPreset {
  questionNumberPlacement: QuestionNumberPlacement;
  questionNumberStyle: QuestionNumberStyle;
  includeAnswerLabel: boolean;
  highlightHeadings: HeadingHighlightMode;
  handwrittenCode: boolean;
  circledNumbers: boolean;
  underlinedHeadingTitles: boolean;
  arrowSubMarkers?: boolean;
}

export interface HandwritingStyleAnalysis {
  letterSlant: string;
  letterHeight: string;
  characterWidth: string;
  wordSpacing: string;
  characterSpacing: string;
  lineSpacing: string;
  baselineConsistency: string;
  strokeThickness: string;
  penColor: string;
  letterConnections: string;
  caseDistinction: string;
  naturalIrregularities: string;
  paragraphDensity: string;
  headingAppearance: string;
  overallNeatness: string;
}

export interface HandwritingTemplate {
  id: string;
  name: string;
  category: HandwritingCategory;
  description: string;
  cssVar: string;
  fallbackFont: string;
  joinStyle?: HandwritingJoinStyle;
  fontWeight: number;
  fontSize: number; // Base font size in px at 96 DPI (794px A4 width)
  lineSpacing: number; // Multiplier on paper rule height or line height
  characterSpacing: number; // Extra px between glyphs
  baselineVariation: number; // Max +/- px vertical baseline jitter
  letterRotationRange: number; // Max +/- degrees per letter
  wordSpacingVariation: number; // Max +/- px word gap variation
  slantDegrees: number; // Horizontal skew / italic angle in degrees
  penColor: string;
  penThickness: number; // Base stroke thickness factor (0.85 - 1.25)
  writingDensity: WritingDensity;
  supportedLanguages: string[];
  previewSample: string;
  charsPerLineApprox: number;
  referenceInspired?: boolean;
  referenceBadge?: string;
  recommendedPaperId?: string;
  formattingPreset?: HandwritingFormattingPreset;
  styleAnalysis?: HandwritingStyleAnalysis;
  strokeEngine?: 'font' | 'neural-iam';
  neuralBias?: number;
  penTip?: PenTipType;
  charWidthScale?: number;
  xHeightScale?: number;
  writerVariantSeed?: number;
}

export type PaperPattern =
  | 'ruled'
  | 'wide-ruled'
  | 'college-ruled'
  | 'narrow-ruled'
  | 'slightly-gray'
  | 'plain'
  | 'graph'
  | 'engineering'
  | 'millimeter'
  | 'dotted'
  | 'assignment-sheet'
  | 'practical'
  | 'cornell'
  | 'exam-sheet'
  | 'legal-pad'
  | 'light-blue'
  | 'cream'
  | 'vintage'
  | 'loose-leaf'
  | 'spiral'
  | 'recycled'
  | 'linen'
  | 'iam-grid'
  | 'iam-script'
  | 'composition'
  | 'bluebook';

export type PageNumberPosition =
  | 'top-right'
  | 'bottom-right'
  | 'bottom-center'
  | 'none';

export interface PaperTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  backgroundHex: string;
  lineColor: string;
  marginLineColor: string;
  showLeftMarginLine: boolean;
  doubleMarginLine?: boolean;
  hasDoubleTopRule?: boolean;
  hasTopicDateBox?: boolean;
  hasTopRightPageBox?: boolean;
  hasBinderHoles?: boolean;
  hasSpiralWire?: boolean;
  grainIntensity?: number; // 0.5 - 2.0 realistic paper fiber & grain level
  lineSpacingPx: number; // Line spacing at 96 DPI (794px width)
  headerHeightPx: number;
  footerHeightPx: number;
  pattern: PaperPattern;
}

export type PageSize = 'A4' | 'Letter' | 'Custom';

export type AnswerLengthPreset = 'short' | 'medium' | 'detailed' | 'custom';

export type AnswerStyle =
  | 'simple'
  | 'academic'
  | 'point-wise'
  | 'paragraph'
  | 'mixed';

export type PageCountMode = 'auto' | 'exact' | 'min' | 'max';

export interface PageMarginsMm {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface SubQuestionItem {
  id: string;
  label: string; // e.g. "4(a)"
  text: string;
  marks?: number;
  selected: boolean;
}

export interface QuestionItem {
  id: string;
  number: string; // e.g. "1", "2", "3"
  text: string;
  marks?: number;
  sourcePage?: number;
  selected: boolean;
  subquestions: SubQuestionItem[];
}

export interface AnswerItem {
  questionId: string;
  content: string;
  wordCount: number;
  estimatedPages: number;
  editedByUser: boolean;
  generatedAt: string;
}

export interface AssignmentSettings {
  subject: string;
  customSubject?: string;
  language: string;
  lengthPreset: AnswerLengthPreset;
  customWordCount: number;
  answerStyle: AnswerStyle;
  pageSize: PageSize;
  customWidthMm: number;
  customHeightMm: number;
  margins: PageMarginsMm;
  lineSpacingMultiplier: number;
  headerSpaceMm: number;
  footerSpaceMm: number;
  showLeftMarginLine: boolean;
  pageNumberPosition: PageNumberPosition;
  startPageNumber?: number;
  handwritingTemplateId: string;
  paperTemplateId: string;
  penColorOverride: string | null;
  pageCountMode: PageCountMode;
  targetPageCount: number;
  headerTitle: string;
  showHeader: boolean;
  studentName?: string;
  rollNumber?: string;
  classSection?: string;
  headerDate?: string;
  questionNumberPlacement?: QuestionNumberPlacement;
  questionNumberStyle?: QuestionNumberStyle;
  includeAnswerLabel?: boolean;
  highlightHeadings?: HeadingHighlightMode;
  handwrittenCode?: boolean;
  circledNumbers?: boolean;
  selectedModel: string;
  naturalMarginDrift?: boolean;
  humanMistakes?: HumanMistakesMode;
  paperWear?: PaperWearMode;
  inkVariation?: boolean;
  realismSeed?: number;
  pageFilterPreset?: PageFilterPreset;
  filterBlurPx?: number;
  filterContrast?: number;
  filterBrightness?: number;
  filterWarmth?: number;
  filterLightingShadow?: number;
  filterNoise?: number;
  filterPageTilt?: boolean;
  pdfFormationMode?: PdfFormationMode;
  strokeEngineMode?: StrokeEngineMode;
  neuralBias?: number;
  clonedHandwriting?: ClonedHandwritingConfig | null;
}

export type ClonedPageRenderMode = 'exact-page' | 'same-style-paper';

export interface ClonedHandwritingConfig {
  enabled: boolean;
  sourceFileName: string;
  sourcePreviewDataUrl?: string;
  cleanedPageDataUrl: string;
  renderMode: ClonedPageRenderMode;
  baseTemplateId: string;
  extractedInkHex: string;
  extractedPaperHex: string;
  extractedRulingHex: string;
  extractedMarginHex: string;
  hasHorizontalRulings: boolean;
  hasLeftMarginRule: boolean;
  fontSizePx: number;
  slantDegrees: number;
  penThickness: number;
  characterSpacing: number;
  baselineVariation: number;
  wordSpacingVariation: number;
  firstRuleYRatio: number;
  lineSpacingRatio: number;
  leftMarginRatio: number;
  questionNumberStyle?: QuestionNumberStyle;
  includeAnswerLabel?: boolean;
  highlightHeadings?: HeadingHighlightMode;
  summary: string;
}

export interface AssignmentRecord {
  id: string;
  title: string;
  subject: string;
  sourceDocumentName?: string;
  sourceDocumentType?: string;
  sourcePagesCount?: number;
  sourcePageFilter: string; // e.g., "all" or "1-3"
  rawExtractedText?: string;
  documentContext?: string;
  aiArranged?: boolean;
  questions: QuestionItem[];
  answers: Record<string, AnswerItem>;
  settings: AssignmentSettings;
  status: 'draft' | 'answered' | 'ready';
  createdAt: string;
  updatedAt: string;
  estimatedPages: number;
}

export interface PageFittingResult {
  fits: boolean;
  estimatedPages: number;
  targetPages: number | null;
  status: 'optimal' | 'too-long' | 'too-short' | 'impossible';
  message: string;
  suggestions: string[];
  capacityCharsPerPage: number;
  totalContentChars: number;
  recommendedLineSpacingMultiplier: number;
}

export interface NvidiaModel {
  id: string;
  name: string;
  provider: string;
  description: string;
  contextWindow: string;
  available: boolean;
}

export interface UserPreferences {
  defaultLanguage: string;
  defaultLengthPreset: AnswerLengthPreset;
  defaultPageSize: PageSize;
  defaultHandwritingTemplateId: string;
  defaultPaperTemplateId: string;
  defaultModel: string;
}

export interface ParsedPageContent {
  pageNumber: number;
  text: string;
  needsOcr: boolean;
}

export interface ParsedDocumentResponse {
  fileName: string;
  fileSize: number;
  fileType: 'PDF' | 'DOCX' | 'DOC' | 'TXT' | 'RTF' | 'ODT' | 'HTML' | 'MD' | 'IMAGE';
  pageCount: number;
  pages: ParsedPageContent[];
  combinedText: string;
  warnings: string[];
}
