import {
  cleanEquationText,
  cleanInlineMarkdown,
  extractLeadTitlePrefix,
} from './content-processor';
import {
  AnswerItem,
  AssignmentSettings,
  HandwritingFormattingPreset,
  HandwritingTemplate,
  PageFittingResult,
  PaperTemplate,
  QuestionItem,
} from './types';

export const PX_PER_MM_96DPI = 96 / 25.4; // ~3.779527559

export type ContentBlockType =
  | 'question-header'
  | 'heading'
  | 'subheading'
  | 'paragraph'
  | 'bullet'
  | 'numbered'
  | 'code'
  | 'equation'
  | 'table'
  | 'diagram'
  | 'page-break';

export interface ContentBlock {
  type: ContentBlockType;
  questionId: string;
  text: string;
  marker?: string; // e.g., "•", "1.", "→"
  marginMarker?: string; // e.g., "Q1.", "1)", "Ans.", "→"
  highlightColor?: 'cyan' | null;
  isCircledNumber?: boolean;
  underlinePrefix?: string;
  rows?: string[][]; // for table blocks
  language?: string; // for code blocks
}

export interface RenderedLine {
  blockType: ContentBlockType;
  questionId: string;
  text: string;
  marker?: string;
  marginMarker?: string;
  highlightColor?: 'cyan' | null;
  isCircledNumber?: boolean;
  underlinePrefix?: string;
  indentPx: number;
  isHeading?: boolean;
  isCode?: boolean;
  isEquation?: boolean;
  isDiagram?: boolean;
  tableRow?: string[];
  isTableHeader?: boolean;
  gapBeforeLines?: number;
}

export interface PagePlan {
  pageNumber: number;
  questionIds: string[];
  lines: RenderedLine[];
}

export interface PageGeometry {
  widthMm: number;
  heightMm: number;
  widthPx: number;
  heightPx: number;
  marginTopPx: number;
  marginRightPx: number;
  marginBottomPx: number;
  marginLeftPx: number;
  headerPx: number;
  footerPx: number;
  printableWidthPx: number;
  printableHeightPx: number;
  lineHeightPx: number;
  linesPerPage: number;
}

