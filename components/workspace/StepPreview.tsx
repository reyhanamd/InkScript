'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Download,
  Printer,
  FileText,
  Image as ImageIcon,
  Save,
  CheckCircle2,
  Edit3,
  AlertTriangle,
  RefreshCw,
  FilePlus2,
} from 'lucide-react';
import {
  AnswerItem,
  AssignmentSettings,
  HumanMistakesMode,
  PageFilterPreset,
  PageFittingResult,
  PageNumberPosition,
  PaperWearMode,
  PdfFormationMode,
  QuestionItem,
  StrokeEngineMode,
} from '@/lib/types';
import { getDisplayPageNumberInfo } from '@/lib/page-numbering';
import {
  HANDWRITING_TEMPLATES,
  PAPER_TEMPLATES,
  getHandwritingTemplate,
  getPaperTemplate,
} from '@/lib/templates';
import {
  PAGE_FILTER_PRESETS,
  PDF_FORMATION_OPTIONS,
  resolvePageFilterSettings,
} from '@/lib/handwriting-realism';
import { resolveFormattingPreset } from '@/lib/handwriting-analysis';
import { PageGeometry, PagePlan } from '@/lib/page-fitting';
import {
  PageRenderCache,
  renderPageToCanvas,
  resolveActiveNeuralBias,
  resolveActiveStrokeEngine,
} from '@/lib/handwriting-renderer';
import {
  downloadAnswerText,
  downloadSinglePagePng,
  exportAssignmentToPdf,
  printAssignmentPages,
} from '@/lib/pdf-export';
import HandwritingClonePanel from '@/components/HandwritingClonePanel';

interface StepPreviewProps {
  title: string;
  questions: QuestionItem[];
  answers: Record<string, AnswerItem>;
  settings: AssignmentSettings;
  pages: PagePlan[];
  geometry: PageGeometry;
  fitResult: PageFittingResult;
  onTitleChange?: (nextTitle: string) => void;
  onSettingsChange: (next: AssignmentSettings) => void;
  onAnswerUpdate: (questionId: string, content: string) => void;
  onSaveAssignment: () => void;
  onBack: () => void;
  onGenerateNewAssignment?: () => void;
}

