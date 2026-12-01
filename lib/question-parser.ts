import { QuestionItem, SubQuestionItem } from './types';

/**
 * Parse a page range string like "1-3, 5" into a sorted array of 1-based page numbers.
 * Returns null when filter is "all" or empty.
 */
export function parseSourcePageRange(filter: string): number[] | null {
  const trimmed = filter.trim().toLowerCase();
  if (!trimmed || trimmed === 'all') return null;

  const pages = new Set<number>();
  const segments = trimmed.split(',').map((s) => s.trim()).filter(Boolean);

  for (const seg of segments) {
    const rangeMatch = seg.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Math.max(1, parseInt(rangeMatch[1], 10));
      const end = Math.max(start, parseInt(rangeMatch[2], 10));
      const cappedEnd = Math.min(end, start + 500);
      for (let p = start; p <= cappedEnd; p++) {
        pages.add(p);
      }
    } else if (/^\d+$/.test(seg)) {
      const p = parseInt(seg, 10);
      if (p >= 1) pages.add(p);
    }
  }

  return pages.size > 0 ? Array.from(pages).sort((a, b) => a - b) : null;
}

function extractMarks(line: string): { cleanText: string; marks?: number } {
  const marksRegex =
    /(?:\(|\[)?\s*(\d{1,3})\s*(?:marks?|pts?|points?|m)\s*(?:\)|\])?\s*$/i;
  const match = line.match(marksRegex);
  if (match) {
    const marks = parseInt(match[1], 10);
    const cleanText = line.slice(0, match.index).trim();
    return { cleanText, marks: Number.isFinite(marks) ? marks : undefined };
  }
  return { cleanText: line.trim() };
}

/**
 * Extracts structured questions and subquestions from raw assignment text.
 * Recognizes page markers (`--- Page N ---`), numbered questions (`Q1.`, `1.`, `Question 1:`),
 * and subquestions (`1(a)`, `a)`, `(i)`).
 */
