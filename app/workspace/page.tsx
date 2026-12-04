'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'motion/react';
import { Save, CheckCircle2 } from 'lucide-react';
import TopNav from '@/components/TopNav';
import Footer from '@/components/Footer';
import StepUpload from '@/components/workspace/StepUpload';
import StepQuestions from '@/components/workspace/StepQuestions';
import StepAnswers from '@/components/workspace/StepAnswers';
import StepHandwriting from '@/components/workspace/StepHandwriting';
import StepPreview from '@/components/workspace/StepPreview';
import {
  AnswerItem,
  AssignmentRecord,
  AssignmentSettings,
  QuestionItem,
} from '@/lib/types';
import {
  createBlankAssignment,
  getActiveAssignmentId,
  getAssignmentById,
  loadUserPreferences,
  saveAssignmentRecord,
} from '@/lib/storage';
import {
  getHandwritingTemplate,
  getPaperTemplate,
  SAMPLE_ASSIGNMENT_TEXT,
  SAMPLE_PREWRITTEN_ANSWERS,
} from '@/lib/templates';
import {
  parseQuestionsFromText,
  parseSourcePageRange,
} from '@/lib/question-parser';
import { buildAssignmentBlocks, evaluatePageFit } from '@/lib/page-fitting';
import {
  createCanvasTextMeasurer,
  ensureTemplateFontLoaded,
} from '@/lib/handwriting-renderer';
import { resolveFormattingPreset } from '@/lib/handwriting-analysis';
import { resolveClonedTemplates } from '@/lib/handwriting-clone';

const WORKSPACE_STEPS = [
  { id: 1, label: 'Upload' },
  { id: 2, label: 'Questions' },
  { id: 3, label: 'Answers' },
  { id: 4, label: 'Handwriting' },
  { id: 5, label: 'Preview & Export' },
] as const;

function WorkspaceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const skipNextReloadRef = useRef(false);
  const [step, setStep] = useState<number>(1);
  const [assignment, setAssignment] = useState<AssignmentRecord | null>(null);
  const [docSize, setDocSize] = useState<number | undefined>(undefined);
  const [saveBadge, setSaveBadge] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [fontReadyTick, setFontReadyTick] = useState(0);

  // Initialize or resume assignment from URL params / localStorage
  useEffect(() => {
    if (skipNextReloadRef.current) {
      skipNextReloadRef.current = false;
      return;
    }
    let active = true;
    const idParam = searchParams.get('id');
    const styleParam = searchParams.get('style');
    const isNew = searchParams.get('new') === '1';
    const autostart = searchParams.get('autostart') === '1';
    const prefs = loadUserPreferences();

    let loaded: AssignmentRecord | null = null;
    if (idParam) {
      loaded = getAssignmentById(idParam);
    } else if (!isNew && !styleParam && !autostart) {
      const activeId = getActiveAssignmentId();
      if (activeId) {
        loaded = getAssignmentById(activeId);
      }
    }

    let nextStep = 1;
    if (!loaded) {
      loaded = createBlankAssignment(prefs, styleParam || undefined);
      if (autostart) {
        const sampleQuestions = parseQuestionsFromText(SAMPLE_ASSIGNMENT_TEXT);
        const sampleAnswers: Record<string, AnswerItem> = {};
        sampleQuestions.forEach((q) => {
          const text = SAMPLE_PREWRITTEN_ANSWERS[q.id];
          if (text) {
            const wc = text.trim().split(/\s+/).length;
            sampleAnswers[q.id] = {
              questionId: q.id,
              content: text,
              wordCount: wc,
              estimatedPages: Math.max(0.1, Number((wc / 230).toFixed(1))),
              editedByUser: false,
              generatedAt: new Date().toISOString(),
            };
          }
        });
        loaded = {
          ...loaded,
          title: 'Data Structures — Assignment 1',
          subject: 'Computer Science',
          sourceDocumentName: 'Sample_DSA_Assignment.txt',
          sourceDocumentType: 'TXT',
          sourcePagesCount: 1,
          rawExtractedText: SAMPLE_ASSIGNMENT_TEXT,
          questions: sampleQuestions,
          answers: sampleAnswers,
          status: 'ready',
        };
        nextStep = 4;
      } else if (styleParam) {
        loaded.settings.handwritingTemplateId = styleParam;
      }
    } else if (styleParam) {
      loaded = {
        ...loaded,
        settings: {
          ...loaded.settings,
          handwritingTemplateId: styleParam,
        },
      };
    }

    const finalLoaded = loaded;
    Promise.resolve().then(() => {
      if (!active) return;
      if (nextStep !== 1) setStep(nextStep);
      setAssignment(finalLoaded);
    });
    return () => {
      active = false;
    };
  }, [searchParams]);

  // Ensure active handwriting font is loaded so line wrapping matches canvas glyph width pixel-for-pixel
  const activeTemplateId = assignment?.settings.handwritingTemplateId;
  useEffect(() => {
    if (!activeTemplateId) return;
    let active = true;
    const tpl = getHandwritingTemplate(activeTemplateId);
    ensureTemplateFontLoaded(tpl).then(() => {
      if (active) setFontReadyTick((t) => t + 1);
    });
    return () => {
      active = false;
    };
  }, [activeTemplateId]);

  // Live page-fitting & pagination calculation
  const layoutEvaluation = useMemo(() => {
    if (!assignment) return null;
    void fontReadyTick;
    const baseTemplate = getHandwritingTemplate(
      assignment.settings.handwritingTemplateId
    );
    const basePaper = getPaperTemplate(assignment.settings.paperTemplateId);
    const resolvedClone = resolveClonedTemplates(
      baseTemplate,
      basePaper,
      assignment.settings
    );
    const formatting = resolveFormattingPreset(
      resolvedClone.template,
      assignment.settings
    );
    const blocks = buildAssignmentBlocks(
      assignment.questions,
      assignment.answers,
      formatting
    );
    const measureFn = createCanvasTextMeasurer(
      resolvedClone.template,
      assignment.settings
    );
    return evaluatePageFit(
      blocks,
      resolvedClone.template,
      resolvedClone.paper,
      assignment.settings,
      measureFn
    );
  }, [assignment, fontReadyTick]);

  // Debounced persistence to localStorage so typing & real-time sliders stay lag-free
  useEffect(() => {
    if (!assignment) return;
    if (
      assignment.questions.length > 0 ||
      assignment.title !== 'Untitled Assignment'
    ) {
      const estPages = layoutEvaluation?.pages.length || 1;
      const answeredCount = Object.keys(assignment.answers).length;
      const status: AssignmentRecord['status'] =
        answeredCount > 0 ? 'ready' : 'draft';
      const payload: AssignmentRecord = {
        ...assignment,
        estimatedPages: estPages,
        status,
      };
      const timer = setTimeout(() => {
        saveAssignmentRecord(payload);
      }, 280);
      return () => {
        clearTimeout(timer);
      };
    }
  }, [assignment, layoutEvaluation?.pages.length]);

  useEffect(() => {
    if (!assignment) return;
    const cleanTitle = assignment.title?.trim();
    document.title =
      cleanTitle && cleanTitle !== 'Untitled Assignment'
        ? `${cleanTitle} | InkScript`
        : 'Assignment Workspace | InkScript';
  }, [assignment]);

  if (!assignment || !layoutEvaluation) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-12 text-sm text-[#64748B]">
        Loading workspace...
      </div>
    );
  }

  const updateAssignment = (patch: Partial<AssignmentRecord>) => {
    setAssignment((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const updateSettings = (nextSettings: AssignmentSettings) => {
    setAssignment((prev) =>
      prev
        ? {
            ...prev,
            subject:
              nextSettings.subject === 'Custom'
                ? nextSettings.customSubject || 'Custom'
                : nextSettings.subject,
            settings: nextSettings,
          }
        : prev
    );
  };

  const handleSourcePageFilterChange = (filter: string) => {
    if (!assignment) return;
    const raw = assignment.rawExtractedText;
    if (raw) {
      const allowed = parseSourcePageRange(filter);
      const reparsed = parseQuestionsFromText(raw, allowed);
      updateAssignment({
        sourcePageFilter: filter,
        questions: reparsed.length > 0 ? reparsed : assignment.questions,
      });
    } else {
      updateAssignment({ sourcePageFilter: filter });
    }
  };

  const handleManualSave = () => {
    saveAssignmentRecord({
      ...assignment,
      estimatedPages: layoutEvaluation.pages.length,
    });
    setSaveBadge(true);
    setTimeout(() => setSaveBadge(false), 2000);
  };

  const handleGenerateNewAssignment = () => {
    if (
      assignment.questions.length > 0 ||
      assignment.title !== 'Untitled Assignment' ||
      Object.keys(assignment.answers).length > 0
    ) {
      saveAssignmentRecord({
        ...assignment,
        estimatedPages: layoutEvaluation.pages.length,
        status: Object.keys(assignment.answers).length > 0 ? 'ready' : 'draft',
      });
    }
    const prefs = loadUserPreferences();
    const fresh = createBlankAssignment(prefs);
    setDocSize(undefined);
    setAssignment(fresh);
    setStep(1);
    if (searchParams.toString() !== 'new=1') {
      skipNextReloadRef.current = true;
      router.replace('/workspace?new=1');
    }
  };

  const handleReanalyzeWithAi = async () => {
    if (!assignment?.rawExtractedText?.trim()) return;
    setReanalyzing(true);
    try {
      const res = await fetch('/api/nvidia/analyze-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: assignment.rawExtractedText,
          fileName: assignment.sourceDocumentName,
          sourcePageFilter: assignment.sourcePageFilter,
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.questions) && data.questions.length > 0) {
        updateAssignment({
          questions: data.questions,
          documentContext:
            typeof data.documentContext === 'string'
              ? data.documentContext
              : assignment.documentContext,
          aiArranged: Boolean(data.aiArranged),
        });
      }
    } catch {
      // Keep existing parsed questions cleanly if network request fails
    } finally {
      setReanalyzing(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pt-6 pb-24 sm:px-6 lg:py-8">
      {/* Workspace Header & Progress Stepper */}
      <div className="border-b border-[#E2E8F0] pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold tracking-tight text-[#172033] sm:text-2xl">
              {assignment.title || 'Untitled Assignment'}
            </h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
              <span>{assignment.subject}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {assignment.questions.filter((q) => q.selected).length}{' '}
                questions selected
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Est. {layoutEvaluation.pages.length}{' '}
                {layoutEvaluation.pages.length === 1 ? 'page' : 'pages'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleManualSave}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033] whitespace-nowrap"
          >
            {saveBadge ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" />
                <span className="text-[#16A34A]">Saved</span>
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save draft</span>
              </>
            )}
          </button>
        </div>

        {/* Horizontal 5-Step Underline Progress Stepper (zero box borders) */}
        <nav
          aria-label="Assignment workflow steps"
          className="mt-5 -mb-5 flex items-center gap-6 overflow-x-auto"
        >
          {WORKSPACE_STEPS.map((s) => {
            const isCurrent = step === s.id;
            const isCompleted = step > s.id;
            const disabled = s.id > 1 && assignment.questions.length === 0;
            return (
              <button
                key={s.id}
                type="button"
                disabled={disabled}
                onClick={() => setStep(s.id)}
                aria-current={isCurrent ? 'step' : undefined}
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 pb-3 pt-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  isCurrent
                    ? 'border-[#4F46E5] text-[#4F46E5]'
                    : isCompleted
                    ? 'border-transparent text-[#172033] hover:border-[#CBD5E1]'
                    : 'border-transparent text-[#64748B] hover:text-[#172033] disabled:cursor-not-allowed disabled:opacity-45'
                }`}
              >
                <span
                  className={`font-mono text-[11px] font-semibold tabular-nums ${
                    isCurrent
                      ? 'text-[#4F46E5]'
                      : isCompleted
                      ? 'text-[#16A34A]'
                      : 'text-[#94A3B8]'
                  }`}
                >
                  {s.id}.
                </span>
                <span>{s.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Active Step Content */}
      <motion.div
        key={step}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        className="mt-6"
      >
        {step === 1 && (
          <StepUpload
            title={assignment.title}
            onTitleChange={(title) =>
              setAssignment((prev) =>
                prev
                  ? {
                      ...prev,
                      title,
                      settings: { ...prev.settings, headerTitle: title },
                    }
                  : prev
              )
            }
            subject={assignment.subject}
            onSubjectChange={(subject) =>
              setAssignment((prev) =>
                prev
                  ? {
                      ...prev,
                      subject,
                      settings: { ...prev.settings, subject },
                    }
                  : prev
              )
            }
            onAutoFillDetails={(details) =>
              setAssignment((prev) =>
                prev
                  ? {
                      ...prev,
                      title: details.title,
                      subject: details.subject,
                      settings: {
                        ...prev.settings,
                        headerTitle: details.title,
                        subject: details.subject,
                        lengthPreset: details.lengthPreset,
                      },
                    }
                  : prev
              )
            }
            sourceDocName={assignment.sourceDocumentName}
            sourceDocType={assignment.sourceDocumentType}
            sourceDocSize={docSize}
            sourcePagesCount={assignment.sourcePagesCount}
            rawText={assignment.rawExtractedText || ''}
            documentContext={assignment.documentContext}
            aiArranged={assignment.aiArranged}
            questions={assignment.questions}
            sourcePageFilter={assignment.sourcePageFilter}
            onDocumentProcessed={(payload) => {
              setDocSize(payload.docSize);
              const nextAnswers = { ...assignment.answers };
              if (payload.prefillSampleAnswers) {
                Object.entries(payload.prefillSampleAnswers).forEach(
                  ([qId, text]) => {
                    const wc = text.trim().split(/\s+/).length;
                    nextAnswers[qId] = {
                      questionId: qId,
                      content: text,
                      wordCount: wc,
                      estimatedPages: Math.max(0.1, Number((wc / 230).toFixed(1))),
                      editedByUser: false,
                      generatedAt: new Date().toISOString(),
                    };
                  }
                );
              }
              updateAssignment({
                rawExtractedText: payload.rawText,
                questions: payload.questions,
                sourceDocumentName: payload.docName,
                sourceDocumentType: payload.docType,
                sourcePagesCount: payload.pagesCount,
                documentContext: payload.documentContext,
                aiArranged: payload.aiArranged,
                answers: nextAnswers,
              });
            }}
            onClearDocument={() => {
              setDocSize(undefined);
              updateAssignment({
                sourceDocumentName: undefined,
                sourceDocumentType: undefined,
                sourcePagesCount: undefined,
                rawExtractedText: '',
                documentContext: undefined,
                aiArranged: false,
                questions: [],
              });
            }}
            onContinue={() => setStep(2)}
          />
        )}

        {step === 2 && (
          <StepQuestions
            questions={assignment.questions}
            sourcePagesCount={assignment.sourcePagesCount || 1}
            sourcePageFilter={assignment.sourcePageFilter}
            documentContext={assignment.documentContext}
            hasRawText={Boolean(assignment.rawExtractedText?.trim())}
            reanalyzing={reanalyzing}
            onReanalyzeWithAi={handleReanalyzeWithAi}
            onSourcePageFilterChange={handleSourcePageFilterChange}
            onQuestionsChange={(questions: QuestionItem[]) =>
              updateAssignment({ questions })
            }
            onBack={() => setStep(1)}
            onContinue={() => setStep(3)}
          />
        )}

        {step === 3 && (
          <StepAnswers
            questions={assignment.questions}
            answers={assignment.answers}
            settings={assignment.settings}
            documentContext={assignment.documentContext}
            onSettingsChange={updateSettings}
            onAnswersChange={(answers) => updateAssignment({ answers })}
            onBack={() => setStep(2)}
            onContinue={() => setStep(4)}
          />
        )}

        {step === 4 && (
          <StepHandwriting
            settings={assignment.settings}
            fitResult={layoutEvaluation.result}
            onSettingsChange={updateSettings}
            onBack={() => setStep(3)}
            onContinue={() => setStep(5)}
          />
        )}

        {step === 5 && (
          <StepPreview
            title={assignment.title}
            questions={assignment.questions}
            answers={assignment.answers}
            settings={assignment.settings}
            pages={layoutEvaluation.pages}
            geometry={layoutEvaluation.geometry}
            fitResult={layoutEvaluation.result}
            onTitleChange={(nextTitle) =>
              setAssignment((prev) =>
                prev
                  ? {
                      ...prev,
                      title: nextTitle,
                      settings: {
                        ...prev.settings,
                        headerTitle: nextTitle,
                      },
                    }
                  : prev
              )
            }
            onSettingsChange={updateSettings}
            onAnswerUpdate={(qId, content) => {
              const wc = content.trim() ? content.trim().split(/\s+/).length : 0;
              updateAssignment({
                answers: {
                  ...assignment.answers,
                  [qId]: {
                    questionId: qId,
                    content,
                    wordCount: wc,
                    estimatedPages: Math.max(0.1, Number((wc / 230).toFixed(1))),
                    editedByUser: true,
                    generatedAt: new Date().toISOString(),
                  },
                },
              });
            }}
            onSaveAssignment={handleManualSave}
            onBack={() => setStep(4)}
            onGenerateNewAssignment={handleGenerateNewAssignment}
          />
        )}
      </motion.div>

      {/* Mobile Sticky Bottom Action Bar (<= 8% viewport height) */}
      {step < 5 && (
        <div className="no-print fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-[#E2E8F0] bg-white/95 px-4 py-2.5 backdrop-blur-sm lg:hidden">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#172033]"
            >
              Back
            </button>
          ) : (
            <span className="text-xs text-[#64748B] tabular-nums">
              {assignment.questions.length} questions
            </span>
          )}

          <button
            type="button"
            disabled={
              (step === 1 && assignment.questions.length === 0) ||
              (step === 2 &&
                assignment.questions.filter((q) => q.selected).length === 0)
            }
            onClick={() => setStep((s) => Math.min(5, s + 1))}
            className="flex-1 rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-medium text-white hover:bg-[#4338CA] disabled:opacity-50"
          >
            {step === 1
              ? 'Continue to Questions'
              : step === 2
              ? 'Generate Answers'
              : step === 3
              ? 'Continue to Handwriting'
              : 'Preview & Export'}
          </button>
        </div>
      )}
    </main>
  );
}

export default function WorkspacePage() {
  return (
    <div className="flex min-h-screen flex-col bg-white text-[#172033]">
      <TopNav />
      <Suspense
        fallback={
          <div className="mx-auto max-w-[1200px] flex-1 px-4 py-12 text-sm text-[#64748B]">
            Loading assignment workspace...
          </div>
        }
      >
        <WorkspaceContent />
      </Suspense>
      <Footer />
    </div>
  );
}