export function getPageGeometry(
  settings: AssignmentSettings,
  paper: PaperTemplate,
  template: HandwritingTemplate,
  lineSpacingOverride?: number
): PageGeometry {
  let widthMm = 210;
  let heightMm = 297;
  if (settings.pageSize === 'Letter') {
    widthMm = 215.9;
    heightMm = 279.4;
  } else if (settings.pageSize === 'Custom') {
    widthMm = Math.max(120, Math.min(420, settings.customWidthMm || 210));
    heightMm = Math.max(160, Math.min(594, settings.customHeightMm || 297));
  }

  const widthPx = Math.round(widthMm * PX_PER_MM_96DPI);
  const heightPx = Math.round(heightMm * PX_PER_MM_96DPI);

  const marginTopPx = Math.round(Math.max(4, settings.margins.top) * PX_PER_MM_96DPI);
  const marginRightPx = Math.round(Math.max(6, settings.margins.right) * PX_PER_MM_96DPI);
  const marginBottomPx = Math.round(Math.max(4, settings.margins.bottom) * PX_PER_MM_96DPI);
  const minLeftPx =
    paper.hasBinderHoles || paper.hasSpiralWire ? 50 : Math.round(10 * PX_PER_MM_96DPI);
  const marginLeftPx = Math.max(
    minLeftPx,
    Math.round(Math.max(8, settings.margins.left) * PX_PER_MM_96DPI)
  );

  const baseHeaderPx = settings.showHeader
    ? Math.max(18, Math.round(settings.headerSpaceMm * PX_PER_MM_96DPI))
    : paper.hasTopicDateBox || paper.hasTopRightPageBox
    ? 44
    : 6;
  const headerPx = paper.hasTopicDateBox
    ? Math.max(baseHeaderPx, 58)
    : paper.hasTopRightPageBox
    ? Math.max(baseHeaderPx, 46)
    : baseHeaderPx;

  const footerPx =
    settings.pageNumberPosition === 'none' || settings.pageNumberPosition === 'top-right'
      ? 6
      : Math.max(16, Math.round(settings.footerSpaceMm * PX_PER_MM_96DPI));

  const clone = settings.clonedHandwriting;
  const useExactClonedPage = Boolean(
    clone?.enabled && clone.renderMode === 'exact-page' && clone.cleanedPageDataUrl
  );

  const effectiveMarginTopPx = useExactClonedPage
    ? Math.max(24, Math.round((clone!.firstRuleYRatio || 0.115) * heightPx))
    : marginTopPx;
  const effectiveHeaderPx = useExactClonedPage ? 0 : headerPx;
  const effectiveMarginLeftPx = useExactClonedPage
    ? Math.max(44, Math.round((clone!.leftMarginRatio || 0.135) * widthPx))
    : marginLeftPx;

  const effectiveSpacingMult =
    lineSpacingOverride ??
    settings.lineSpacingMultiplier * template.lineSpacing;
  const baseLineHeightPx = useExactClonedPage
    ? Math.max(18, Math.round((clone!.lineSpacingRatio || 0.032) * heightPx))
    : Math.max(
        18,
        Math.round(paper.lineSpacingPx * Math.max(0.82, Math.min(1.35, effectiveSpacingMult)))
      );

  const printableWidthPx = Math.max(180, widthPx - effectiveMarginLeftPx - marginRightPx);
  const printableHeightPx = Math.max(
    180,
    heightPx - effectiveMarginTopPx - marginBottomPx - effectiveHeaderPx - footerPx
  );

  const linesPerPage = Math.max(6, Math.floor(printableHeightPx / baseLineHeightPx));

  return {
    widthMm,
    heightMm,
    widthPx,
    heightPx,
    marginTopPx: effectiveMarginTopPx,
    marginRightPx,
    marginBottomPx,
    marginLeftPx: effectiveMarginLeftPx,
    headerPx: effectiveHeaderPx,
    footerPx,
    printableWidthPx,
    printableHeightPx,
    lineHeightPx: baseLineHeightPx,
    linesPerPage,
  };
}

function stripInlineMarkdown(text: string): string {
  return cleanInlineMarkdown(text);
}

/**
 * Converts selected questions and their answers into structured rendering blocks.
 */
export function buildAssignmentBlocks(
  questions: QuestionItem[],
  answers: Record<string, AnswerItem>,
  formatting?: Partial<HandwritingFormattingPreset>
): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  const selectedQuestions = questions.filter((q) => {
    if (q.subquestions.length > 0) {
      return q.selected || q.subquestions.some((sq) => sq.selected);
    }
    return q.selected;
  });

  const placement = formatting?.questionNumberPlacement ?? 'inline';
  const qStyle = formatting?.questionNumberStyle ?? 'Q1.';
  const includeAns = formatting?.includeAnswerLabel ?? false;
  const highlightMode = formatting?.highlightHeadings ?? 'none';
  const useCircled = formatting?.circledNumbers ?? false;
  const underlineTitles = formatting?.underlinedHeadingTitles ?? false;

  for (const q of selectedQuestions) {
    const activeSubs = q.subquestions.filter((sq) => sq.selected);
    const subPrompt =
      activeSubs.length > 0 && activeSubs.length < q.subquestions.length
        ? ` (${activeSubs.map((s) => s.label).join(', ')})`
        : '';

    const qLabel = qStyle === '1)' ? `${q.number})` : `Q${q.number}.`;

    blocks.push({
      type: 'question-header',
      questionId: q.id,
      marginMarker: placement === 'margin' ? qLabel : undefined,
      text:
        placement === 'margin'
          ? `${q.text}${subPrompt}`
          : `${qLabel} ${q.text}${subPrompt}`,
    });

    const answer = answers[q.id];
    const content = answer?.content?.trim();
    if (!content) {
      blocks.push({
        type: 'paragraph',
        questionId: q.id,
        marginMarker: includeAns ? 'Ans.' : undefined,
        text: '[Answer pending — generate with AI or write manually in Step 3]',
      });
      continue;
    }

    const answerBlocks = parseStructuredAnswer(q.id, content);
    let attachedAns = false;
    for (const blk of answerBlocks) {
      if (!attachedAns && includeAns && blk.type !== 'page-break') {
        blk.marginMarker = 'Ans.';
        attachedAns = true;
      }
      if (
        highlightMode === 'cyan' &&
        (blk.type === 'heading' || blk.type === 'subheading')
      ) {
        blk.highlightColor = 'cyan';
      }
      if (useCircled && blk.type === 'numbered') {
        blk.isCircledNumber = true;
        if (blk.marker) {
          blk.marker = blk.marker.replace(/\.$/, '');
        }
      }
      if (underlineTitles && blk.type === 'numbered' && !blk.underlinePrefix) {
        blk.underlinePrefix = extractLeadTitlePrefix(blk.text);
      }
    }
    blocks.push(...answerBlocks);
  }

  return blocks;
}