export function parseQuestionsFromText(
  rawText: string,
  allowedPages?: number[] | null
): QuestionItem[] {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  let currentPage = 1;
  const questions: QuestionItem[] = [];
  let currentQuestion: QuestionItem | null = null;
  let currentSubquestion: SubQuestionItem | null = null;

  const pageMarkerRegex = /^---\s*Page\s+(\d+)\s*---$/i;
  const mainQRegex =
    /^(?:Question\s+(\d+)|Q\.?\s*(\d+)|(\d{1,2}))(?:\s*[\.\):\-]\s+|\s+)(.+)$/i;
  const subQRegex =
    /^(?:\s*)(?:(\d{1,2}\s*\([a-zA-Z0-9]+\))|\(([a-zA-Z]{1,3}|[ivxIVX]+)\)|([a-zA-Z])\)|([ivxIVX]{1,4})\))\s*(.+)$/;

  const pushCurrent = () => {
    if (!currentQuestion) return;
    if (currentSubquestion) {
      const { cleanText, marks } = extractMarks(currentSubquestion.text);
      currentSubquestion.text = cleanText;
      if (marks !== undefined && currentSubquestion.marks === undefined) {
        currentSubquestion.marks = marks;
      }
      currentQuestion.subquestions.push(currentSubquestion);
      currentSubquestion = null;
    }
    const { cleanText, marks } = extractMarks(currentQuestion.text);
    currentQuestion.text = cleanText;
    if (marks !== undefined && currentQuestion.marks === undefined) {
      currentQuestion.marks = marks;
    }
    if (
      !allowedPages ||
      allowedPages.includes(currentQuestion.sourcePage ?? 1)
    ) {
      questions.push(currentQuestion);
    }
    currentQuestion = null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const pageMatch = trimmed.match(pageMarkerRegex);
    if (pageMatch) {
      currentPage = parseInt(pageMatch[1], 10) || currentPage;
      continue;
    }

    // Check subquestion first when inside a parent question
    const subMatch = currentQuestion ? rawLine.match(subQRegex) : null;
    if (subMatch && currentQuestion) {
      if (currentSubquestion) {
        const { cleanText, marks } = extractMarks(currentSubquestion.text);
        currentSubquestion.text = cleanText;
        if (marks !== undefined && currentSubquestion.marks === undefined) {
          currentSubquestion.marks = marks;
        }
        currentQuestion.subquestions.push(currentSubquestion);
      }

      const rawLabel =
        subMatch[1] ||
        (subMatch[2] ? `${currentQuestion.number}(${subMatch[2]})` : null) ||
        (subMatch[3] ? `${currentQuestion.number}(${subMatch[3]})` : null) ||
        (subMatch[4] ? `${currentQuestion.number}(${subMatch[4]})` : null) ||
        `${currentQuestion.number}(${currentQuestion.subquestions.length + 1})`;

      currentSubquestion = {
        id: `sq-${questions.length + 1}-${currentQuestion.subquestions.length + 1}`,
        label: rawLabel.replace(/\s+/g, ''),
        text: subMatch[5].trim(),
        selected: true,
      };
      continue;
    }

    const mainMatch = trimmed.match(mainQRegex);
    if (mainMatch) {
      const qNum = mainMatch[1] || mainMatch[2] || mainMatch[3];
      const qBody = mainMatch[4];
      pushCurrent();
      currentQuestion = {
        id: `q-${questions.length + 1}`,
        number: qNum,
        text: qBody.trim(),
        sourcePage: currentPage,
        selected: true,
        subquestions: [],
      };
      continue;
    }

    // Continuation line
    if (currentSubquestion) {
      currentSubquestion.text += ' ' + trimmed;
    } else if (currentQuestion) {
      currentQuestion.text += ' ' + trimmed;
    }
  }

  pushCurrent();

  // Fallback: if no numbered questions were matched, split non-empty paragraphs
  if (questions.length === 0) {
    let page = 1;
    const paragraphs = rawText
      .replace(/\r\n/g, '\n')
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    let idx = 1;
    for (const para of paragraphs) {
      const pm = para.match(pageMarkerRegex);
      if (pm) {
        page = parseInt(pm[1], 10) || page;
        continue;
      }
      const cleanedLines = para
        .split('\n')
        .filter((l) => !pageMarkerRegex.test(l.trim()))
        .join(' ')
        .trim();
      if (!cleanedLines) continue;
      if (!allowedPages || allowedPages.includes(page)) {
        const { cleanText, marks } = extractMarks(cleanedLines);
        questions.push({
          id: `q-${idx}`,
          number: String(idx),
          text: cleanText,
          marks,
          sourcePage: page,
          selected: true,
          subquestions: [],
        });
        idx++;
      }
    }
  }

  // Ensure deterministic unique IDs based on index
  return questions.map((q, index) => ({
    ...q,
    id: `q-${index + 1}`,
    subquestions: q.subquestions.map((sq, sIndex) => ({
      ...sq,
      id: `q-${index + 1}-sq-${sIndex + 1}`,
    })),
  }));
}

export interface InferredAssignmentMetadata {
  title: string;
  subject: string;
  lengthPreset: 'short' | 'medium' | 'detailed';
}

const SUBJECT_KEYWORDS: Array<{ subject: string; patterns: RegExp }> = [
  {
    subject: 'Computer Science',
    patterns:
      /\b(algorithm|array|stack|queue|binary search|hash|polymorphism|inheritance|database|sql|tcp|udp|http|os|operating system|compiler|big-o|recursion|linked list|graph|tree|python|java|javascript|c\+\+)\b/i,
  },
  {
    subject: 'Mathematics',
    patterns:
      /\b(calculus|integral|derivative|matrix|matrices|eigenvalue|probability|theorem|differential|polynomial|trigonometry|linear algebra|logarithm|vector|limit)\b/i,
  },
  {
    subject: 'Physics',
    patterns:
      /\b(newton|thermodynamics|entropy|quantum|velocity|acceleration|momentum|electric|magnetic|optics|refraction|relativity|kinematics|ohm|voltage)\b/i,
  },
  {
    subject: 'Chemistry',
    patterns:
      /\b(molecule|atom|covalent|ionic|stoichiometry|molarity|acid|base|oxidation|reduction|hydrocarbon|periodic table|catalyst|enthalpy|polymer)\b/i,
  },
  {
    subject: 'Biology',
    patterns:
      /\b(cell|mitosis|meiosis|photosynthesis|dna|rna|enzyme|genetics|ecosystem|respiration|protein|chromosome|organism|homeostasis)\b/i,
  },
  {
    subject: 'Business',
    patterns:
      /\b(supply|demand|equilibrium|economics|marketing|accounting|balance sheet|revenue|strategy|management|inflation|gdp|finance|stakeholder)\b/i,
  },
  {
    subject: 'English',
    patterns:
      /\b(essay|metaphor|shakespeare|poetry|literature|grammar|rhetoric|narrative|prose|theme|character analysis|thesis)\b/i,
  },
];

