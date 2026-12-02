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
} from 'lucide-react';
import {
  AnswerItem,
  AssignmentSettings,
  HumanMistakesMode,
  PageFilterPreset,
  PageFittingResult,
  PaperWearMode,
  PdfFormationMode,
  QuestionItem,
} from '@/lib/types';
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
} from '@/lib/handwriting-renderer';
import {
  downloadAnswerText,
  downloadSinglePagePng,
  exportAssignmentToPdf,
  printAssignmentPages,
} from '@/lib/pdf-export';

interface StepPreviewProps {
  title: string;
  questions: QuestionItem[];
  answers: Record<string, AnswerItem>;
  settings: AssignmentSettings;
  pages: PagePlan[];
  geometry: PageGeometry;
  fitResult: PageFittingResult;
  onSettingsChange: (next: AssignmentSettings) => void;
  onAnswerUpdate: (questionId: string, content: string) => void;
  onSaveAssignment: () => void;
  onBack: () => void;
}

export default function StepPreview({
  title,
  questions,
  answers,
  settings,
  pages,
  geometry,
  fitResult,
  onSettingsChange,
  onAnswerUpdate,
  onSaveAssignment,
  onBack,
}: StepPreviewProps) {
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [zoom, setZoom] = useState(0.85);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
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
    const render = async () => {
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
    };

    render();
    return () => {
      cancelled = true;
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
        }
      }
      if (!cancelled) {
        setThumbnails(updates);
      }
    };

    renderMissingThumbnails();
    return () => {
      cancelled = true;
    };
  }, [pages, geometry, template, paper, settings]);

  const pageQuestions = useMemo(() => {
    if (!currentPage) return [];
    return questions.filter((q) => currentPage.questionIds.includes(q.id));
  }, [currentPage, questions]);

  const handleDownloadPdf = async () => {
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
    } finally {
      setExportProgress(null);
    }
  };

  const handleDownloadPng = async () => {
    if (!currentPage) return;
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
    } finally {
      setExportProgress(null);
    }
  };

  const handlePrint = async () => {
    setExportProgress('Preparing print view...');
    try {
      await printAssignmentPages(pages, geometry, template, paper, settings);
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
              return (
                <button
                  key={p.pageNumber}
                  type="button"
                  onClick={() => setCurrentPageIdx(idx)}
                  aria-label={`View page ${p.pageNumber}`}
                  className={`flex shrink-0 flex-col items-center rounded-lg p-1.5 transition-colors ${
                    active ? 'bg-indigo-50/70' : 'hover:bg-[#F8FAFC]'
                  }`}
                >
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumb}
                      alt={`Page ${p.pageNumber} thumbnail`}
                      className={`h-24 w-16 rounded border object-cover lg:h-auto lg:w-full ${
                        active ? 'border-[#4F46E5]' : 'border-[#E2E8F0]'
                      }`}
                    />
                  ) : (
                    <div className="flex h-24 w-16 items-center justify-center rounded border border-[#E2E8F0] bg-[#F8FAFC] text-xs text-[#64748B] lg:h-32 lg:w-full">
                      {p.pageNumber}
                    </div>
                  )}
                  <span
                    className={`mt-1 text-[11px] font-medium tabular-nums ${
                      active ? 'text-[#4F46E5]' : 'text-[#64748B]'
                    }`}
                  >
                    Page {p.pageNumber}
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
                Page {safeIdx + 1} of {pages.length}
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

          <div className="flex justify-center overflow-auto py-2">
            <canvas
              ref={mainCanvasRef}
              data-testid="preview-page-canvas"
              aria-label={`Handwritten preview page ${safeIdx + 1}`}
              style={{
                width: `${Math.round(geometry.widthPx * zoom)}px`,
                maxWidth: '100%',
                height: 'auto',
              }}
              className="border border-[#E2E8F0] bg-white shadow-sm"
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

            <button
              type="button"
              onClick={onBack}
              className="w-full py-2 text-center text-xs font-medium text-[#64748B] hover:text-[#172033] hover:underline"
            >
              Back to Handwriting Settings
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