export default function StepPreview({
  title,
  questions,
  answers,
  settings,
  pages,
  geometry,
  fitResult,
  onTitleChange,
  onSettingsChange,
  onAnswerUpdate,
  onSaveAssignment,
  onBack,
  onGenerateNewAssignment,
}: StepPreviewProps) {
  const [lastVisiblePagePos, setLastVisiblePagePos] = useState<
    Exclude<PageNumberPosition, 'none'>
  >(
    settings.pageNumberPosition !== 'none'
      ? settings.pageNumberPosition
      : 'bottom-right'
  );
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [zoom, setZoom] = useState(0.85);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(
    null
  );
  const [editDraft, setEditDraft] = useState('');
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});

  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cacheRef = useRef<PageRenderCache>(new PageRenderCache());

  const template = useMemo(
    () => getHandwritingTemplate(settings.handwritingTemplateId),
    [settings.handwritingTemplateId]
  );
  const paper = useMemo(
    () => getPaperTemplate(settings.paperTemplateId),
    [settings.paperTemplateId]
  );

  const safeIdx = Math.min(currentPageIdx, Math.max(0, pages.length - 1));
  const currentPage = pages[safeIdx];

  useEffect(() => {
    const canvas = mainCanvasRef.current;
    if (!canvas || !currentPage) return;

    let cancelled = false;
    let rafId: number | null = null;
    const render = async () => {
      if (cancelled) return;
      try {
        await renderPageToCanvas(
          canvas,
          currentPage,
          pages.length,
          geometry,
          template,
          paper,
          settings,
          1.5
        );
        if (cancelled) return;
        const cacheKey = cacheRef.current.getKey(
          currentPage,
          pages.length,
          template.id,
          paper.id,
          settings
        );
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        cacheRef.current.set(cacheKey, dataUrl);
        setThumbnails((prev) => ({ ...prev, [currentPage.pageNumber]: dataUrl }));
      } catch (err) {
        if (!cancelled) {
          setExportError(
            err instanceof Error
              ? err.message
              : 'Preview render hit a temporary error. Please adjust settings and retry.'
          );
        }
      }
    };

    const timer = setTimeout(() => {
      if (cancelled) return;
      rafId = window.requestAnimationFrame(() => {
        void render();
      });
    }, 24);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [currentPage, pages.length, geometry, template, paper, settings]);

  useEffect(() => {
    let cancelled = false;
    const offscreen = document.createElement('canvas');

    const renderMissingThumbnails = async () => {
      const updates: Record<number, string> = {};
      for (const p of pages) {
        if (cancelled) return;
        const key = cacheRef.current.getKey(
          p,
          pages.length,
          template.id,
          paper.id,
          settings
        );
        const cached = cacheRef.current.get(key);
        if (cached) {
          updates[p.pageNumber] = cached;
        } else {
          await renderPageToCanvas(
            offscreen,
            p,
            pages.length,
            geometry,
            template,
            paper,
            settings,
            0.45
          );
          if (cancelled) return;
          const thumbUrl = offscreen.toDataURL('image/jpeg', 0.65);
          cacheRef.current.set(key, thumbUrl);
          updates[p.pageNumber] = thumbUrl;
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
      }
      if (!cancelled) {
        setThumbnails(updates);
      }
    };

    const timer = setTimeout(() => {
      void renderMissingThumbnails();
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pages, geometry, template, paper, settings]);

  const pageQuestions = useMemo(() => {
    if (!currentPage) return [];
    return questions.filter((q) => currentPage.questionIds.includes(q.id));
  }, [currentPage, questions]);

  const handleDownloadPdf = async () => {
    setExportError(null);
    setExportProgress('Preparing PDF (1/' + pages.length + ')...');
    try {
      await exportAssignmentToPdf(
        title,
        pages,
        geometry,
        template,
        paper,
        settings,
        (cur, tot) => setExportProgress(`Rendering PDF page ${cur}/${tot}...`)
      );
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Failed to export PDF.'
      );
    } finally {
      setExportProgress(null);
    }
  };

  const handleDownloadPng = async () => {
    if (!currentPage) return;
    setExportError(null);
    setExportProgress(`Exporting page ${currentPage.pageNumber}...`);
    try {
      await downloadSinglePagePng(
        title,
        currentPage,
        pages.length,
        geometry,
        template,
        paper,
        settings
      );
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Failed to export PNG.'
      );
    } finally {
      setExportProgress(null);
    }
  };

  const handlePrint = async () => {
    setExportError(null);
    setExportProgress('Preparing print view...');
    try {
      await printAssignmentPages(pages, geometry, template, paper, settings);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Failed to prepare print view.'
      );
    } finally {
      setExportProgress(null);
    }
  };

  return (
    <div className="space-y-4">
      {!fitResult.fits && (
        <div className="flex items-start gap-2.5 rounded-lg bg-amber-50 p-3.5 text-xs text-[#D97706]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{fitResult.message}</span>
        </div>
      )}

      {/* Main 3-Pane Open Preview Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Thumbnail Strip */}
        <div className="lg:col-span-2">
          <div className="flex gap-2.5 overflow-x-auto pb-2 lg:max-h-[680px] lg:flex-col lg:overflow-y-auto lg:pr-1">
            {pages.map((p, idx) => {
              const active = idx === safeIdx;
              const thumb = thumbnails[p.pageNumber];
              const pInfo = getDisplayPageNumberInfo(
                p.pageNumber,
                pages.length,
                settings
              );
              return (
                <button
                  key={p.pageNumber}
                  type="button"
                  onClick={() => setCurrentPageIdx(idx)}
                  aria-label={`View sheet ${idx + 1}${
                    pInfo.visible ? ` (Page ${pInfo.displayPageNumber})` : ''
                  }`}
                  className={`flex shrink-0 flex-col items-center rounded-lg p-1.5 transition-colors ${
                    active ? 'bg-indigo-50/70' : 'hover:bg-[#F8FAFC]'
                  }`}
                >
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumb}
                      alt={`Page ${pInfo.displayPageNumber} thumbnail`}
                      className={`h-24 w-16 rounded border object-cover lg:h-auto lg:w-full ${
                        active ? 'border-[#4F46E5]' : 'border-[#E2E8F0]'
                      }`}
                    />
                  ) : (
                    <div className="flex h-24 w-16 items-center justify-center rounded border border-[#E2E8F0] bg-[#F8FAFC] text-xs text-[#64748B] lg:h-32 lg:w-full">
                      {pInfo.visible ? pInfo.displayPageNumber : idx + 1}
                    </div>
                  )}
                  <span
                    className={`mt-1 text-[11px] font-medium tabular-nums ${
                      active ? 'text-[#4F46E5]' : 'text-[#64748B]'
                    }`}
                  >
                    {pInfo.visible
                      ? `Page ${pInfo.displayPageNumber}`
                      : `Sheet ${idx + 1}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Center Page Preview */}
        <div className="space-y-3 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous page"
                disabled={safeIdx === 0}
                onClick={() => setCurrentPageIdx((i) => Math.max(0, i - 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#172033] hover:bg-[#F8FAFC] disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2 text-xs font-medium text-[#172033] tabular-nums">
                {(() => {
                  const currentInfo = getDisplayPageNumberInfo(
                    safeIdx + 1,
                    pages.length,
                    settings
                  );
                  return currentInfo.visible
                    ? `Page ${currentInfo.displayPageNumber} of ${currentInfo.displayTotalPages}`
                    : `Sheet ${safeIdx + 1} of ${pages.length} · No page #`;
                })()}
              </span>
              <button
                type="button"
                aria-label="Next page"
                disabled={safeIdx >= pages.length - 1}
                onClick={() =>
                  setCurrentPageIdx((i) => Math.min(pages.length - 1, i + 1))
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#172033] hover:bg-[#F8FAFC] disabled:opacity-35"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() =>
                  setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#172033] hover:bg-[#F8FAFC]"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="w-11 text-center text-xs text-[#64748B] tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() =>
                  setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#172033] hover:bg-[#F8FAFC]"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Fit to screen"
                onClick={() => setZoom(0.85)}
                className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>Fit</span>
              </button>
            </div>
          </div>

          <div className="flex justify-center overflow-auto rounded-xl border border-[#E2E8F0] bg-[#EDF0F4]/70 p-3 sm:p-5">
            <canvas
              ref={mainCanvasRef}
              data-testid="preview-page-canvas"
              aria-label={`Handwritten preview page ${safeIdx + 1}`}
              style={{
                width: `${Math.round(geometry.widthPx * zoom)}px`,
                maxWidth: '100%',
                height: 'auto',
              }}
              className="border border-[#CBD5E1]/80 bg-[#F8F7F3] shadow-[0_14px_32px_-12px_rgba(15,23,42,0.22),0_3px_10px_-2px_rgba(15,23,42,0.1)]"
            />
          </div>

          {pageQuestions.length > 0 && (
            <div className="border-t border-[#E2E8F0] pt-4">
              <div className="text-xs font-semibold text-[#172033]">
                Questions on Page {safeIdx + 1}
              </div>
              <div className="mt-2 divide-y divide-[#E2E8F0]">
                {pageQuestions.map((q) => (
                  <div key={q.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-[#64748B]">
                        <strong className="text-[#172033]">Q{q.number}:</strong>{' '}
                        {q.text}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingQuestionId === q.id) {
                            setEditingQuestionId(null);
                          } else {
                            setEditingQuestionId(q.id);
                            setEditDraft(answers[q.id]?.content || '');
                          }
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#4F46E5] hover:bg-indigo-50/70"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>
                          {editingQuestionId === q.id ? 'Close' : 'Edit answer'}
                        </span>
                      </button>
                    </div>

                    {editingQuestionId === q.id && (
                      <div className="mt-2 space-y-2">
                        <textarea
                          rows={4}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="w-full rounded-lg border border-[#4F46E5] p-2.5 text-xs leading-relaxed text-[#172033] focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onAnswerUpdate(q.id, editDraft);
                              setEditingQuestionId(null);
                            }}
                            className="rounded-lg bg-[#4F46E5] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#4338CA]"
                          >
                            Apply &amp; Re-render
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Open Quick Settings & Export Column */}
        <aside className="space-y-6 border-t border-[#E2E8F0] pt-6 lg:col-span-4 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0">
          <div className="space-y-3.5">
            <h3 className="text-sm font-semibold text-[#172033]">
              Quick page adjustments
            </h3>

            <div>
              <label
                htmlFor="preview-hw-select"
                className="block text-xs font-medium text-[#64748B]"
              >
                Handwriting style
              </label>
              <select
                id="preview-hw-select"
                value={settings.handwritingTemplateId}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    handwritingTemplateId: e.target.value,
                    strokeEngineMode: undefined,
                    neuralBias: undefined,
                    questionNumberPlacement: undefined,
                    questionNumberStyle: undefined,
                    includeAnswerLabel: undefined,
                    highlightHeadings: undefined,
                    handwrittenCode: undefined,
                    circledNumbers: undefined,
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#172033]"
              >
                {HANDWRITING_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.category})
                  </option>
                ))}
              </select>
            </div>

            {(() => {
              const activeEngine = resolveActiveStrokeEngine(template, settings);
              const activeBias = resolveActiveNeuralBias(template, settings);
              return (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="preview-stroke-engine"
                      className="block text-[11px] font-medium text-[#64748B]"
                    >
                      Stroke engine
                    </label>
                    <select
                      id="preview-stroke-engine"
                      value={settings.strokeEngineMode ?? 'auto'}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          strokeEngineMode: e.target.value as StrokeEngineMode,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs text-[#172033]"
                    >
                      <option value="auto">
                        Auto ({template.strokeEngine === 'neural-iam' ? 'IAM Neural' : 'Font'})
                      </option>
                      <option value="neural-iam">IAM Neural Strokes</option>
                      <option value="font">Classic Font Ink</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="preview-neural-bias"
                      className="block text-[11px] font-medium text-[#64748B] tabular-nums"
                    >
                      Stroke neatness ({activeBias.toFixed(2)})
                    </label>
                    <input
                      id="preview-neural-bias"
                      type="range"
                      min={0.4}
                      max={2.0}
                      step={0.05}
                      value={activeBias}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          strokeEngineMode:
                            settings.strokeEngineMode ?? activeEngine,
                          neuralBias: Number(e.target.value),
                        })
                      }
                      className="mt-2 w-full accent-[#4F46E5]"
                    />
                  </div>
                </div>
              );
            })()}

            <div>
              <label
                htmlFor="preview-paper-select"
                className="block text-xs font-medium text-[#64748B]"
              >
                Paper template
              </label>
              <select
                id="preview-paper-select"
                value={settings.paperTemplateId}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    paperTemplateId: e.target.value,
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#172033]"
              >
                {PAPER_TEMPLATES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="preview-vmargin-range"
                  className="block text-xs font-medium text-[#64748B] tabular-nums"
                >
                  Top/Bottom ({settings.margins.top} mm)
                </label>
                <input
                  id="preview-vmargin-range"
                  type="range"
                  min={4}
                  max={28}
                  step={1}
                  value={settings.margins.top}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onSettingsChange({
                      ...settings,
                      margins: {
                        ...settings.margins,
                        top: val,
                        bottom: val,
                      },
                    });
                  }}
                  className="mt-1.5 w-full accent-[#4F46E5]"
                />
              </div>

              <div>
                <label
                  htmlFor="preview-margin-range"
                  className="block text-xs font-medium text-[#64748B] tabular-nums"
                >
                  Side margin ({settings.margins.left} mm)
                </label>
                <input
                  id="preview-margin-range"
                  type="range"
                  min={10}
                  max={36}
                  step={2}
                  value={settings.margins.left}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onSettingsChange({
                      ...settings,
                      margins: {
                        ...settings.margins,
                        left: val,
                        right: Math.max(8, val - 6),
                      },
                    });
                  }}
                  className="mt-1.5 w-full accent-[#4F46E5]"
                />
              </div>
            </div>

            {/* Assignment Name & Header Customization (Keep / Remove + Edit Title & Details) */}
            <div className="border-t border-[#E2E8F0] pt-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#64748B]">
                  Assignment header &amp; title
                </span>
                <div className="inline-flex items-center gap-1 rounded-lg bg-[#F1F5F9] p-0.5">
                  <button
                    type="button"
                    aria-pressed={settings.showHeader}
                    onClick={() =>
                      onSettingsChange({
                        ...settings,
                        showHeader: true,
                      })
                    }
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      settings.showHeader
                        ? 'bg-white text-[#172033] shadow-sm'
                        : 'text-[#64748B] hover:text-[#172033]'
                    }`}
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    aria-pressed={!settings.showHeader}
                    onClick={() =>
                      onSettingsChange({
                        ...settings,
                        showHeader: false,
                      })
                    }
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      !settings.showHeader
                        ? 'bg-white text-[#172033] shadow-sm'
                        : 'text-[#64748B] hover:text-[#172033]'
                    }`}
                  >
                    Remove
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="preview-assignment-name"
                  className="block text-[11px] font-medium text-[#64748B]"
                >
                  Assignment name
                </label>
                <input
                  id="preview-assignment-name"
                  type="text"
                  disabled={!settings.showHeader}
                  value={settings.headerTitle ?? title}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    if (onTitleChange) {
                      onTitleChange(nextVal);
                    } else {
                      onSettingsChange({
                        ...settings,
                        headerTitle: nextVal,
                      });
                    }
                  }}
                  placeholder="Enter assignment name..."
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#172033] disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="preview-student-name"
                    className="block text-[11px] font-medium text-[#64748B]"
                  >
                    Student name
                  </label>
                  <input
                    id="preview-student-name"
                    type="text"
                    value={settings.studentName || ''}
                    onChange={(e) =>
                      onSettingsChange({
                        ...settings,
                        studentName: e.target.value,
                      })
                    }
                    placeholder="Optional"
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs text-[#172033]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="preview-roll-number"
                    className="block text-[11px] font-medium text-[#64748B]"
                  >
                    Roll / ID
                  </label>
                  <input
                    id="preview-roll-number"
                    type="text"
                    value={settings.rollNumber || ''}
                    onChange={(e) =>
                      onSettingsChange({
                        ...settings,
                        rollNumber: e.target.value,
                      })
                    }
                    placeholder="Optional"
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs text-[#172033]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="preview-class-section"
                    className="block text-[11px] font-medium text-[#64748B]"
                  >
                    Class / section
                  </label>
                  <input
                    id="preview-class-section"
                    type="text"
                    value={settings.classSection || ''}
                    onChange={(e) =>
                      onSettingsChange({
                        ...settings,
                        classSection: e.target.value,
                      })
                    }
                    placeholder="Optional"
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs text-[#172033]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="preview-header-date"
                    className="block text-[11px] font-medium text-[#64748B]"
                  >
                    Date
                  </label>
                  <input
                    id="preview-header-date"
                    type="text"
                    value={settings.headerDate || ''}
                    onChange={(e) =>
                      onSettingsChange({
                        ...settings,
                        headerDate: e.target.value,
                      })
                    }
                    placeholder="02/12/2026"
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs text-[#172033]"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-[#172033] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showLeftMarginLine}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      showLeftMarginLine: e.target.checked,
                    })
                  }
                  className="rounded border-[#CBD5E1] text-[#4F46E5]"
                />
                <span>Show left vertical margin line</span>
              </label>
            </div>

            <div className="border-t border-[#E2E8F0] pt-3">
              <HandwritingClonePanel
                settings={settings}
                onSettingsChange={onSettingsChange}
                compact
              />
            </div>

            {/* Page Number Keep/Remove & Starting Page # */}
            <div className="border-t border-[#E2E8F0] pt-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#64748B]">
                  Page numbers
                </span>
                <div className="inline-flex items-center gap-1 rounded-lg bg-[#F1F5F9] p-0.5">
                  <button
                    type="button"
                    aria-pressed={settings.pageNumberPosition !== 'none'}
                    onClick={() =>
                      onSettingsChange({
                        ...settings,
                        pageNumberPosition:
                          settings.pageNumberPosition === 'none'
                            ? lastVisiblePagePos
                            : settings.pageNumberPosition,
                      })
                    }
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      settings.pageNumberPosition !== 'none'
                        ? 'bg-white text-[#172033] shadow-sm'
                        : 'text-[#64748B] hover:text-[#172033]'
                    }`}
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    aria-pressed={settings.pageNumberPosition === 'none'}
                    onClick={() => {
                      if (settings.pageNumberPosition !== 'none') {
                        setLastVisiblePagePos(settings.pageNumberPosition);
                      }
                      onSettingsChange({
                        ...settings,
                        pageNumberPosition: 'none',
                      });
                    }}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      settings.pageNumberPosition === 'none'
                        ? 'bg-white text-[#172033] shadow-sm'
                        : 'text-[#64748B] hover:text-[#172033]'
                    }`}
                  >
                    Remove
                  </button>
                </div>
              </div>

              {settings.pageNumberPosition !== 'none' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="preview-page-num-pos"
                      className="block text-[11px] font-medium text-[#64748B]"
                    >
                      Position
                    </label>
                    <select
                      id="preview-page-num-pos"
                      value={settings.pageNumberPosition}
                      onChange={(e) => {
                        const pos = e.target.value as PageNumberPosition;
                        if (pos !== 'none') setLastVisiblePagePos(pos);
                        onSettingsChange({
                          ...settings,
                          pageNumberPosition: pos,
                        });
                      }}
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs text-[#172033]"
                    >
                      <option value="bottom-right">Bottom right</option>
                      <option value="bottom-center">Bottom center</option>
                      <option value="top-right">Top right</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="preview-start-page-num"
                      className="block text-[11px] font-medium text-[#64748B]"
                    >
                      Start at page #
                    </label>
                    <input
                      id="preview-start-page-num"
                      type="number"
                      min={1}
                      max={9999}
                      value={settings.startPageNumber ?? 1}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          startPageNumber: Math.max(
                            1,
                            Math.min(9999, parseInt(e.target.value, 10) || 1)
                          ),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#172033] tabular-nums"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div>
                <label
                  htmlFor="preview-mistakes-select"
                  className="block text-xs font-medium text-[#64748B]"
                >
                  Mistakes &amp; cuts
                </label>
                <select
                  id="preview-mistakes-select"
                  value={settings.humanMistakes ?? 'subtle'}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      humanMistakes: e.target.value as HumanMistakesMode,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs text-[#172033]"
                >
                  <option value="none">None (Clean)</option>
                  <option value="subtle">Subtle cuts</option>
                  <option value="realistic">Natural cuts</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="preview-wear-select"
                  className="block text-xs font-medium text-[#64748B]"
                >
                  Paper folds
                </label>
                <select
                  id="preview-wear-select"
                  value={settings.paperWear ?? 'clean'}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      paperWear: e.target.value as PaperWearMode,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs text-[#172033]"
                >
                  <option value="clean">Clean sheet</option>
                  <option value="subtle">Subtle fold</option>
                  <option value="creased">Creased</option>
                </select>
              </div>
            </div>

            {(() => {
              const fmt = resolveFormattingPreset(template, settings);
              return (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#172033] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fmt.highlightHeadings === 'cyan'}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          highlightHeadings: e.target.checked ? 'cyan' : 'none',
                        })
                      }
                      className="rounded border-[#CBD5E1] text-[#4F46E5]"
                    />
                    <span>Cyan heading highlight</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#172033] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fmt.handwrittenCode}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          handwrittenCode: e.target.checked,
                        })
                      }
                      className="rounded border-[#CBD5E1] text-[#4F46E5]"
                    />
                    <span>Handwritten code</span>
                  </label>
                </div>
              );
            })()}

            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-[#172033] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.naturalMarginDrift ?? true}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      naturalMarginDrift: e.target.checked,
                    })
                  }
                  className="rounded border-[#CBD5E1] text-[#4F46E5]"
                />
                <span>Natural margin drift</span>
              </label>

              <button
                type="button"
                onClick={() =>
                  onSettingsChange({
                    ...settings,
                    realismSeed: (settings.realismSeed ?? 1) + 1,
                  })
                }
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#4F46E5] hover:bg-indigo-50/70"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Vary strokes &amp; folds</span>
              </button>
            </div>
          </div>

          {(() => {
            const resolved = resolvePageFilterSettings(settings);
            const handlePresetChange = (presetId: PageFilterPreset) => {
              if (presetId === 'custom') return;
              const p =
                PAGE_FILTER_PRESETS.find((item) => item.id === presetId) ||
                PAGE_FILTER_PRESETS[0];
              onSettingsChange({
                ...settings,
                pageFilterPreset: presetId,
                filterBlurPx: p.blurPx,
                filterContrast: p.contrast,
                filterBrightness: p.brightness,
                filterWarmth: p.warmth,
                filterLightingShadow: p.lightingShadow,
                filterNoise: p.noise,
                filterPageTilt: p.pageTilt,
              });
            };
            const updateFilter = (patch: Partial<AssignmentSettings>) => {
              onSettingsChange({
                ...settings,
                pageFilterPreset: 'custom',
                ...patch,
              });
            };

            return (
              <div className="border-t border-[#E2E8F0] pt-4 space-y-3">
                <h3 className="text-sm font-semibold text-[#172033]">
                  Camera/scan filter &amp; PDF look
                </h3>

                <div>
                  <label
                    htmlFor="preview-filter-preset"
                    className="block text-xs font-medium text-[#64748B]"
                  >
                    Page filter preset
                  </label>
                  <select
                    id="preview-filter-preset"
                    value={resolved.preset}
                    onChange={(e) =>
                      handlePresetChange(e.target.value as PageFilterPreset)
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#172033]"
                  >
                    {PAGE_FILTER_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                    {resolved.preset === 'custom' && (
                      <option value="custom">Custom filter adjustments</option>
                    )}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="preview-pdf-formation"
                    className="block text-xs font-medium text-[#64748B]"
                  >
                    PDF formation style
                  </label>
                  <select
                    id="preview-pdf-formation"
                    value={resolved.pdfFormationMode}
                    onChange={(e) =>
                      onSettingsChange({
                        ...settings,
                        pdfFormationMode: e.target.value as PdfFormationMode,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#172033]"
                  >
                    {PDF_FORMATION_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="preview-filter-blur"
                      className="block text-[11px] font-medium text-[#64748B] tabular-nums"
                    >
                      Blur ({resolved.blurPx.toFixed(2)}px)
                    </label>
                    <input
                      id="preview-filter-blur"
                      type="range"
                      min={0}
                      max={1.2}
                      step={0.05}
                      value={resolved.blurPx}
                      onChange={(e) =>
                        updateFilter({ filterBlurPx: Number(e.target.value) })
                      }
                      className="mt-1 w-full accent-[#4F46E5]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="preview-filter-shadow"
                      className="block text-[11px] font-medium text-[#64748B] tabular-nums"
                    >
                      Shadow ({Math.round(resolved.lightingShadow * 100)}%)
                    </label>
                    <input
                      id="preview-filter-shadow"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={resolved.lightingShadow}
                      onChange={(e) =>
                        updateFilter({
                          filterLightingShadow: Number(e.target.value),
                        })
                      }
                      className="mt-1 w-full accent-[#4F46E5]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="preview-filter-noise"
                      className="block text-[11px] font-medium text-[#64748B] tabular-nums"
                    >
                      Grain ({Math.round(resolved.noise * 100)}%)
                    </label>
                    <input
                      id="preview-filter-noise"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={resolved.noise}
                      onChange={(e) =>
                        updateFilter({ filterNoise: Number(e.target.value) })
                      }
                      className="mt-1 w-full accent-[#4F46E5]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="preview-filter-contrast"
                      className="block text-[11px] font-medium text-[#64748B] tabular-nums"
                    >
                      Contrast ({resolved.contrast.toFixed(2)}×)
                    </label>
                    <input
                      id="preview-filter-contrast"
                      type="range"
                      min={0.85}
                      max={1.35}
                      step={0.02}
                      value={resolved.contrast}
                      onChange={(e) =>
                        updateFilter({
                          filterContrast: Number(e.target.value),
                        })
                      }
                      className="mt-1 w-full accent-[#4F46E5]"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-[#172033] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={resolved.pageTilt}
                    onChange={(e) =>
                      updateFilter({ filterPageTilt: e.target.checked })
                    }
                    className="rounded border-[#CBD5E1] text-[#4F46E5]"
                  />
                  <span>Subtle per-page scan tilt</span>
                </label>
              </div>
            );
          })()}

          <div className="border-t border-[#E2E8F0] pt-5 space-y-2.5">
            <h3 className="text-sm font-semibold text-[#172033]">
              Export assignment
            </h3>
            <p className="text-xs text-[#64748B]">
              {settings.pageSize} · {pages.length}{' '}
              {pages.length === 1 ? 'page' : 'pages'} ·{' '}
              {PDF_FORMATION_OPTIONS.find(
                (m) => m.id === (settings.pdfFormationMode ?? 'standard')
              )?.label || 'Clean Print PDF'}
            </p>

            {exportProgress && (
              <div
                role="status"
                className="rounded-lg bg-indigo-50 px-3 py-2 text-xs font-medium text-[#4F46E5]"
              >
                {exportProgress}
              </div>
            )}

            {exportError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-[#DC2626]"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{exportError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={Boolean(exportProgress)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#4F46E5] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4338CA] disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download PDF</span>
            </button>

            <div className="divide-y divide-[#E2E8F0] border-t border-[#E2E8F0]">
              <div className="grid grid-cols-2 divide-x divide-[#E2E8F0]">
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  disabled={Boolean(exportProgress)}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium text-[#172033] hover:bg-[#F8FAFC] disabled:opacity-50"
                >
                  <ImageIcon className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                  <span>Page PNG</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={Boolean(exportProgress)}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium text-[#172033] hover:bg-[#F8FAFC] disabled:opacity-50"
                >
                  <Printer className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                  <span>Print</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => downloadAnswerText(title, questions, answers)}
                className="inline-flex w-full items-center justify-center gap-1.5 py-2.5 text-xs font-medium text-[#172033] hover:bg-[#F8FAFC]"
              >
                <FileText className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                <span>Download Answer Text (.txt)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSaveAssignment();
                  setSavedToast(true);
                  setTimeout(() => setSavedToast(false), 2500);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 py-2.5 text-xs font-medium text-[#172033] hover:bg-[#F8FAFC]"
              >
                {savedToast ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" />
                    <span className="text-[#16A34A]">Saved to My Assignments</span>
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                    <span>Save to My Assignments</span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#E2E8F0]">
              {onGenerateNewAssignment && (
                <button
                  type="button"
                  onClick={onGenerateNewAssignment}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#4F46E5]/30 bg-indigo-50/50 px-4 py-2.5 text-xs font-semibold text-[#4F46E5] hover:bg-indigo-50 transition-colors"
                >
                  <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Generate new assignment</span>
                </button>
              )}

              <button
                type="button"
                onClick={onBack}
                className="w-full py-2 text-center text-xs font-medium text-[#64748B] hover:text-[#172033] hover:underline"
              >
                Back to Handwriting Settings
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
