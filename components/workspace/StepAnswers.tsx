'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  RefreshCw,
  Trash2,
  Edit3,
  Check,
  AlertCircle,
  Loader2,
  Square,
} from 'lucide-react';
import ConfirmDialog from '@/components/ConfirmDialog';
import {
  AnswerItem,
  AnswerLengthPreset,
  AnswerStyle,
  AssignmentSettings,
  QuestionItem,
} from '@/lib/types';
import {
  LANGUAGE_OPTIONS,
  SAMPLE_PREWRITTEN_ANSWERS,
  SUBJECT_OPTIONS,
} from '@/lib/templates';

interface StepAnswersProps {
  questions: QuestionItem[];
  answers: Record<string, AnswerItem>;
  settings: AssignmentSettings;
  documentContext?: string;
  onSettingsChange: (next: AssignmentSettings) => void;
  onAnswersChange: (next: Record<string, AnswerItem>) => void;
  onBack: () => void;
  onContinue: () => void;
}

export default function StepAnswers({
  questions,
  answers,
  settings,
  documentContext,
  onSettingsChange,
  onAnswersChange,
  onBack,
  onContinue,
}: StepAnswersProps) {
  const [generatingAll, setGeneratingAll] = useState(false);
  const [activeGeneratingIds, setActiveGeneratingIds] = useState<
    Record<string, boolean>
  >({});
  const [streamingDrafts, setStreamingDrafts] = useState<
    Record<string, string>
  >({});
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [pendingDeleteQ, setPendingDeleteQ] = useState<QuestionItem | null>(
    null
  );

  const answersRef = useRef(answers);
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const batchAbortRef = useRef<AbortController | null>(null);

  const selectedQuestions = questions.filter((q) => {
    if (q.subquestions.length > 0) {
      return q.selected || q.subquestions.some((sq) => sq.selected);
    }
    return q.selected;
  });

  const countWords = (text: string) =>
    text.trim() ? text.trim().split(/\s+/).length : 0;

  const estimatePagesForAnswer = (words: number) =>
    Math.max(0.1, Number((words / 230).toFixed(1)));

  const commitAnswer = (
    questionId: string,
    content: string,
    editedByUser: boolean
  ) => {
    const words = countWords(content);
    const nextAnswers: Record<string, AnswerItem> = {
      ...answersRef.current,
      [questionId]: {
        questionId,
        content,
        wordCount: words,
        estimatedPages: estimatePagesForAnswer(words),
        editedByUser,
        generatedAt: new Date().toISOString(),
      },
    };
    answersRef.current = nextAnswers;
    onAnswersChange(nextAnswers);
  };

  const confirmDeleteAnswer = () => {
    if (!pendingDeleteQ) return;
    const copy = { ...answersRef.current };
    delete copy[pendingDeleteQ.id];
    answersRef.current = copy;
    onAnswersChange(copy);
    setPendingDeleteQ(null);
  };

  const buildQuestionsSummary = (currentId: string) =>
    questions
      .filter((item) => item.id !== currentId)
      .slice(0, 12)
      .map((item) => `Q${item.number}: ${item.text.slice(0, 120)}`)
      .join('\n');

  const streamQuestionAnswer = async (
    q: QuestionItem,
    signal?: AbortSignal
  ): Promise<{ ok: boolean; error?: string }> => {
    setActiveGeneratingIds((prev) => ({ ...prev, [q.id]: true }));
    setStreamingDrafts((prev) => ({ ...prev, [q.id]: '' }));

    let pendingRaf: number | null = null;
    let bufferedText = '';

    const scheduleDraftFlush = () => {
      if (pendingRaf !== null) return;
      pendingRaf = requestAnimationFrame(() => {
        pendingRaf = null;
        const snapshot = bufferedText;
        setStreamingDrafts((prev) =>
          prev[q.id] === snapshot ? prev : { ...prev, [q.id]: snapshot }
        );
      });
    };

    try {
      const activeSubject =
        settings.subject === 'Custom'
          ? settings.customSubject || 'General'
          : settings.subject;

      const res = await fetch('/api/nvidia/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          subject: activeSubject,
          language: settings.language,
          lengthPreset: settings.lengthPreset,
          customWordCount: settings.customWordCount,
          answerStyle: settings.answerStyle,
          documentContext,
          allQuestionsSummary: buildQuestionsSummary(q.id),
          stream: true,
        }),
        signal,
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || contentType.includes('application/json')) {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return {
            ok: false,
            error:
              data?.error ||
              'Could not generate answer. Your existing answers remain safe.',
          };
        }
        if (typeof data?.content === 'string') {
          commitAnswer(q.id, data.content, false);
          return { ok: true };
        }
        return { ok: false, error: 'Received unexpected empty response.' };
      }

      if (!res.body) {
        return { ok: false, error: 'Empty stream returned from server.' };
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';
      let finalContent = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });

        let nlIdx: number;
        while ((nlIdx = sseBuffer.indexOf('\n')) !== -1) {
          const line = sseBuffer.slice(0, nlIdx).trim();
          sseBuffer = sseBuffer.slice(nlIdx + 1);
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;

          try {
            const evt = JSON.parse(jsonStr);
            if (evt.error) {
              return { ok: false, error: String(evt.error) };
            }
            if (typeof evt.delta === 'string' && evt.delta.length > 0) {
              bufferedText += evt.delta;
              scheduleDraftFlush();
            }
            if (evt.done && typeof evt.content === 'string') {
              finalContent = evt.content;
            }
          } catch {
            // Ignore malformed SSE chunk
          }
        }
      }

      const committed = (finalContent || bufferedText).trim();
      if (!committed) {
        return { ok: false, error: 'Model returned an empty answer.' };
      }

      commitAnswer(q.id, committed, false);
      return { ok: true };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { ok: false, error: 'ABORTED' };
      }
      return {
        ok: false,
        error:
          'Network error while generating answer. Your existing work has not been modified.',
      };
    } finally {
      if (pendingRaf !== null) cancelAnimationFrame(pendingRaf);
      setActiveGeneratingIds((prev) => {
        const copy = { ...prev };
        delete copy[q.id];
        return copy;
      });
      setStreamingDrafts((prev) => {
        const copy = { ...prev };
        delete copy[q.id];
        return copy;
      });
    }
  };

  const generateForQuestion = async (q: QuestionItem): Promise<boolean> => {
    setErrorBanner(null);
    const result = await streamQuestionAnswer(q);
    if (!result.ok && result.error && result.error !== 'ABORTED') {
      setErrorBanner(result.error);
    }
    return result.ok;
  };

  const handleStopBatch = () => {
    batchAbortRef.current?.abort();
  };

  const handleGenerateAll = async () => {
    if (selectedQuestions.length === 0) return;
    setErrorBanner(null);
    setGeneratingAll(true);
    setBatchProgress({ done: 0, total: selectedQuestions.length });

    const controller = new AbortController();
    batchAbortRef.current = controller;

    let nextIndex = 0;
    let completed = 0;
    let fatalError: string | null = null;
    const concurrency = Math.min(3, selectedQuestions.length);

    const runWorker = async () => {
      while (!controller.signal.aborted) {
        const currentIdx = nextIndex++;
        if (currentIdx >= selectedQuestions.length) break;
        const q = selectedQuestions[currentIdx];

        const res = await streamQuestionAnswer(q, controller.signal);
        if (!res.ok) {
          if (res.error && res.error !== 'ABORTED' && !fatalError) {
            fatalError = res.error;
            controller.abort();
          }
          break;
        }
        completed++;
        setBatchProgress({ done: completed, total: selectedQuestions.length });
      }
    };

    try {
      await Promise.all(Array.from({ length: concurrency }, () => runWorker()));
      if (fatalError) {
        setErrorBanner(fatalError);
      }
    } finally {
      batchAbortRef.current = null;
      setGeneratingAll(false);
      setBatchProgress(null);
    }
  };

  const canFillSampleNotes = selectedQuestions.some(
    (q) => SAMPLE_PREWRITTEN_ANSWERS[q.id]
  );

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      {/* Main 70% Open Document-Style Answer Editor (no card boxes) */}
      <div className="space-y-4 lg:col-span-8">
        <div>
          <h2 className="text-lg font-semibold text-[#172033]">
            Answer editor
          </h2>
          <p className="text-xs text-[#64748B]">
            Generate answers automatically or edit any answer manually. Supports
            headings (###), bullets (-), equations ($$...$$), and code blocks.
          </p>
        </div>

        {errorBanner && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg bg-red-50 p-3.5 text-sm text-[#DC2626]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorBanner}</span>
          </div>
        )}

        <div className="divide-y divide-[#E2E8F0] border-t border-[#E2E8F0]">
          {selectedQuestions.map((q) => {
            const ans = answers[q.id];
            const streamingText = streamingDrafts[q.id];
            const isBusy = Boolean(activeGeneratingIds[q.id]);
            const isStreaming = isBusy && streamingText !== undefined;
            const isEditing = !isStreaming && (editingId === q.id || !ans?.content);
            return (
              <article key={q.id} className="py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                      <span className="font-semibold text-[#4F46E5]">
                        Question {q.number}
                      </span>
                      {q.marks ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{q.marks} marks</span>
                        </>
                      ) : null}
                      {isBusy ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-medium text-[#4F46E5]">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span>{streamingText ? 'Writing...' : 'Starting...'}</span>
                          </span>
                        </>
                      ) : ans ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {ans.wordCount} words
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            ~{ans.estimatedPages} pages
                          </span>
                          {ans.editedByUser && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Edited</span>
                            </>
                          )}
                        </>
                      ) : null}
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-[#172033]">
                      {q.text}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      disabled={isBusy || generatingAll}
                      onClick={() => generateForQuestion(q)}
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#4F46E5] hover:bg-indigo-50/70 disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      <span>{ans ? 'Regenerate' : 'Generate'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setEditingId(editingId === q.id ? null : q.id)
                      }
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033] disabled:opacity-40"
                    >
                      {isEditing ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                          <span className="text-[#16A34A]">Done</span>
                        </>
                      ) : (
                        <>
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </>
                      )}
                    </button>

                    {ans && !isBusy && (
                      <button
                        type="button"
                        aria-label={`Delete answer for Question ${q.number}`}
                        onClick={() => setPendingDeleteQ(q)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#DC2626] hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-3">
                  {isStreaming ? (
                    <div className="whitespace-pre-wrap rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/70 p-3 text-sm leading-relaxed text-[#172033]">
                      {streamingText || 'Preparing answer...'}
                      <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-[#4F46E5] align-middle" />
                    </div>
                  ) : isEditing ? (
                    <textarea
                      rows={6}
                      value={ans?.content || ''}
                      onChange={(e) =>
                        commitAnswer(q.id, e.target.value, true)
                      }
                      aria-label={`Answer text for Question ${q.number}`}
                      placeholder="Click Generate to create an AI answer, or write/paste your answer directly here..."
                      className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm leading-relaxed text-[#172033] placeholder:text-[#94A3B8] focus:border-[#4F46E5] focus:bg-white focus:outline-none"
                    />
                  ) : (
                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-[#172033]">
                      {ans.content}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Right 30% Open Generation Settings Column (auto AI model, zero API key or provider UI) */}
      <aside className="space-y-5 border-t border-[#E2E8F0] pt-6 lg:col-span-4 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0">
        <div className="space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#172033]">
              Answer generation settings
            </h3>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Optimal AI model and assignment details are applied automatically.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="ws-subject-select"
                className="block text-xs font-medium text-[#64748B]"
              >
                Subject
              </label>
              <select
                id="ws-subject-select"
                value={
                  SUBJECT_OPTIONS.includes(settings.subject)
                    ? settings.subject
                    : 'Custom'
                }
                onChange={(e) =>
                  onSettingsChange({ ...settings, subject: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#172033] focus:border-[#4F46E5] focus:outline-none"
              >
                {SUBJECT_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="ws-lang-select"
                className="block text-xs font-medium text-[#64748B]"
              >
                Language
              </label>
              <select
                id="ws-lang-select"
                value={settings.language}
                onChange={(e) =>
                  onSettingsChange({ ...settings, language: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#172033] focus:border-[#4F46E5] focus:outline-none"
              >
                {LANGUAGE_OPTIONS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {(settings.subject === 'Custom' ||
            !SUBJECT_OPTIONS.includes(settings.subject)) && (
            <div>
              <label
                htmlFor="ws-custom-subject"
                className="block text-xs font-medium text-[#64748B]"
              >
                Custom subject name
              </label>
              <input
                id="ws-custom-subject"
                type="text"
                value={
                  settings.subject === 'Custom'
                    ? settings.customSubject || ''
                    : settings.subject
                }
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    subject: 'Custom',
                    customSubject: e.target.value,
                  })
                }
                placeholder="e.g., Microeconomics"
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#172033] focus:border-[#4F46E5] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="ws-length-select"
              className="block text-xs font-medium text-[#64748B]"
            >
              Answer length
            </label>
            <select
              id="ws-length-select"
              value={settings.lengthPreset}
              onChange={(e) =>
                onSettingsChange({
                  ...settings,
                  lengthPreset: e.target.value as AnswerLengthPreset,
                })
              }
              className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#172033] focus:border-[#4F46E5] focus:outline-none"
            >
              <option value="short">Short (~75 words)</option>
              <option value="medium">Medium (~165 words)</option>
              <option value="detailed">Detailed (~320 words)</option>
              <option value="custom">Custom word count</option>
            </select>
            {settings.lengthPreset === 'custom' && (
              <input
                type="number"
                min={30}
                max={1200}
                value={settings.customWordCount}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    customWordCount: parseInt(e.target.value, 10) || 150,
                  })
                }
                aria-label="Custom word count"
                className="mt-2 w-full rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#172033] tabular-nums"
              />
            )}
            <p className="mt-1.5 text-[11px] leading-normal text-[#64748B]">
              Marks guide: 1–2m short · 3–5m key points · 6–10m detailed · 10+m
              comprehensive.
            </p>
          </div>

          <div>
            <label
              htmlFor="ws-style-select"
              className="block text-xs font-medium text-[#64748B]"
            >
              Answer style
            </label>
            <select
              id="ws-style-select"
              value={settings.answerStyle}
              onChange={(e) =>
                onSettingsChange({
                  ...settings,
                  answerStyle: e.target.value as AnswerStyle,
                })
              }
              className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#172033] focus:border-[#4F46E5] focus:outline-none"
            >
              <option value="simple">Simple student-friendly</option>
              <option value="academic">Academic</option>
              <option value="point-wise">Point-wise</option>
              <option value="paragraph">Paragraph-based</option>
              <option value="mixed">Mixed format</option>
            </select>
          </div>

          {generatingAll ? (
            <div className="flex items-center gap-2">
              <div className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-indigo-50 px-3 py-2.5 text-sm font-medium text-[#4F46E5]">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span className="tabular-nums">
                  Generating ({batchProgress?.done ?? 0}/
                  {batchProgress?.total ?? selectedQuestions.length})...
                </span>
              </div>
              <button
                type="button"
                onClick={handleStopBatch}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm font-medium text-[#DC2626] hover:bg-red-50"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Stop</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleGenerateAll}
              disabled={selectedQuestions.length === 0}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-50 px-4 py-2.5 text-sm font-medium text-[#4F46E5] hover:bg-indigo-100/80 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Generate All Answers</span>
            </button>
          )}

          {canFillSampleNotes && (
            <button
              type="button"
              onClick={() => {
                const filled = { ...answers };
                selectedQuestions.forEach((q) => {
                  if (SAMPLE_PREWRITTEN_ANSWERS[q.id]) {
                    const txt = SAMPLE_PREWRITTEN_ANSWERS[q.id];
                    const wc = countWords(txt);
                    filled[q.id] = {
                      questionId: q.id,
                      content: txt,
                      wordCount: wc,
                      estimatedPages: estimatePagesForAnswer(wc),
                      editedByUser: false,
                      generatedAt: new Date().toISOString(),
                    };
                  }
                });
                onAnswersChange(filled);
              }}
              className="w-full py-1 text-center text-xs font-medium text-[#64748B] hover:text-[#4F46E5] hover:underline"
            >
              Fill sample assignment answers
            </button>
          )}
        </div>

        <div className="border-t border-[#E2E8F0] pt-5 space-y-2">
          <button
            type="button"
            onClick={onContinue}
            className="w-full rounded-lg bg-[#4F46E5] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4338CA]"
          >
            Continue to Handwriting
          </button>
          <button
            type="button"
            onClick={onBack}
            className="w-full rounded-lg px-4 py-2 text-sm font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]"
          >
            Back to Questions
          </button>
        </div>
      </aside>

      <ConfirmDialog
        open={Boolean(pendingDeleteQ)}
        title={`Delete answer for Question ${pendingDeleteQ?.number || ''}?`}
        description="This deletes the written or generated answer for this question. You can regenerate or rewrite it afterward."
        confirmLabel="Delete answer"
        onCancel={() => setPendingDeleteQ(null)}
        onConfirm={confirmDeleteAnswer}
      />
    </div>
  );
}
