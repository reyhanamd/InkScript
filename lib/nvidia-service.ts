import { SUPPORTED_NVIDIA_MODELS } from './templates';
import {
  buildFallbackModelChain,
  createThinkTagStreamFilter,
  isModelRetiredOrMissingError,
  stripThinkingTags,
} from './model-selection';
import {
  AiArrangedRawPayload,
  ArrangedDocumentResult,
  normalizeAiArrangedResult,
  splitDocumentIntoPageChunks,
} from './question-parser';
import {
  AnswerLengthPreset,
  AnswerStyle,
  NvidiaModel,
  QuestionItem,
} from './types';

const NVIDIA_API_BASE = 'https://integrate.api.nvidia.com/v1';

// In-memory live model catalog & health cooldown cache
let cachedLiveModels: string[] = [];
let cacheTimestamp = 0;
const MODEL_CACHE_TTL_MS = 30 * 60 * 1000;
const MODEL_COOLDOWN_MS = 5 * 60 * 1000;
const modelCooldownUntil = new Map<string, number>();
let lastHealthyModel: string | null = null;

function markModelUnhealthy(modelId: string) {
  modelCooldownUntil.set(modelId, Date.now() + MODEL_COOLDOWN_MS);
  if (lastHealthyModel === modelId) {
    lastHealthyModel = null;
  }
}

function markModelHealthy(modelId: string) {
  modelCooldownUntil.delete(modelId);
  lastHealthyModel = modelId;
}

function getActiveUnhealthySet(): Set<string> {
  const now = Date.now();
  const unhealthy = new Set<string>();
  for (const [id, until] of modelCooldownUntil.entries()) {
    if (until > now) {
      unhealthy.add(id);
    } else {
      modelCooldownUntil.delete(id);
    }
  }
  return unhealthy;
}

async function fetchLiveModelIds(
  apiKey?: string,
  forceRefresh = false
): Promise<string[]> {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedLiveModels.length > 0 &&
    now - cacheTimestamp < MODEL_CACHE_TTL_MS
  ) {
    return cachedLiveModels;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const headers: Record<string, string> = {};
    if (apiKey?.trim()) {
      headers.Authorization = `Bearer ${apiKey.trim()}`;
    }
    const res = await fetch(`${NVIDIA_API_BASE}/models`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    if (!res.ok) return cachedLiveModels;
    const data = await res.json();
    const ids: string[] = Array.isArray(data?.data)
      ? data.data
          .map((m: { id?: unknown }) => (typeof m?.id === 'string' ? m.id : ''))
          .filter(Boolean)
      : [];
    if (ids.length > 0) {
      cachedLiveModels = ids;
      cacheTimestamp = now;
    }
    return cachedLiveModels;
  } catch {
    return cachedLiveModels;
  } finally {
    clearTimeout(timer);
  }
}

function getFastInitialModelCandidates(preferredModel?: string): string[] {
  // Use already-cached live models with zero network delay; refresh silently in background if stale
  if (
    cachedLiveModels.length === 0 ||
    Date.now() - cacheTimestamp > MODEL_CACHE_TTL_MS
  ) {
    void fetchLiveModelIds(undefined, false);
  }
  const unhealthy = getActiveUnhealthySet();
  const effectivePreferred =
    lastHealthyModel && !unhealthy.has(lastHealthyModel)
      ? lastHealthyModel
      : preferredModel;
  return buildFallbackModelChain(cachedLiveModels, effectivePreferred, unhealthy);
}

export function validateApiKeyFormat(key: string): {
  valid: boolean;
  reason?: string;
} {
  const trimmed = key.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Please enter an API key.' };
  }
  if (trimmed.length < 20 || /\s/.test(trimmed)) {
    return {
      valid: false,
      reason: 'That does not look like a valid API key.',
    };
  }
  return { valid: true };
}

export function listSupportedModels(): NvidiaModel[] {
  return SUPPORTED_NVIDIA_MODELS;
}