export function parseStructuredAnswer(
  questionId: string,
  markdown: string
): ContentBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: ContentBlock[] = [];
  let inCode = false;
  let codeLang = '';
  let codeLines: string[] = [];
  let tableRows: string[][] = [];

  const flushTable = () => {
    if (tableRows.length > 0) {
      blocks.push({
        type: 'table',
        questionId,
        text: '',
        rows: tableRows,
      });
      tableRows = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (trimmed.startsWith('```')) {
      flushTable();
      if (!inCode) {
        inCode = true;
        codeLang = trimmed.slice(3).trim();
        codeLines = [];
      } else {
        inCode = false;
        blocks.push({
          type: 'code',
          questionId,
          language: codeLang,
          text: codeLines.join('\n'),
        });
        codeLines = [];
      }
      continue;
    }

    if (inCode) {
      codeLines.push(raw);
      continue;
    }

    if (!trimmed) {
      flushTable();
      continue;
    }

    if (/^---+\s*PAGE\s*BREAK\s*---+$/i.test(trimmed)) {
      flushTable();
      blocks.push({ type: 'page-break', questionId, text: '' });
      continue;
    }

    // Markdown table row
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const cells = trimmed
        .slice(1, -1)
        .split('|')
        .map((c) => stripInlineMarkdown(c));
      // Skip separator row like |---|---|
      if (cells.every((c) => /^:?-+:?$/.test(c.trim()))) {
        continue;
      }
      tableRows.push(cells);
      continue;
    } else {
      flushTable();
    }

    if (trimmed.startsWith('### ')) {
      blocks.push({
        type: 'subheading',
        questionId,
        text: stripInlineMarkdown(trimmed.slice(4)),
      });
      continue;
    }

    if (trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
      blocks.push({
        type: 'heading',
        questionId,
        text: stripInlineMarkdown(trimmed.replace(/^#{1,2}\s+/, '')),
      });
      continue;
    }

    if (
      (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length > 4) ||
      /^Equation:\s*/i.test(trimmed)
    ) {
      const eq = cleanEquationText(trimmed);
      blocks.push({
        type: 'equation',
        questionId,
        text: eq,
      });
      continue;
    }

    if (/^\[?Diagram\s*:/i.test(trimmed)) {
      blocks.push({
        type: 'diagram',
        questionId,
        text: cleanInlineMarkdown(trimmed.replace(/^\[|\]$/g, '')),
      });
      continue;
    }

    const arrowMatch = trimmed.match(/^(?:->|→)\s+(.+)$/);
    if (arrowMatch) {
      blocks.push({
        type: 'bullet',
        questionId,
        marker: '→',
        text: stripInlineMarkdown(arrowMatch[1]),
      });
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      blocks.push({
        type: 'bullet',
        questionId,
        marker: '•',
        text: stripInlineMarkdown(bulletMatch[1]),
      });
      continue;
    }

    const numMatch = trimmed.match(/^(\d+\.)\s+(.+)$/);
    if (numMatch) {
      blocks.push({
        type: 'numbered',
        questionId,
        marker: numMatch[1],
        text: stripInlineMarkdown(numMatch[2]),
      });
      continue;
    }

    blocks.push({
      type: 'paragraph',
      questionId,
      text: stripInlineMarkdown(trimmed),
    });
  }

  flushTable();
  if (inCode && codeLines.length > 0) {
    blocks.push({
      type: 'code',
      questionId,
      language: codeLang,
      text: codeLines.join('\n'),
    });
  }

  return blocks;
}

function wrapTextToWidth(
  text: string,
  maxWidthPx: number,
  avgCharWidthPx: number,
  measureFn?: (s: string) => number,
  preserveLeadingIndent = false
): string[] {
  const widthOf = (s: string) =>
    measureFn ? measureFn(s) : s.length * avgCharWidthPx;

  if (preserveLeadingIndent) {
    const leadingSpaces = text.match(/^( +)/)?.[1] || '';
    const body = text.slice(leadingSpaces.length).replace(/\s+$/, '');
    if (!body) return [''];

    const fullText = `${leadingSpaces}${body}`;
    if (widthOf(fullText) <= maxWidthPx) return [fullText];

    // Preserve internal multi-space column alignment while wrapping long code lines
    const segments = body.match(/ *\S+/g) || [body];
    const lines: string[] = [];
    let current = '';

    for (const seg of segments) {
      const activeIndent = lines.length === 0 ? leadingSpaces : `${leadingSpaces}  `;
      const candidate = current ? `${current}${seg}` : `${activeIndent}${seg.trimStart()}`;
      if (widthOf(candidate) <= maxWidthPx) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        const nextIndent = lines.length === 0 ? leadingSpaces : `${leadingSpaces}  `;
        const trimmedSeg = seg.trimStart();
        const prefixedWord = `${nextIndent}${trimmedSeg}`;
        if (widthOf(prefixedWord) <= maxWidthPx) {
          current = prefixedWord;
        } else {
          let chunk = nextIndent;
          for (const ch of trimmedSeg) {
            if (widthOf(chunk + ch) > maxWidthPx && chunk.trim().length > 0) {
              lines.push(chunk);
              chunk = `${leadingSpaces}  ${ch}`;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  const clean = text.trim();
  if (!clean) return [''];

  if (widthOf(clean) <= maxWidthPx) return [clean];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (widthOf(candidate) <= maxWidthPx) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (widthOf(word) <= maxWidthPx) {
        current = word;
      } else {
        // Hard-break very long token (URL or long identifier)
        let chunk = '';
        for (const ch of word) {
          if (widthOf(chunk + ch) > maxWidthPx && chunk.length > 0) {
            lines.push(chunk);
            chunk = `  ${ch}`;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function buildRenderedLinesForBlock(
  block: ContentBlock,
  geometry: PageGeometry,
  avgCharWidthPx: number,
  measureFn?: (s: string) => number
): RenderedLine[] {
  if (block.type === 'page-break') return [];

  if (block.type === 'question-header') {
    const wrapped = wrapTextToWidth(
      block.text,
      geometry.printableWidthPx,
      avgCharWidthPx,
      measureFn
    );
    return wrapped.map((lineText, idx) => ({
      blockType: 'question-header',
      questionId: block.questionId,
      text: lineText,
      marginMarker: idx === 0 ? block.marginMarker : undefined,
      indentPx: 0,
      isHeading: true,
      gapBeforeLines: idx === 0 ? 1 : 0,
    }));
  }

  if (block.type === 'heading' || block.type === 'subheading') {
    const wrapped = wrapTextToWidth(
      block.text,
      geometry.printableWidthPx,
      avgCharWidthPx,
      measureFn
    );
    return wrapped.map((lineText, idx) => ({
      blockType: block.type,
      questionId: block.questionId,
      text: lineText,
      marginMarker: idx === 0 ? block.marginMarker : undefined,
      highlightColor: block.highlightColor,
      indentPx: 0,
      isHeading: true,
      gapBeforeLines: idx === 0 ? 1 : 0,
    }));
  }

  if (block.type === 'bullet' || block.type === 'numbered') {
    const indent = block.isCircledNumber ? 26 : 22;
    const wrapped = wrapTextToWidth(
      block.text,
      Math.max(120, geometry.printableWidthPx - indent),
      avgCharWidthPx,
      measureFn
    );
    return wrapped.map((lineText, idx) => ({
      blockType: block.type,
      questionId: block.questionId,
      text: lineText,
      marker: idx === 0 ? block.marker : undefined,
      marginMarker: idx === 0 ? block.marginMarker : undefined,
      isCircledNumber: idx === 0 ? block.isCircledNumber : false,
      underlinePrefix: idx === 0 ? block.underlinePrefix : undefined,
      indentPx: indent,
    }));
  }

  if (block.type === 'code') {
    const codeLines = block.text.split('\n');
    const out: RenderedLine[] = [];
    codeLines.forEach((cl, idx) => {
      const safeLine = cl.replace(/\t/g, '    ');
      const wrapped = wrapTextToWidth(
        safeLine || ' ',
        Math.max(120, geometry.printableWidthPx - 28),
        avgCharWidthPx * 0.92,
        measureFn,
        true
      );
      wrapped.forEach((wLine, wIdx) => {
        out.push({
          blockType: 'code',
          questionId: block.questionId,
          text: wLine,
          marginMarker: idx === 0 && wIdx === 0 ? block.marginMarker : undefined,
          indentPx: 18,
          isCode: true,
          gapBeforeLines: idx === 0 && wIdx === 0 ? 1 : 0,
        });
      });
    });
    return out;
  }

  if (block.type === 'equation') {
    const wrapped = wrapTextToWidth(
      block.text,
      Math.max(120, geometry.printableWidthPx - 36),
      avgCharWidthPx,
      measureFn
    );
    return wrapped.map((lineText, idx) => ({
      blockType: 'equation',
      questionId: block.questionId,
      text: lineText,
      marginMarker: idx === 0 ? block.marginMarker : undefined,
      indentPx: 24,
      isEquation: true,
      gapBeforeLines: idx === 0 ? 1 : 0,
    }));
  }

  if (block.type === 'diagram') {
    const wrapped = wrapTextToWidth(
      block.text,
      Math.max(120, geometry.printableWidthPx - 32),
      avgCharWidthPx,
      measureFn
    );
    return wrapped.map((lineText, idx) => ({
      blockType: 'diagram',
      questionId: block.questionId,
      text: lineText,
      marginMarker: idx === 0 ? block.marginMarker : undefined,
      indentPx: 16,
      isDiagram: true,
      gapBeforeLines: idx === 0 ? 1 : 0,
    }));
  }

  if (block.type === 'table' && block.rows) {
    return block.rows.map((row, rIdx) => ({
      blockType: 'table',
      questionId: block.questionId,
      text: row.join(' | '),
      marginMarker: rIdx === 0 ? block.marginMarker : undefined,
      tableRow: row,
      isTableHeader: rIdx === 0,
      indentPx: 6,
      gapBeforeLines: rIdx === 0 ? 1 : 0,
    }));
  }

  const wrapped = wrapTextToWidth(
    block.text,
    geometry.printableWidthPx,
    avgCharWidthPx,
    measureFn
  );
  return wrapped.map((lineText, idx) => ({
    blockType: 'paragraph',
    questionId: block.questionId,
    text: lineText,
    marginMarker: idx === 0 ? block.marginMarker : undefined,
    indentPx: 0,
  }));
}

function isHeadingBlockType(type: ContentBlockType): boolean {
  return type === 'question-header' || type === 'heading' || type === 'subheading';
}

/**
 * Paginates structured blocks onto concrete pages respecting line heights,
 * orphan-heading protection, short-block integrity, clean code splits, and repeating table headers.
 */
export function paginateBlocks(
  blocks: ContentBlock[],
  geometry: PageGeometry,
  template: HandwritingTemplate,
  measureFn?: (s: string) => number
): PagePlan[] {
  // Calibrated fallback average character width from fontSize + spacing when canvas measureFn is unavailable
  const widthFactor =
    template.writingDensity === 'compact'
      ? 0.34
      : template.writingDensity === 'spacious'
      ? 0.44
      : 0.38;
  const avgCharWidthPx = Math.max(
    5.4,
    template.fontSize * widthFactor + template.characterSpacing
  );

  const prepared = blocks.map((block) => ({
    block,
    lines: buildRenderedLinesForBlock(block, geometry, avgCharWidthPx, measureFn),
  }));

  const pages: PagePlan[] = [];
  let currentLines: RenderedLine[] = [];
  let currentQIds = new Set<string>();

  const flushPage = () => {
    pages.push({
      pageNumber: pages.length + 1,
      questionIds: Array.from(currentQIds),
      lines: currentLines,
    });
    currentLines = [];
    currentQIds = new Set<string>();
  };

  const pushLine = (line: RenderedLine): boolean => {
    let didFlush = false;
    const gap = line.gapBeforeLines ?? 0;
    if (currentLines.length + gap + 1 > geometry.linesPerPage && currentLines.length > 0) {
      flushPage();
      didFlush = true;
    }
    if (currentLines.length > 0 && gap > 0) {
      for (let g = 0; g < gap; g++) {
        currentLines.push({
          blockType: 'paragraph',
          questionId: line.questionId,
          text: '',
          indentPx: 0,
        });
      }
    }
    currentQIds.add(line.questionId);
    currentLines.push(line);
    return didFlush;
  };

  for (let bIdx = 0; bIdx < prepared.length; bIdx++) {
    const { block, lines } = prepared[bIdx];

    if (block.type === 'page-break') {
      if (currentLines.length > 0) flushPage();
      continue;
    }

    if (lines.length === 0) continue;

    // 1. Orphan heading protection: keep headings/question headers with at least 1-2 lines of following content
    if (isHeadingBlockType(block.type) && currentLines.length > 0) {
      let neededLines = (lines[0].gapBeforeLines ?? 0) + lines.length;
      let lookIdx = bIdx + 1;
      let chainedHeadings = 0;
      while (
        lookIdx < prepared.length &&
        chainedHeadings < 2 &&
        isHeadingBlockType(prepared[lookIdx].block.type)
      ) {
        const nextH = prepared[lookIdx].lines;
        if (nextH.length > 0) {
          neededLines += (nextH[0].gapBeforeLines ?? 0) + nextH.length;
        }
        lookIdx++;
        chainedHeadings++;
      }

      if (lookIdx < prepared.length && prepared[lookIdx].block.type !== 'page-break') {
        const follow = prepared[lookIdx];
        if (follow.lines.length > 0) {
          const followGap = follow.lines[0].gapBeforeLines ?? 0;
          const minFollow = Math.min(
            follow.lines.length,
            follow.block.type === 'code' || follow.block.type === 'table' ? 3 : 2
          );
          neededLines += followGap + minFollow;
        }
      }

      if (
        currentLines.length + neededLines > geometry.linesPerPage &&
        neededLines <= geometry.linesPerPage
      ) {
        flushPage();
      }
    }

    // 2. Keep short paragraphs (2-3 lines) whole when only 1 line remains at bottom
    if (
      block.type === 'paragraph' &&
      currentLines.length > 0 &&
      lines.length >= 2 &&
      lines.length <= 3 &&
      geometry.linesPerPage - currentLines.length < lines.length &&
      lines.length <= geometry.linesPerPage
    ) {
      flushPage();
    }

    // 3. Code block integrity & clean statement-boundary splitting
    if (block.type === 'code') {
      const gap = currentLines.length > 0 ? lines[0].gapBeforeLines ?? 0 : 0;
      const fitsWholeOnFreshPage = lines.length <= geometry.linesPerPage;

      if (
        currentLines.length > 0 &&
        lines.length <= Math.min(10, geometry.linesPerPage - 1) &&
        fitsWholeOnFreshPage &&
        currentLines.length + gap + lines.length > geometry.linesPerPage
      ) {
        flushPage();
      } else if (
        currentLines.length > 0 &&
        geometry.linesPerPage - currentLines.length - gap < Math.min(3, lines.length)
      ) {
        flushPage();
      }

      let cursor = 0;
      while (cursor < lines.length) {
        const activeGap = currentLines.length > 0 && cursor === 0 ? lines[0].gapBeforeLines ?? 0 : 0;
        const available = geometry.linesPerPage - currentLines.length - activeGap;
        const remainingCount = lines.length - cursor;

        if (available <= 0 && currentLines.length > 0) {
          flushPage();
          continue;
        }

        if (remainingCount <= available || available <= 3) {
          const countToPush = Math.min(remainingCount, Math.max(1, available));
          for (let k = 0; k < countToPush; k++) {
            pushLine(lines[cursor++]);
          }
          if (cursor < lines.length) flushPage();
          continue;
        }

        // Look back up to 4 lines from the page bottom for a blank line or statement terminator (`}` or `;`)
        let splitCount = available;
        const minKeep = Math.max(2, available - 4);
        for (let probe = available; probe >= minKeep; probe--) {
          const candidateText = lines[cursor + probe - 1].text.trim();
          if (candidateText === '' || /[};]\s*$/.test(candidateText)) {
            splitCount = probe;
            break;
          }
        }

        for (let k = 0; k < splitCount; k++) {
          pushLine(lines[cursor++]);
        }
        if (cursor < lines.length) {
          flushPage();
        }
      }
      continue;
    }

    // 4. Table integrity & repeating header row on multi-page table split
    if (block.type === 'table') {
      const gap = currentLines.length > 0 ? lines[0].gapBeforeLines ?? 0 : 0;
      if (
        currentLines.length > 0 &&
        lines.length <= 8 &&
        lines.length <= geometry.linesPerPage &&
        currentLines.length + gap + lines.length > geometry.linesPerPage
      ) {
        flushPage();
      } else if (
        currentLines.length > 0 &&
        geometry.linesPerPage - currentLines.length - gap < Math.min(2, lines.length)
      ) {
        flushPage();
      }

      const headerTemplate = lines[0];
      for (let rIdx = 0; rIdx < lines.length; rIdx++) {
        const didFlush = pushLine(lines[rIdx]);
        if (didFlush && rIdx > 0 && headerTemplate) {
          // Insert repeating header right before the newly flushed data row
          const justPushed = currentLines.pop()!;
          currentLines.push({
            ...headerTemplate,
            gapBeforeLines: 0,
            marginMarker: undefined,
            isTableHeader: true,
          });
          if (currentLines.length + 1 <= geometry.linesPerPage) {
            currentLines.push(justPushed);
          } else {
            flushPage();
            currentLines.push(justPushed);
          }
        }
      }
      continue;
    }

    // Standard block emission
    for (const line of lines) {
      pushLine(line);
    }
  }

  if (currentLines.length > 0 || pages.length === 0) {
    flushPage();
  }

  return pages;
}

/**
 * Intelligent Page Count & Fitting Engine:
 * Evaluates whether the assignment content fits the user's target page count
 * without making text unreadably small or adding filler.
 */
export function evaluatePageFit(
  blocks: ContentBlock[],
  template: HandwritingTemplate,
  paper: PaperTemplate,
  settings: AssignmentSettings,
  measureFn?: (s: string) => number
): { result: PageFittingResult; pages: PagePlan[]; geometry: PageGeometry } {
  const baseGeometry = getPageGeometry(settings, paper, template);
  const basePages = paginateBlocks(blocks, baseGeometry, template, measureFn);
  const totalChars = blocks.reduce((sum, b) => sum + b.text.length, 0);
  const approxCharsPerPage = Math.max(
    180,
    Math.round(template.charsPerLineApprox * baseGeometry.linesPerPage * 0.85)
  );

  if (settings.pageCountMode === 'auto') {
    return {
      geometry: baseGeometry,
      pages: basePages,
      result: {
        fits: true,
        estimatedPages: basePages.length,
        targetPages: null,
        status: 'optimal',
        message: `Content flows naturally onto ${basePages.length} ${
          basePages.length === 1 ? 'page' : 'pages'
        }.`,
        suggestions: [],
        capacityCharsPerPage: approxCharsPerPage,
        totalContentChars: totalChars,
        recommendedLineSpacingMultiplier: settings.lineSpacingMultiplier,
      },
    };
  }

  const target = Math.max(1, settings.targetPageCount || 1);

  // Try gentle, readable line-spacing adjustments (0.88x .. 1.18x) for 'exact' mode
  if (settings.pageCountMode === 'exact' && basePages.length !== target) {
    const candidates = [0.95, 0.92, 0.88, 1.05, 1.1, 1.15, 1.18];
    for (const mult of candidates) {
      const testGeom = getPageGeometry(
        settings,
        paper,
        template,
        mult * template.lineSpacing
      );
      const testPages = paginateBlocks(blocks, testGeom, template, measureFn);
      if (testPages.length === target) {
        return {
          geometry: testGeom,
          pages: testPages,
          result: {
            fits: true,
            estimatedPages: testPages.length,
            targetPages: target,
            status: 'optimal',
            message: `Fitted cleanly into exact ${target} ${
              target === 1 ? 'page' : 'pages'
            } using balanced line spacing (${mult.toFixed(2)}×).`,
            suggestions: [],
            capacityCharsPerPage: approxCharsPerPage,
            totalContentChars: totalChars,
            recommendedLineSpacingMultiplier: mult,
          },
        };
      }
    }
  }

  const count = basePages.length;
  const tooLong =
    (settings.pageCountMode === 'exact' && count > target) ||
    (settings.pageCountMode === 'max' && count > target);
  const tooShort =
    (settings.pageCountMode === 'exact' && count < target) ||
    (settings.pageCountMode === 'min' && count < target);

  if (!tooLong && !tooShort) {
    return {
      geometry: baseGeometry,
      pages: basePages,
      result: {
        fits: true,
        estimatedPages: count,
        targetPages: target,
        status: 'optimal',
        message: `Fits cleanly on ${count} ${count === 1 ? 'page' : 'pages'} (target: ${
          settings.pageCountMode
        } ${target}).`,
        suggestions: [],
        capacityCharsPerPage: approxCharsPerPage,
        totalContentChars: totalChars,
        recommendedLineSpacingMultiplier: settings.lineSpacingMultiplier,
      },
    };
  }

  if (tooLong) {
    const excessRatio = count / target;
    const isImpossible = excessRatio >= 1.5;
    const suggestions = [
      `Increase target page count to ${count} pages`,
      template.writingDensity !== 'compact'
        ? `Switch to a compact handwriting style (e.g., "Compact Notes" or "Dense Exam Sheet")`
        : `Switch paper template to "College-Ruled Paper" for tighter line spacing`,
      `Shorten detailed answers by ~${Math.round(
        ((count - target) * approxCharsPerPage) / 5.5
      )} words or regenerate answers with shorter target length`,
    ];

    return {
      geometry: baseGeometry,
      pages: basePages,
      result: {
        fits: false,
        estimatedPages: count,
        targetPages: target,
        status: isImpossible ? 'impossible' : 'too-long',
        message: `Current answers require ${count} pages, exceeding your ${target}-page ${
          settings.pageCountMode === 'exact' ? 'exact limit' : 'maximum'
        }. Text was not shrunk below readable limits.`,
        suggestions,
        capacityCharsPerPage: approxCharsPerPage,
        totalContentChars: totalChars,
        recommendedLineSpacingMultiplier: settings.lineSpacingMultiplier,
      },
    };
  }

  // Too short
  const underRatio = count / target;
  const isImpossible = underRatio <= 0.55;
  const suggestions = [
    `Lower target page count to ${count} ${count === 1 ? 'page' : 'pages'}`,
    template.writingDensity !== 'spacious'
      ? `Switch to a larger handwriting style (e.g., "Broad Study" or "Bold Study") or "Wide-Ruled Paper"`
      : `Increase margins slightly or enable "Wide-Ruled Paper"`,
    `Expand answers with ~${Math.round(
      ((target - count) * approxCharsPerPage) / 5.5
    )} more words or examples (no filler content added automatically)`,
  ];

  return {
    geometry: baseGeometry,
    pages: basePages,
    result: {
      fits: false,
      estimatedPages: count,
      targetPages: target,
      status: isImpossible ? 'impossible' : 'too-short',
      message: `Current answers fill ${count} ${
        count === 1 ? 'page' : 'pages'
      }, which is shorter than your ${target}-page target.`,
      suggestions,
      capacityCharsPerPage: approxCharsPerPage,
      totalContentChars: totalChars,
      recommendedLineSpacingMultiplier: settings.lineSpacingMultiplier,
    },
  };
}
