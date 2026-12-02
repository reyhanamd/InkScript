import {
  ContentBlock,
  parseStructuredAnswer,
} from './page-fitting';
import { stripThinkingTags } from './model-selection';
import { HandwritingFormattingPreset } from './types';

export const SAMPLE_HANDWRITTEN_OCR_TEXT = `--- Uploaded Page 1 ---
Topic: Database Management Systems — Normalization
Date: 18/11/2026

Q1. What is database normalization and why is it needed?
Ans. Database normalization is the systematic process of organizing relational tables to eliminate data redundancy and prevent insertion, update, and deletion anomalies.

### Objectives of Normalization
- Remove duplicate columns and repeated groups from tables
- Ensure every non-key attribute depends solely on the primary key
- Improve data integrity and simplify future schema maintenance

### Key Normal Forms
1. First Normal Form (1NF): Every column holds atomic values with no repeating groups.
2. Second Normal Form (2NF): Must be in 1NF and every non-key column depends fully on the whole primary key.
3. Third Normal Form (3NF): Must be in 2NF with no transitive dependencies between non-key attributes.

Q2. Explain ACID properties in database transactions.
Ans. ACID stands for Atomicity, Consistency, Isolation, and Durability.
- Atomicity: A transaction executes completely or rolls back entirely.
- Consistency: Every committed transaction moves the database from one valid state to another.
- Isolation: Concurrent transactions execute without interfering with intermediate states.
- Durability: Committed updates persist permanently even after power loss or crashes.`;

export function normalizeRestyledMarkdown(raw: string): string {
  let cleaned = stripThinkingTags(raw)
    .replace(/\r\n/g, '\n')
    .replace(/^```(?:markdown|md|text)?\s*\n?/i, '')
    .replace(/\n?```\s*$/i, '')
    .trim();

  // Strip common page scan headers/footers like "--- Page 1 ---" or "Page 1 of 4"
  cleaned = cleaned
    .replace(/^\s*-{2,}\s*(?:Uploaded\s+)?Page\s+\d+\s*-{2,}\s*$/gim, '')
    .replace(/^\s*Page\s+\d+(?:\s+of\s+\d+)?\s*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return cleaned;
}

export function extractHeaderMetadataFromNotes(text: string): {
  title: string;
  date: string;
  bodyText: string;
} {
  const normalized = normalizeRestyledMarkdown(text);
  const lines = normalized.split('\n');
  let title = '';
  let date = '';
  const keptLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (i < 6) {
      const topicMatch = trimmed.match(/^(?:Topic|Subject|Title|Assignment)\s*[:\-]\s*(.+)$/i);
      if (topicMatch && !title) {
        title = topicMatch[1].trim();
        continue;
      }
      const dateMatch = trimmed.match(/^Date\s*[:\-]\s*(.+)$/i);
      if (dateMatch && !date) {
        date = dateMatch[1].trim();
        continue;
      }
    }
    keptLines.push(lines[i]);
  }

  return {
    title: title || 'Restyled Handwritten Assignment',
    date,
    bodyText: keptLines.join('\n').replace(/^\n+/, '').trim(),
  };
}

function extractLeadTitlePrefix(text: string): string | undefined {
  const dashIdx = text.indexOf(' - ');
  const enDashIdx = text.indexOf(' — ');
  const colonIdx = text.indexOf(': ');
  const candidates = [dashIdx, enDashIdx, colonIdx].filter((i) => i > 2 && i <= 42);
  if (candidates.length === 0) return undefined;
  const cut = Math.min(...candidates);
  return text.slice(0, cut).trim();
}

/**
 * Converts clean handwritten transcript text (containing optional Q1./1) prompts,
 * Ans. markers, headings, lists, equations, code blocks, and page breaks)
 * directly into ContentBlocks for handwriting pagination & canvas rendering.
 */
export function buildRestyledDocumentBlocks(
  rawNotes: string,
  formatting?: Partial<HandwritingFormattingPreset>
): ContentBlock[] {
  const normalized = normalizeRestyledMarkdown(rawNotes);
  if (!normalized) return [];

  const placement = formatting?.questionNumberPlacement ?? 'inline';
  const qStyle = formatting?.questionNumberStyle ?? 'Q1.';
  const includeAns = formatting?.includeAnswerLabel ?? false;
  const highlightMode = formatting?.highlightHeadings ?? 'none';
  const useCircled = formatting?.circledNumbers ?? false;
  const underlineTitles = formatting?.underlinedHeadingTitles ?? false;

  const lines = normalized.split('\n');
  const blocks: ContentBlock[] = [];
  let buffer: string[] = [];
  let currentQuestionId = 'restyle-1';
  let qCounter = 0;
  let attachAnsOnNext = false;
  let inCodeFence = false;

  const flushAnswerBuffer = () => {
    const chunk = buffer.join('\n').trim();
    buffer = [];
    if (!chunk) return;

    const parsed = parseStructuredAnswer(currentQuestionId, chunk);
    let attached = false;
    for (const blk of parsed) {
      if (attachAnsOnNext && !attached && includeAns && blk.type !== 'page-break') {
        blk.marginMarker = 'Ans.';
        attached = true;
      }
      if (
        highlightMode === 'cyan' &&
        (blk.type === 'heading' || blk.type === 'subheading')
      ) {
        blk.highlightColor = 'cyan';
      }
      if (useCircled && blk.type === 'numbered') {
        blk.isCircledNumber = true;
        if (blk.marker) blk.marker = blk.marker.replace(/\.$/, '');
      }
      if (underlineTitles && blk.type === 'numbered' && !blk.underlinePrefix) {
        blk.underlinePrefix = extractLeadTitlePrefix(blk.text);
      }
      blocks.push(blk);
    }
    attachAnsOnNext = false;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      buffer.push(line);
      continue;
    }

    if (!inCodeFence) {
      const qMatch = trimmed.match(
        /^(?:Q(?:uestion)?\s*\.?\s*(\d{1,2})|(\d{1,2})\s*\))\s*[:.\-]?\s+(.+)$/i
      );
      if (qMatch) {
        flushAnswerBuffer();
        qCounter += 1;
        const num = qMatch[1] || qMatch[2] || String(qCounter);
        const promptText = qMatch[3].trim();
        currentQuestionId = `restyle-${num}-${qCounter}`;
        const qLabel = qStyle === '1)' ? `${num})` : `Q${num}.`;
        blocks.push({
          type: 'question-header',
          questionId: currentQuestionId,
          marginMarker: placement === 'margin' ? qLabel : undefined,
          text:
            placement === 'margin'
              ? promptText
              : `${qLabel} ${promptText}`,
        });
        attachAnsOnNext = true;
        continue;
      }

      const ansPrefix = trimmed.match(/^Ans(?:wer)?\.?\s*[:\-]?\s*(.*)$/i);
      if (ansPrefix) {
        attachAnsOnNext = true;
        if (ansPrefix[1]?.trim()) {
          buffer.push(ansPrefix[1].trim());
        }
        continue;
      }
    }

    buffer.push(line);
  }

  flushAnswerBuffer();
  return blocks;
}