export function isSupportedModel(modelId: string): boolean {
  return SUPPORTED_NVIDIA_MODELS.some((m) => m.id === modelId);
}

export function estimateAnswerWordTarget(
  lengthPreset: AnswerLengthPreset,
  customWordCount: number,
  marks?: number
): number {
  if (lengthPreset === 'custom' && customWordCount > 0) {
    return Math.max(25, Math.min(1500, customWordCount));
  }
  if (marks && marks > 0) {
    if (marks <= 2) return 60;
    if (marks <= 5) return 150;
    if (marks <= 10) return 300;
    return 450;
  }
  if (lengthPreset === 'short') return 75;
  if (lengthPreset === 'detailed') return 320;
  return 165;
}

export function formatAnswer(raw: string): string {
  return stripThinkingTags(raw)
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface NvidiaErrorResult {
  message: string;
  status: number;
}

function mapNvidiaHttpError(status: number, bodyText: string): NvidiaErrorResult {
  if (status === 401 || status === 403) {
    return {
      status: 401,
      message:
        'The server API key was rejected. Please verify the key in your server .env configuration.',
    };
  }
  if (status === 404 || status === 410) {
    return {
      status,
      message:
        'The AI model endpoint is temporarily unavailable. Please try again in a moment.',
    };
  }
  if (status === 429) {
    return {
      status: 429,
      message:
        'AI generation rate limit reached. Wait a few seconds and retry generating this answer.',
    };
  }
  const snippet = bodyText.slice(0, 160).trim();
  return {
    status: status >= 400 ? status : 502,
    message: snippet
      ? `AI service returned an error (${status}): ${snippet}`
      : `AI service request failed with status ${status}.`,
  };
}

/**
 * Calls chat/completions immediately with zero pre-flight latency and
 * automatically refreshes /v1/models + retries if a model returns 404/410 (retired/EOL).
 */
async function callChatCompletionWithFallback(params: {
  apiKey: string;
  preferredModel?: string;
  messages: Array<{ role: 'system' | 'user'; content: string }>;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
}): Promise<
  | { ok: true; content: string; modelUsed: string }
  | { ok: false; error: NvidiaErrorResult }
> {
  let candidates = getFastInitialModelCandidates(params.preferredModel);
  const tried = new Set<string>();
  let refreshedOnFailure = false;
  let lastError: NvidiaErrorResult = {
    status: 502,
    message: 'Could not reach AI service.',
  };

  for (let attempt = 0; attempt < 5; attempt++) {
    const nextModel = candidates.find((m) => !tried.has(m));
    if (!nextModel) break;
    tried.add(nextModel);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs);

    try {
      const response = await fetch(`${NVIDIA_API_BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.apiKey.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: nextModel,
          messages: params.messages,
          temperature: params.temperature,
          max_tokens: params.maxTokens,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        if (response.status === 401 || response.status === 403) {
          return { ok: false, error: mapNvidiaHttpError(response.status, errBody) };
        }
        markModelUnhealthy(nextModel);
        lastError = mapNvidiaHttpError(response.status, errBody);
        if (
          !refreshedOnFailure &&
          isModelRetiredOrMissingError(response.status, errBody)
        ) {
          refreshedOnFailure = true;
          const freshIds = await fetchLiveModelIds(params.apiKey, true);
          candidates = buildFallbackModelChain(
            freshIds,
            undefined,
            getActiveUnhealthySet()
          );
        }
        continue;
      }

      const data = await response.json();
      const rawText = data?.choices?.[0]?.message?.content;
      const cleaned = typeof rawText === 'string' ? formatAnswer(rawText) : '';
      if (!cleaned) {
        markModelUnhealthy(nextModel);
        lastError = {
          status: 502,
          message: 'The model returned an empty response. Trying next active model...',
        };
        continue;
      }

      markModelHealthy(nextModel);
      return { ok: true, content: rawText, modelUsed: nextModel };
    } catch (err) {
      markModelUnhealthy(nextModel);
      if (err instanceof Error && err.name === 'AbortError') {
        lastError = {
          status: 504,
          message: 'AI model took too long to respond. Please try again.',
        };
      } else {
        lastError = {
          status: 502,
          message:
            'Network error while contacting AI service. Your existing work is preserved.',
        };
      }
      if (!refreshedOnFailure) {
        refreshedOnFailure = true;
        const freshIds = await fetchLiveModelIds(params.apiKey, false);
        candidates = buildFallbackModelChain(
          freshIds,
          undefined,
          getActiveUnhealthySet()
        );
      }
      continue;
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, error: lastError };
}

export async function testNvidiaConnection(
  apiKey: string,
  modelId: string
): Promise<{ ok: boolean; message: string; latencyMs?: number }> {
  const formatCheck = validateApiKeyFormat(apiKey);
  if (!formatCheck.valid) {
    return { ok: false, message: formatCheck.reason || 'Invalid API key.' };
  }

  const started = Date.now();
  const res = await callChatCompletionWithFallback({
    apiKey,
    preferredModel: modelId || SUPPORTED_NVIDIA_MODELS[0].id,
    messages: [{ role: 'user', content: 'Reply with the single word: OK' }],
    temperature: 0,
    maxTokens: 32,
    timeoutMs: 8000,
  });

  if (!res.ok) {
    return { ok: false, message: res.error.message };
  }

  return {
    ok: true,
    message: `Connected successfully using ${res.modelUsed}.`,
    latencyMs: Date.now() - started,
  };
}

export interface GenerateAnswerParams {
  apiKey: string;
  model: string;
  question: QuestionItem;
  subject: string;
  language: string;
  lengthPreset: AnswerLengthPreset;
  customWordCount: number;
  answerStyle: AnswerStyle;
  wordBudgetOverride?: number;
  documentContext?: string;
  allQuestionsSummary?: string;
}

function buildAnswerPrompts(params: GenerateAnswerParams): {
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
} {
  const targetWords =
    params.wordBudgetOverride ??
    estimateAnswerWordTarget(
      params.lengthPreset,
      params.customWordCount,
      params.question.marks
    );

  const selectedSubs = params.question.subquestions.filter((s) => s.selected);
  const subText =
    selectedSubs.length > 0
      ? `\nSubquestions to cover:\n${selectedSubs
          .map(
            (s) =>
              `- ${s.label}: ${s.text}${s.marks ? ` (${s.marks} marks)` : ''}`
          )
          .join('\n')}`
      : '';

  const styleGuide: Record<AnswerStyle, string> = {
    simple: 'Clear, simple, student-friendly language with easy examples.',
    academic: 'Formal academic tone with precise subject terminology and headings.',
    'point-wise': 'Structured bullet points and numbered steps for crisp readability.',
    paragraph: 'Cohesive well-connected academic paragraphs.',
    mixed: 'Short clear overview paragraph followed by structured bullet points and an example.',
  };

  const systemPrompt = [
    `You are an academic subject expert in ${params.subject}.`,
    `Write a handwritten-ready assignment answer in ${params.language}.`,
    `Follow these strict rules:`,
    `1. Answer the question directly and concisely. Do NOT start with filler phrases like "Sure, here is the answer" or repeat the entire question.`,
    `2. Target length: approximately ${targetWords} words.`,
    `3. Writing style: ${styleGuide[params.answerStyle]}`,
    `4. Use clean Markdown headings (###), bullet points (-), numbered steps (1.), fenced code blocks (\`\`\`) when code is asked, and clear mathematical notation or equations ($$...$$) when math is involved.`,
    `5. If a diagram is helpful or requested, include a concise labeled box line like "[Diagram: description of labels and layout]". Never fabricate citations or statistics.`,
    `6. If shared document context or assignment-wide instructions are provided, strictly follow them (including language, case study details, formulas, or data tables).`,
  ].join('\n');

  const contextSection = params.documentContext?.trim()
    ? `Shared assignment document context & instructions:\n${params.documentContext.trim()}\n\n`
    : '';
  const overviewSection = params.allQuestionsSummary?.trim()
    ? `Other questions in this assignment (for scope awareness only — answer ONLY the target question below):\n${params.allQuestionsSummary.trim()}\n\n`
    : '';

  const userPrompt = `${contextSection}${overviewSection}Target Question ${params.question.number}${
    params.question.marks ? ` (${params.question.marks} marks)` : ''
  }: ${params.question.text}${subText}`;

  const maxTokens = Math.min(2200, Math.max(450, Math.round(targetWords * 2.5)));
  return { systemPrompt, userPrompt, maxTokens };
}

export async function generateSingleAnswer(
  params: GenerateAnswerParams
): Promise<{ ok: true; content: string } | { ok: false; error: NvidiaErrorResult }> {
  const { systemPrompt, userPrompt, maxTokens } = buildAnswerPrompts(params);

  const res = await callChatCompletionWithFallback({
    apiKey: params.apiKey,
    preferredModel: params.model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.35,
    maxTokens,
    timeoutMs: 14000,
  });

  if (!res.ok) {
    return res;
  }

  const formatted = formatAnswer(res.content);
  if (!formatted) {
    return {
      ok: false,
      error: {
        status: 502,
        message: 'The AI model returned an empty answer. Please try regenerating.',
      },
    };
  }

  return { ok: true, content: formatted };
}

async function readChunkWithTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  timeoutMs: number
): Promise<ReadableStreamReadResult<Uint8Array>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('Stream inactivity timeout');
          err.name = 'AbortError';
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Streams an answer token-by-token from NVIDIA NIM with automatic active-model
 * fallback on stalls, timeouts, 404/410, or 429/5xx, plus clean `<think>` filtering.
 */
export async function streamSingleAnswer(
  params: GenerateAnswerParams,
  onDelta: (delta: string) => void,
  externalSignal?: AbortSignal
): Promise<{ ok: true; content: string } | { ok: false; error: NvidiaErrorResult }> {
  const { systemPrompt, userPrompt, maxTokens } = buildAnswerPrompts(params);
  let candidates = getFastInitialModelCandidates(params.model);
  const tried = new Set<string>();
  let refreshedOnFailure = false;
  let lastError: NvidiaErrorResult = {
    status: 502,
    message: 'Could not reach AI service.',
  };

  for (let attempt = 0; attempt < 5; attempt++) {
    const nextModel = candidates.find((m) => !tried.has(m));
    if (!nextModel) break;
    tried.add(nextModel);

    const controller = new AbortController();
    // Initial 10s connection timeout; once streaming begins we clear and enforce 12s per-chunk timeout + 45s cap
    let connectTimer: ReturnType<typeof setTimeout> | undefined = setTimeout(
      () => controller.abort(),
      10000
    );
    const totalTimer = setTimeout(() => controller.abort(), 45000);
    const onAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onAbort, { once: true });

    let emittedAnyDelta = false;

    try {
      const response = await fetch(`${NVIDIA_API_BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.apiKey.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: nextModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.35,
          max_tokens: maxTokens,
          stream: true,
        }),
        signal: controller.signal,
      });

      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = undefined;
      }

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        if (response.status === 401 || response.status === 403) {
          return { ok: false, error: mapNvidiaHttpError(response.status, errBody) };
        }
        markModelUnhealthy(nextModel);
        lastError = mapNvidiaHttpError(response.status, errBody);
        if (
          !refreshedOnFailure &&
          isModelRetiredOrMissingError(response.status, errBody)
        ) {
          refreshedOnFailure = true;
          const freshIds = await fetchLiveModelIds(params.apiKey, true);
          candidates = buildFallbackModelChain(
            freshIds,
            undefined,
            getActiveUnhealthySet()
          );
        }
        continue;
      }

      if (!response.body) {
        markModelUnhealthy(nextModel);
        lastError = { status: 502, message: 'Empty stream from AI service.' };
        continue;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const thinkFilter = createThinkTagStreamFilter();
      let sseBuffer = '';
      let rawAccumulated = '';

      while (true) {
        const { done, value } = await readChunkWithTimeout(reader, 12000);
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });

        let newlineIdx: number;
        while ((newlineIdx = sseBuffer.indexOf('\n')) !== -1) {
          const line = sseBuffer.slice(0, newlineIdx).trim();
          sseBuffer = sseBuffer.slice(newlineIdx + 1);

          if (!line.startsWith('data:')) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr || payloadStr === '[DONE]') continue;

          try {
            const parsed = JSON.parse(payloadStr);
            const piece = parsed?.choices?.[0]?.delta?.content;
            if (typeof piece === 'string' && piece.length > 0) {
              rawAccumulated += piece;
              const cleanDelta = thinkFilter.push(piece);
              if (cleanDelta) {
                emittedAnyDelta = true;
                onDelta(cleanDelta);
              }
            }
          } catch {
            // Ignore malformed partial SSE line
          }
        }
      }

      const tail = thinkFilter.flush();
      if (tail) {
        emittedAnyDelta = true;
        onDelta(tail);
      }

      const formatted = formatAnswer(rawAccumulated);
      if (!formatted) {
        markModelUnhealthy(nextModel);
        lastError = {
          status: 502,
          message: 'The AI model returned an empty answer. Trying next active model...',
        };
        continue;
      }

      markModelHealthy(nextModel);
      return { ok: true, content: formatted };
    } catch (err) {
      if (externalSignal?.aborted) {
        return {
          ok: false,
          error: { status: 499, message: 'Generation cancelled.' },
        };
      }
      controller.abort();
      markModelUnhealthy(nextModel);
      if (emittedAnyDelta) {
        return {
          ok: false,
          error: {
            status: 504,
            message: 'Answer stream was interrupted mid-response. Please regenerate.',
          },
        };
      }
      if (err instanceof Error && err.name === 'AbortError') {
        lastError = {
          status: 504,
          message: 'AI generation timed out. Please try again.',
        };
      } else {
        lastError = {
          status: 502,
          message:
            'Network error while contacting AI service. Your existing work is preserved.',
        };
      }
      if (!refreshedOnFailure) {
        refreshedOnFailure = true;
        const freshIds = await fetchLiveModelIds(params.apiKey, false);
        candidates = buildFallbackModelChain(
          freshIds,
          undefined,
          getActiveUnhealthySet()
        );
      }
      continue;
    } finally {
      if (connectTimer) clearTimeout(connectTimer);
      clearTimeout(totalTimer);
      externalSignal?.removeEventListener('abort', onAbort);
    }
  }

  return { ok: false, error: lastError };
}

function extractJsonObject(raw: string): AiArrangedRawPayload | null {
  const cleaned = stripThinkingTags(raw)
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) return null;
  try {
    return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as AiArrangedRawPayload;
  } catch {
    return null;
  }
}

export async function analyzeAndArrangeDocument(params: {
  apiKey: string;
  model: string;
  rawText: string;
  fileName?: string;
  allowedPages?: number[] | null;
}): Promise<
  | { ok: true; result: ArrangedDocumentResult }
  | { ok: false; error: NvidiaErrorResult }
> {
  const chunks = splitDocumentIntoPageChunks(params.rawText, 14000);
  if (chunks.length === 0) {
    return {
      ok: false,
      error: { status: 400, message: 'No text found in document to analyze.' },
    };
  }

  const activeChunks = chunks.slice(0, 4);

  const systemPrompt = [
    'You are a meticulous academic document parser and assignment organizer.',
    'Your job is to inspect the ENTIRE uploaded document text carefully, check EVERY question and subquestion, fix broken line wraps or OCR spacing artifacts without changing meaning, ignore boilerplate headers/footers (e.g. "Page 1 of 3", "Student Name:", "Roll No:"), and arrange all questions in clean, logical sequential order.',
    'Return ONLY valid JSON matching this exact schema (no commentary, no markdown outside JSON):',
    '{',
    '  "title": "Clean concise assignment title",',
    '  "subject": "One of: Computer Science, Mathematics, Physics, Chemistry, Biology, Business, English, or specific subject name",',
    '  "lengthPreset": "short | medium | detailed",',
    '  "documentContext": "Concise summary of any shared instructions, reading passages, datasets, code snippets, or exam rules from the document that apply across questions (empty string if none)",',
    '  "questions": [',
    '    {',
    '      "number": "1",',
    '      "text": "Complete question text (preserving equations, code, or tables clearly, without repeating the leading number)",',
    '      "marks": 5,',
    '      "sourcePage": 1,',
    '      "subquestions": [',
    '        { "label": "1(a)", "text": "Subquestion text", "marks": 2 }',
    '      ]',
    '    }',
    '  ]',
    '}',
    'Rules:',
    '- Check ALL sections, pages, tables, and prompts so NO real assignment question is missed or skipped.',
    '- Arrange questions in clear logical/sequential order (1, 2, 3...) and attach subquestions ((a), (b), (i), etc.) to their parent question.',
    '- Do NOT put subquestions as separate top-level questions when they clearly belong under a parent prompt.',
    '- Omit "marks" or set null if not stated in the document.',
    '- Set "sourcePage" to the integer from the nearest "--- Page N ---" marker (default 1).',
  ].join('\n');

  // Analyze all document chunks concurrently for fast multi-page processing
  const chunkResults = await Promise.all(
    activeChunks.map((chunk, i) => {
      const chunkNote =
        activeChunks.length > 1 ? ` (Part ${i + 1} of ${activeChunks.length})` : '';
      const userPrompt = `File name: ${params.fileName || 'Uploaded assignment'}${chunkNote}\n\nExtracted document content:\n"""\n${chunk}\n"""`;

      return callChatCompletionWithFallback({
        apiKey: params.apiKey,
        preferredModel: params.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.1,
        maxTokens: 3200,
        timeoutMs: 18000,
      });
    })
  );

  const mergedQuestionsRaw: Array<Record<string, unknown>> = [];
  const contextParts: string[] = [];
  let detectedTitle: unknown = undefined;
  let detectedSubject: unknown = undefined;
  let detectedLength: unknown = undefined;

  for (const res of chunkResults) {
    if (!res.ok) continue;
    const parsed = extractJsonObject(res.content);
    if (!parsed) continue;

    if (!detectedTitle && parsed.title) detectedTitle = parsed.title;
    if (!detectedSubject && parsed.subject) detectedSubject = parsed.subject;
    if (!detectedLength && parsed.lengthPreset) detectedLength = parsed.lengthPreset;
    if (typeof parsed.documentContext === 'string' && parsed.documentContext.trim()) {
      contextParts.push(parsed.documentContext.trim());
    }
    if (Array.isArray(parsed.questions)) {
      for (const q of parsed.questions) {
        if (q && typeof q === 'object') {
          mergedQuestionsRaw.push(q as Record<string, unknown>);
        }
      }
    }
  }

  if (mergedQuestionsRaw.length === 0) {
    const firstError = chunkResults.find((r) => !r.ok);
    if (firstError && !firstError.ok) {
      return firstError;
    }
    return {
      ok: false,
      error: {
        status: 422,
        message: 'AI could not structure questions from the extracted text.',
      },
    };
  }

  const normalized = normalizeAiArrangedResult(
    {
      title: detectedTitle,
      subject: detectedSubject,
      lengthPreset: detectedLength,
      documentContext: contextParts.join('\n').trim(),
      questions: mergedQuestionsRaw,
    },
    params.allowedPages
  );

  if (normalized.questions.length === 0) {
    return {
      ok: false,
      error: {
        status: 422,
        message: 'AI could not structure questions from the extracted text.',
      },
    };
  }

  return { ok: true, result: normalized };
}