/**
 * Automatically infers assignment title, subject, and default answer length
 * from uploaded filename, document headings, or parsed question content.
 */
export function inferAssignmentMetadata(
  rawText: string,
  fileName?: string,
  parsedQuestions?: QuestionItem[]
): InferredAssignmentMetadata {
  const textSample = rawText.slice(0, 4000);

  // 1. Detect subject
  let subject = 'General';
  for (const entry of SUBJECT_KEYWORDS) {
    if (entry.patterns.test(textSample)) {
      subject = entry.subject;
      break;
    }
  }

  // 2. Derive clean title from filename or first non-question heading or first question
  let title = '';
  if (fileName && !/^sample_/i.test(fileName)) {
    title = fileName
      .replace(/\.(pdf|docx|txt)$/i, '')
      .replace(/[_]+/g, ' ')
      .trim();
  }

  if (!title) {
    const lines = rawText
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !/^---\s*Page\s+\d+\s*---$/i.test(l));

    const firstHeading = lines.find(
      (l) =>
        l.length >= 4 &&
        l.length <= 72 &&
        !/^(?:Q\.?\s*\d+|\d+[\.\)]|Question\s+\d+)/i.test(l)
    );
    if (firstHeading) {
      title = firstHeading.replace(/^#+\s*/, '').trim();
    }
  }

  if (!title && parsedQuestions && parsedQuestions.length > 0) {
    const firstQ = parsedQuestions[0].text
      .replace(/^(explain|what is|define|describe|compare|state|write)\s+/i, '')
      .replace(/[?.!]+$/, '')
      .trim();
    const shortTopic = firstQ.split(/\s+/).slice(0, 5).join(' ');
    if (shortTopic) {
      title = `${subject === 'General' ? 'Assignment' : subject} — ${
        shortTopic.charAt(0).toUpperCase() + shortTopic.slice(1)
      }`;
    }
  }

  if (!title) {
    title =
      subject !== 'General' ? `${subject} Assignment` : 'Written Assignment';
  }

  // 3. Infer default answer length from average marks if present
  const marksList = (parsedQuestions || [])
    .map((q) => q.marks)
    .filter((m): m is number => typeof m === 'number' && m > 0);
  let lengthPreset: 'short' | 'medium' | 'detailed' = 'medium';
  if (marksList.length > 0) {
    const avg = marksList.reduce((a, b) => a + b, 0) / marksList.length;
    if (avg <= 2.5) lengthPreset = 'short';
    else if (avg >= 7) lengthPreset = 'detailed';
  }

  return { title, subject, lengthPreset };
}

export interface AiArrangedRawPayload {
  title?: unknown;
  subject?: unknown;
  lengthPreset?: unknown;
  documentContext?: unknown;
  questions?: unknown;
}

export interface ArrangedDocumentResult {
  questions: QuestionItem[];
  documentContext: string;
  title?: string;
  subject?: string;
  lengthPreset?: 'short' | 'medium' | 'detailed';
  aiArranged: boolean;
}

/**
 * Splits a multi-page extracted document into chunks respecting `--- Page N ---` boundaries
 * so long PDFs are analyzed completely without cutting off trailing pages.
 */
export function splitDocumentIntoPageChunks(
  rawText: string,
  maxChunkChars = 14000
): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChunkChars) return [normalized];

  const pageSections = normalized
    .split(/(?=^---\s*Page\s+\d+\s*---$)/m)
    .map((s) => s.trim())
    .filter(Boolean);

  if (pageSections.length <= 1) {
    // No page markers; split cleanly on paragraph boundaries
    const chunks: string[] = [];
    let current = '';
    for (const para of normalized.split(/\n{2,}/)) {
      if (current && current.length + para.length + 2 > maxChunkChars) {
        chunks.push(current.trim());
        current = para;
      } else {
        current = current ? `${current}\n\n${para}` : para;
      }
    }
    if (current.trim()) chunks.push(current.trim());
    return chunks;
  }

  const chunks: string[] = [];
  let current = '';
  for (const sec of pageSections) {
    if (current && current.length + sec.length + 2 > maxChunkChars) {
      chunks.push(current.trim());
      current = sec;
    } else {
      current = current ? `${current}\n\n${sec}` : sec;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function stripLeadingQuestionNumber(text: string): string {
  return text
    .replace(/^(?:Question\s+\d+|Q\.?\s*\d+|\(\d+\)|\d{1,2}\s*[\.\):\-])\s+/i, '')
    .trim();
}

function stripLeadingSubLabel(text: string): string {
  return text
    .replace(/^(?:\d{1,2}\s*\([a-zA-Z0-9]+\)|\([a-zA-Z0-9]+\)|[a-zA-Z0-9]+\))\s+/, '')
    .trim();
}

/**
 * Validates and normalizes JSON returned by the AI document analyzer into
 * cleanly ordered QuestionItem[] records with sequential numbering and unique IDs.
 */
export function normalizeAiArrangedResult(
  payload: AiArrangedRawPayload,
  allowedPages?: number[] | null
): ArrangedDocumentResult {
  const rawQuestions = Array.isArray(payload?.questions) ? payload.questions : [];
  const questions: QuestionItem[] = [];

  for (let i = 0; i < rawQuestions.length; i++) {
    const rawQ = rawQuestions[i] as Record<string, unknown> | null;
    if (!rawQ || typeof rawQ !== 'object') continue;

    const rawTextVal = typeof rawQ.text === 'string' ? rawQ.text.trim() : '';
    if (!rawTextVal) continue;

    const parsedMarks =
      typeof rawQ.marks === 'number' && Number.isFinite(rawQ.marks) && rawQ.marks > 0
        ? Math.min(200, Math.round(rawQ.marks))
        : undefined;

    const parsedPage =
      typeof rawQ.sourcePage === 'number' && Number.isFinite(rawQ.sourcePage) && rawQ.sourcePage >= 1
        ? Math.round(rawQ.sourcePage)
        : 1;

    if (allowedPages && !allowedPages.includes(parsedPage)) {
      continue;
    }

    const qNum = String(questions.length + 1);
    const cleanedQText = stripLeadingQuestionNumber(rawTextVal) || rawTextVal;

    const rawSubs = Array.isArray(rawQ.subquestions) ? rawQ.subquestions : [];
    const subquestions: SubQuestionItem[] = [];
    for (let s = 0; s < rawSubs.length; s++) {
      const rawSq = rawSubs[s] as Record<string, unknown> | null;
      if (!rawSq || typeof rawSq !== 'object') continue;
      const sqTextRaw = typeof rawSq.text === 'string' ? rawSq.text.trim() : '';
      if (!sqTextRaw) continue;

      const rawLabel =
        typeof rawSq.label === 'string' && rawSq.label.trim()
          ? rawSq.label.trim()
          : `${qNum}(${String.fromCharCode(97 + subquestions.length)})`;

      const normalizedLabel = /^\([a-zA-Z0-9]+\)$/.test(rawLabel)
        ? `${qNum}${rawLabel}`
        : /^[a-zA-Z0-9]+\)$/.test(rawLabel)
        ? `${qNum}(${rawLabel.replace(/\)$/, '')})`
        : rawLabel;

      const sqMarks =
        typeof rawSq.marks === 'number' && Number.isFinite(rawSq.marks) && rawSq.marks > 0
          ? Math.min(200, Math.round(rawSq.marks))
          : undefined;

      subquestions.push({
        id: `q-${questions.length + 1}-sq-${subquestions.length + 1}`,
        label: normalizedLabel,
        text: stripLeadingSubLabel(sqTextRaw) || sqTextRaw,
        marks: sqMarks,
        selected: true,
      });
    }

    questions.push({
      id: `q-${questions.length + 1}`,
      number: qNum,
      text: cleanedQText,
      marks: parsedMarks,
      sourcePage: parsedPage,
      selected: true,
      subquestions,
    });
  }

  const documentContext =
    typeof payload?.documentContext === 'string'
      ? payload.documentContext.trim().slice(0, 2500)
      : '';

  const title =
    typeof payload?.title === 'string' && payload.title.trim().length >= 3
      ? payload.title.trim().slice(0, 120)
      : undefined;

  const subject =
    typeof payload?.subject === 'string' && payload.subject.trim().length >= 2
      ? payload.subject.trim().slice(0, 60)
      : undefined;

  const lengthPreset =
    payload?.lengthPreset === 'short' ||
    payload?.lengthPreset === 'medium' ||
    payload?.lengthPreset === 'detailed'
      ? payload.lengthPreset
      : undefined;

  return {
    questions,
    documentContext,
    title,
    subject,
    lengthPreset,
    aiArranged: questions.length > 0,
  };
}


