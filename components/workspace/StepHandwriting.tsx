'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  Heart,
  AlertTriangle,
  CheckCircle2,
  SlidersHorizontal,
  PenTool,
} from 'lucide-react';
import HandwrittenSamplePreview from '@/components/HandwrittenSamplePreview';
import HandwritingClonePanel from '@/components/HandwritingClonePanel';
import NeuralSynthesizerModal from '@/components/NeuralSynthesizerModal';
import {
  resolveActiveNeuralBias,
  resolveActiveStrokeEngine,
} from '@/lib/handwriting-renderer';
import {
  HANDWRITING_CATEGORIES,
  HANDWRITING_TEMPLATES,
  PAPER_TEMPLATES,
  PEN_INK_PRESETS,
  getHandwritingTemplate,
} from '@/lib/templates';
import {
  PAGE_FILTER_PRESETS,
  PDF_FORMATION_OPTIONS,
  resolvePageFilterSettings,
} from '@/lib/handwriting-realism';
import { resolveFormattingPreset } from '@/lib/handwriting-analysis';
import {
  AssignmentSettings,
  HandwritingCategory,
  HumanMistakesMode,
  PageCountMode,
  PageFilterPreset,
  PageFittingResult,
  PageNumberPosition,
  PageSize,
  PaperWearMode,
  PdfFormationMode,
  StrokeEngineMode,
} from '@/lib/types';
import {
  loadFavoriteTemplateIds,
  toggleFavoriteTemplateId,
} from '@/lib/storage';

interface StepHandwritingProps {
  settings: AssignmentSettings;
  fitResult: PageFittingResult;
  onSettingsChange: (next: AssignmentSettings) => void;
  onBack: () => void;
  onContinue: () => void;
}

export default function StepHandwriting({
  settings,
  fitResult,
  onSettingsChange,
  onBack,
  onContinue,
}: StepHandwritingProps) {
  const [categoryFilter, setCategoryFilter] = useState<
    'all' | 'favorites' | HandwritingCategory
  >('all');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [showAdvancedPageSettings, setShowAdvancedPageSettings] =
    useState(false);
  const [showNeuralModal, setShowNeuralModal] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setFavorites(loadFavoriteTemplateIds());
    });
    return () => {
      active = false;
    };
  }, []);

  const visibleTemplates = HANDWRITING_TEMPLATES.filter((t) => {
    if (categoryFilter === 'favorites') return favorites.includes(t.id);
    if (categoryFilter === 'all') return true;
    return t.category === categoryFilter;
  });

  const handleToggleFav = (id: string) => {
    setFavorites(toggleFavoriteTemplateId(id));
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      {/* Main 70% Style & Paper Selection (open hairline grid) */}
      <div className="space-y-8 lg:col-span-8">
        <section
          aria-labelledby="clone-handwriting-heading"
          className="border-b border-[#E2E8F0] pb-6"
        >
          <HandwritingClonePanel
            settings={settings}
            onSettingsChange={onSettingsChange}
          />
        </section>

        <section aria-labelledby="hw-picker-heading">
          <div>
            <h2
              id="hw-picker-heading"
              className="text-lg font-semibold text-[#172033]"
            >
              Choose handwriting style
            </h2>
            <p className="text-xs text-[#64748B]">
              Live previews reflect your selected notebook paper and ink color.
            </p>
          </div>

          <div className="mt-4 flex flex-nowrap items-center gap-5 overflow-x-auto border-b border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`border-b-2 pb-2 text-xs font-medium whitespace-nowrap transition-colors ${
                categoryFilter === 'all'
                  ? 'border-[#4F46E5] text-[#4F46E5]'
                  : 'border-transparent text-[#64748B] hover:text-[#172033]'
              }`}
            >
              All ({HANDWRITING_TEMPLATES.length})
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('favorites')}
              className={`inline-flex items-center gap-1 border-b-2 pb-2 text-xs font-medium whitespace-nowrap transition-colors ${
                categoryFilter === 'favorites'
                  ? 'border-[#4F46E5] text-[#4F46E5]'
                  : 'border-transparent text-[#64748B] hover:text-[#172033]'
              }`}
            >
              <Heart className="h-3 w-3" aria-hidden="true" />
              <span>Favorites ({favorites.length})</span>
            </button>
            {HANDWRITING_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`border-b-2 pb-2 text-xs font-medium whitespace-nowrap transition-colors ${
                  categoryFilter === cat
                    ? 'border-[#4F46E5] text-[#4F46E5]'
                    : 'border-transparent text-[#64748B] hover:text-[#172033]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="mt-5 grid grid-cols-1 gap-x-6 gap-y-7 sm:grid-cols-2">
            {visibleTemplates.map((tpl) => {
              const selected = settings.handwritingTemplateId === tpl.id;
              const isFav = favorites.includes(tpl.id);
              return (
                <div
                  key={tpl.id}
                  className={`border-t pt-4 ${
                    selected
                      ? 'border-t-2 border-[#4F46E5]'
                      : tpl.referenceInspired
                      ? 'border-t-2 border-[#312E81]/35'
                      : 'border-[#E2E8F0]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-[#172033]">
                          {tpl.name}
                        </h3>
                        {tpl.referenceBadge && (
                          <span className="text-[11px] font-semibold text-[#4F46E5]">
                            · {tpl.referenceBadge}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#64748B]">
                        {tpl.category} · {tpl.writingDensity}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={
                        isFav
                          ? `Remove ${tpl.name} from favorites`
                          : `Favorite ${tpl.name}`
                      }
                      onClick={() => handleToggleFav(tpl.id)}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-md ${
                        isFav
                          ? 'text-[#4F46E5] hover:bg-indigo-50/70'
                          : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]'
                      }`}
                    >
                      <Heart
                        className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`}
                      />
                    </button>
                  </div>

                  <p className="mt-1.5 text-xs text-[#64748B]">
                    {tpl.description}
                  </p>

                  <div className="mt-3">
                    <HandwrittenSamplePreview
                      templateId={tpl.id}
                      paperId={settings.paperTemplateId}
                      penColor={settings.penColorOverride}
                      compact
                    />
                  </div>

                  <div className="mt-2.5 flex items-center justify-between">
                    <span className="text-[11px] text-[#64748B] tabular-nums">
                      ~{tpl.charsPerLineApprox} chars/line
                    </span>
                    <button
                      type="button"
                      aria-pressed={selected}
                      aria-label={
                        selected
                          ? `${tpl.name} (Selected)`
                          : `Use ${tpl.name}`
                      }
                      onClick={() =>
                        onSettingsChange({
                          ...settings,
                          handwritingTemplateId: tpl.id,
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
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                        selected
                          ? 'bg-[#4F46E5] text-white'
                          : 'text-[#4F46E5] hover:bg-indigo-50/70'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" />}
                      <span>{selected ? 'Selected' : 'Use style'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Notebook Paper Templates (open hairline grid) */}
        <section
          aria-labelledby="paper-picker-heading"
          className="border-t border-[#E2E8F0] pt-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                id="paper-picker-heading"
                className="text-lg font-semibold text-[#172033]"
              >
                Notebook paper template
              </h2>
              <p className="text-xs text-[#64748B]">
                Paper backgrounds stay crisp and print-friendly behind any
                handwriting template.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[#64748B]">
                Ink color:
              </span>
              {PEN_INK_PRESETS.map((ink) => {
                const active = settings.penColorOverride === ink.hex;
                return (
                  <button
                    key={ink.id}
                    type="button"
                    aria-label={`Select ${ink.label} ink`}
                    onClick={() =>
                      onSettingsChange({
                        ...settings,
                        penColorOverride: active ? null : ink.hex,
                      })
                    }
                    className={`h-7 w-7 rounded-lg border transition-transform ${
                      active
                        ? 'border-[#4F46E5] ring-2 ring-[#4F46E5]/30 scale-105'
                        : 'border-[#E2E8F0]'
                    }`}
                    style={{ backgroundColor: ink.hex }}
                  />
                );
              })}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            {PAPER_TEMPLATES.map((paper) => {
              const selected = settings.paperTemplateId === paper.id;
              return (
                <button
                  key={paper.id}
                  type="button"
                  onClick={() =>
                    onSettingsChange({
                      ...settings,
                      paperTemplateId: paper.id,
                    })
                  }
                  className={`flex flex-col border-t pt-3 text-left transition-colors ${
                    selected
                      ? 'border-[#4F46E5]'
                      : 'border-[#E2E8F0] hover:border-[#94A3B8]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span
                      className={`text-sm font-semibold ${
                        selected ? 'text-[#4F46E5]' : 'text-[#172033]'
                      }`}
                    >
                      {paper.name}
                    </span>
                    <span
                      className="h-4 w-4 shrink-0 rounded border border-[#CBD5E1]"
                      style={{ backgroundColor: paper.backgroundHex }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-[#64748B]">
                    {paper.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Human Realism, Mistakes & Paper Texture Options */}
        <section
          aria-labelledby="realism-options-heading"
          className="border-t border-[#E2E8F0] pt-6"
        >
          <div>
            <h2
              id="realism-options-heading"
              className="text-lg font-semibold text-[#172033]"
            >
              Human realism, mistakes &amp; paper texture
            </h2>
            <p className="text-xs text-[#64748B]">
              Optional natural imperfections so pages look authentically
              handwritten rather than computer-aligned.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="hw-mistakes-mode"
                className="block text-xs font-medium text-[#64748B]"
              >
                Human mistakes &amp; pen cuts
              </label>
              <select
                id="hw-mistakes-mode"
                value={settings.humanMistakes ?? 'subtle'}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    humanMistakes: e.target.value as HumanMistakesMode,
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:outline-none"
              >
                <option value="none">None — Clean writing only</option>
                <option value="subtle">Subtle — Occasional cut or caret</option>
                <option value="realistic">Natural — More frequent cuts &amp; edits</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="hw-paper-wear"
                className="block text-xs font-medium text-[#64748B]"
              >
                Paper folds &amp; surface texture
              </label>
              <select
                id="hw-paper-wear"
                value={settings.paperWear ?? 'clean'}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    paperWear: e.target.value as PaperWearMode,
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:outline-none"
              >
                <option value="clean">Clean — Print-friendly crisp sheet</option>
                <option value="subtle">Subtle — Grain, curl &amp; varied fold</option>
                <option value="creased">Creased — Deeper folds &amp; fibers</option>
              </select>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#172033] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.naturalMarginDrift ?? true}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    naturalMarginDrift: e.target.checked,
                  })
                }
                className="mt-0.5 rounded border-[#CBD5E1] text-[#4F46E5]"
              />
              <span>
                <strong className="block font-medium">
                  Natural line &amp; margin drift
                </strong>
                <span className="text-[#64748B]">
                  Vary where each line starts and gently tilt baselines so lines
                  do not stack rigidly.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-[#172033] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.inkVariation ?? true}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    inkVariation: e.target.checked,
                  })
                }
                className="mt-0.5 rounded border-[#CBD5E1] text-[#4F46E5]"
              />
              <span>
                <strong className="block font-medium">
                  Pen pressure &amp; ink absorption
                </strong>
                <span className="text-[#64748B]">
                  Vary ink opacity per word and blend strokes naturally into
                  paper fibers.
                </span>
              </span>
            </label>
          </div>

          {(() => {
            const activeTpl = getHandwritingTemplate(
              settings.handwritingTemplateId
            );
            const activeEngine = resolveActiveStrokeEngine(activeTpl, settings);
            const activeBias = resolveActiveNeuralBias(activeTpl, settings);
            return (
              <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[#E2E8F0] pt-4 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label
                    htmlFor="hw-stroke-engine"
                    className="block text-xs font-medium text-[#64748B]"
                  >
                    Handwriting stroke engine
                  </label>
                  <select
                    id="hw-stroke-engine"
                    value={settings.strokeEngineMode ?? 'auto'}
                    onChange={(e) =>
                      onSettingsChange({
                        ...settings,
                        strokeEngineMode: e.target.value as StrokeEngineMode,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:outline-none"
                  >
                    <option value="auto">
                      Style default ({activeTpl.strokeEngine === 'neural-iam' ? 'IAM Neural' : 'Font Ink'})
                    </option>
                    <option value="neural-iam">
                      IAM Neural Strokes (Vector trajectories + nib bleed)
                    </option>
                    <option value="font">
                      Classic Font Ink (Curated cursive fonts)
                    </option>
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label
                    htmlFor="hw-neural-bias"
                    className="block text-xs font-medium text-[#64748B] tabular-nums"
                  >
                    Stroke neatness / bias ({activeBias.toFixed(2)})
                  </label>
                  <input
                    id="hw-neural-bias"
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
                    className="mt-2.5 w-full accent-[#4F46E5]"
                  />
                </div>

                <div className="flex items-end sm:col-span-3">
                  <button
                    type="button"
                    onClick={() => setShowNeuralModal(true)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#4F46E5] hover:bg-indigo-50/70"
                  >
                    <PenTool className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Live Neural Lab</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </section>

        {/* Assignment Header Details & Academic Formatting */}
        <section
          aria-labelledby="header-formatting-heading"
          className="border-t border-[#E2E8F0] pt-6"
        >
          {(() => {
            const activeTemplate = getHandwritingTemplate(
              settings.handwritingTemplateId
            );
            const fmt = resolveFormattingPreset(activeTemplate, settings);
            const qModeValue =
              fmt.questionNumberPlacement === 'inline'
                ? 'inline'
                : fmt.questionNumberStyle === '1)'
                ? 'margin-paren'
                : 'margin-q';

            return (
              <div className="space-y-4">
                <div>
                  <h2
                    id="header-formatting-heading"
                    className="text-lg font-semibold text-[#172033]"
                  >
                    Assignment header &amp; formatting
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Optional student details render in your chosen handwriting
                    style; blank fields are left out automatically.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label
                      htmlFor="hw-student-name"
                      className="block text-xs font-medium text-[#64748B]"
                    >
                      Student name (optional)
                    </label>
                    <input
                      id="hw-student-name"
                      type="text"
                      value={settings.studentName || ''}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          studentName: e.target.value,
                        })
                      }
                      placeholder="Leave blank to omit"
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] placeholder:text-[#94A3B8] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="hw-roll-number"
                      className="block text-xs font-medium text-[#64748B]"
                    >
                      Roll number (optional)
                    </label>
                    <input
                      id="hw-roll-number"
                      type="text"
                      value={settings.rollNumber || ''}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          rollNumber: e.target.value,
                        })
                      }
                      placeholder="e.g., 1051"
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] placeholder:text-[#94A3B8] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="hw-class-section"
                      className="block text-xs font-medium text-[#64748B]"
                    >
                      Class / section (optional)
                    </label>
                    <input
                      id="hw-class-section"
                      type="text"
                      value={settings.classSection || ''}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          classSection: e.target.value,
                        })
                      }
                      placeholder="e.g., CSE-A"
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] placeholder:text-[#94A3B8] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="hw-header-date"
                      className="block text-xs font-medium text-[#64748B]"
                    >
                      Date (optional)
                    </label>
                    <input
                      id="hw-header-date"
                      type="text"
                      value={settings.headerDate || ''}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          headerDate: e.target.value,
                        })
                      }
                      placeholder="e.g., 27/11/2026"
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] placeholder:text-[#94A3B8] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="hw-q-numbering"
                      className="block text-xs font-medium text-[#64748B]"
                    >
                      Question numbering layout
                    </label>
                    <select
                      id="hw-q-numbering"
                      value={qModeValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === 'inline') {
                          onSettingsChange({
                            ...settings,
                            questionNumberPlacement: 'inline',
                            questionNumberStyle: 'Q1.',
                          });
                        } else if (val === 'margin-paren') {
                          onSettingsChange({
                            ...settings,
                            questionNumberPlacement: 'margin',
                            questionNumberStyle: '1)',
                          });
                        } else {
                          onSettingsChange({
                            ...settings,
                            questionNumberPlacement: 'margin',
                            questionNumberStyle: 'Q1.',
                          });
                        }
                      }}
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:outline-none"
                    >
                      <option value="margin-q">Left margin (Q1.)</option>
                      <option value="margin-paren">Left margin (1))</option>
                      <option value="inline">Inline (Q1. text)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                  <label className="flex items-center gap-2.5 text-xs text-[#172033] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fmt.includeAnswerLabel}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          includeAnswerLabel: e.target.checked,
                        })
                      }
                      className="rounded border-[#CBD5E1] text-[#4F46E5]"
                    />
                    <span>Show &ldquo;Ans.&rdquo; label in left margin</span>
                  </label>

                  <label className="flex items-center gap-2.5 text-xs text-[#172033] cursor-pointer">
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
                    <span>Light-cyan highlight on key headings</span>
                  </label>

                  <label className="flex items-center gap-2.5 text-xs text-[#172033] cursor-pointer">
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
                    <span>Render code blocks in handwritten ink</span>
                  </label>

                  <label className="flex items-center gap-2.5 text-xs text-[#172033] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fmt.circledNumbers}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          circledNumbers: e.target.checked,
                        })
                      }
                      className="rounded border-[#CBD5E1] text-[#4F46E5]"
                    />
                    <span>Circle numbered list points (① ② ③)</span>
                  </label>
                </div>
              </div>
            );
          })()}
        </section>

        {/* Page Camera/Scan Filters & PDF Formation */}
        <section
          aria-labelledby="page-filters-heading"
          className="border-t border-[#E2E8F0] pt-6"
        >
          {(() => {
            const resolved = resolvePageFilterSettings(settings);
            const applyPreset = (presetId: Exclude<PageFilterPreset, 'custom'>) => {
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
            const updateCustomFilter = (patch: Partial<AssignmentSettings>) => {
              onSettingsChange({
                ...settings,
                pageFilterPreset: 'custom',
                ...patch,
              });
            };

            return (
              <div className="space-y-4">
                <div>
                  <h2
                    id="page-filters-heading"
                    className="text-lg font-semibold text-[#172033]"
                  >
                    Page camera/scan filters &amp; PDF formation
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Add subtle optical blur, natural desk shadows, scan grain, or
                    photocopy tone so your pages and PDF look authentically
                    photographed or scanned.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                  {PAGE_FILTER_PRESETS.map((preset) => {
                    const active = resolved.preset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.id)}
                        className={`flex flex-col border-t pt-2.5 text-left transition-colors ${
                          active
                            ? 'border-t-2 border-[#4F46E5]'
                            : 'border-[#E2E8F0] hover:border-[#94A3B8]'
                        }`}
                      >
                        <span
                          className={`text-sm font-semibold ${
                            active ? 'text-[#4F46E5]' : 'text-[#172033]'
                          }`}
                        >
                          {preset.label}
                        </span>
                        <span className="mt-0.5 text-xs text-[#64748B]">
                          {preset.description}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="hw-pdf-formation"
                      className="block text-xs font-medium text-[#64748B]"
                    >
                      PDF formation style
                    </label>
                    <select
                      id="hw-pdf-formation"
                      value={resolved.pdfFormationMode}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          pdfFormationMode: e.target.value as PdfFormationMode,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:outline-none"
                    >
                      {PDF_FORMATION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="hw-filter-blur"
                      className="block text-xs font-medium text-[#64748B] tabular-nums"
                    >
                      Optical blur / lens softness ({resolved.blurPx.toFixed(2)} px)
                    </label>
                    <input
                      id="hw-filter-blur"
                      type="range"
                      min={0}
                      max={1.2}
                      step={0.05}
                      value={resolved.blurPx}
                      onChange={(e) =>
                        updateCustomFilter({
                          filterBlurPx: Number(e.target.value),
                        })
                      }
                      className="mt-2.5 w-full accent-[#4F46E5]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="hw-filter-shadow"
                      className="block text-xs font-medium text-[#64748B] tabular-nums"
                    >
                      Desk shadow &amp; light falloff (
                      {Math.round(resolved.lightingShadow * 100)}%)
                    </label>
                    <input
                      id="hw-filter-shadow"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={resolved.lightingShadow}
                      onChange={(e) =>
                        updateCustomFilter({
                          filterLightingShadow: Number(e.target.value),
                        })
                      }
                      className="mt-2 w-full accent-[#4F46E5]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="hw-filter-noise"
                      className="block text-xs font-medium text-[#64748B] tabular-nums"
                    >
                      Camera &amp; scan grain ({Math.round(resolved.noise * 100)}%)
                    </label>
                    <input
                      id="hw-filter-noise"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={resolved.noise}
                      onChange={(e) =>
                        updateCustomFilter({
                          filterNoise: Number(e.target.value),
                        })
                      }
                      className="mt-2 w-full accent-[#4F46E5]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="hw-filter-contrast"
                      className="block text-xs font-medium text-[#64748B] tabular-nums"
                    >
                      Scan contrast ({resolved.contrast.toFixed(2)}×)
                    </label>
                    <input
                      id="hw-filter-contrast"
                      type="range"
                      min={0.85}
                      max={1.35}
                      step={0.02}
                      value={resolved.contrast}
                      onChange={(e) =>
                        updateCustomFilter({
                          filterContrast: Number(e.target.value),
                        })
                      }
                      className="mt-2 w-full accent-[#4F46E5]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="hw-filter-warmth"
                      className="block text-xs font-medium text-[#64748B] tabular-nums"
                    >
                      Lighting warmth ({resolved.warmth > 0 ? `+${resolved.warmth}` : resolved.warmth})
                    </label>
                    <input
                      id="hw-filter-warmth"
                      type="range"
                      min={-20}
                      max={25}
                      step={1}
                      value={resolved.warmth}
                      onChange={(e) =>
                        updateCustomFilter({
                          filterWarmth: Number(e.target.value),
                        })
                      }
                      className="mt-2 w-full accent-[#4F46E5]"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2.5 text-xs text-[#172033] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={resolved.pageTilt}
                    onChange={(e) =>
                      updateCustomFilter({ filterPageTilt: e.target.checked })
                    }
                    className="rounded border-[#CBD5E1] text-[#4F46E5]"
                  />
                  <span>
                    Subtle per-page scan skew (varies slight paper angle across pages)
                  </span>
                </label>
              </div>
            );
          })()}
        </section>

        {/* Advanced Paper & Margin Customization (open hairline disclosure) */}
        <section className="border-t border-[#E2E8F0] pt-5">
          <button
            type="button"
            aria-expanded={showAdvancedPageSettings}
            onClick={() => setShowAdvancedPageSettings((prev) => !prev)}
            className="flex w-full items-center justify-between text-left"
          >
            <div className="flex items-center gap-2">
              <SlidersHorizontal
                className="h-4 w-4 text-[#4F46E5]"
                aria-hidden="true"
              />
              <span className="text-sm font-semibold text-[#172033]">
                Page size, margins &amp; header customization
              </span>
            </div>
            <span className="text-xs font-medium text-[#4F46E5]">
              {showAdvancedPageSettings ? 'Hide' : 'Customize'}
            </span>
          </button>

          {showAdvancedPageSettings && (
            <div className="mt-4 grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="hw-page-size"
                  className="block text-xs font-medium text-[#64748B]"
                >
                  Page size
                </label>
                <select
                  id="hw-page-size"
                  value={settings.pageSize}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      pageSize: e.target.value as PageSize,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033]"
                >
                  <option value="A4">A4 (210 × 297 mm)</option>
                  <option value="Letter">US Letter (215.9 × 279.4 mm)</option>
                  <option value="Custom">Custom dimensions (mm)</option>
                </select>
              </div>

              <div className="sm:col-span-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <span className="block text-xs font-medium text-[#64748B]">
                    Page numbers
                  </span>
                  <div className="mt-1 flex items-center gap-1 rounded-lg bg-[#F1F5F9] p-1">
                    <button
                      type="button"
                      onClick={() =>
                        onSettingsChange({
                          ...settings,
                          pageNumberPosition:
                            settings.pageNumberPosition === 'none'
                              ? 'bottom-right'
                              : settings.pageNumberPosition,
                        })
                      }
                      className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        settings.pageNumberPosition !== 'none'
                          ? 'bg-white text-[#172033] shadow-sm'
                          : 'text-[#64748B] hover:text-[#172033]'
                      }`}
                    >
                      Keep
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSettingsChange({
                          ...settings,
                          pageNumberPosition: 'none',
                        })
                      }
                      className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        settings.pageNumberPosition === 'none'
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
                    htmlFor="hw-page-num-pos"
                    className="block text-xs font-medium text-[#64748B]"
                  >
                    Page number position
                  </label>
                  <select
                    id="hw-page-num-pos"
                    disabled={settings.pageNumberPosition === 'none'}
                    value={settings.pageNumberPosition}
                    onChange={(e) =>
                      onSettingsChange({
                        ...settings,
                        pageNumberPosition: e.target.value as PageNumberPosition,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
                  >
                    <option value="bottom-right">Bottom right</option>
                    <option value="bottom-center">Bottom center</option>
                    <option value="top-right">Top right</option>
                    <option value="none">Removed</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="hw-start-page-num"
                    className="block text-xs font-medium text-[#64748B]"
                  >
                    Start at page #
                  </label>
                  <input
                    id="hw-start-page-num"
                    type="number"
                    min={1}
                    max={9999}
                    disabled={settings.pageNumberPosition === 'none'}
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
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] tabular-nums disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
                  />
                </div>
              </div>

              {settings.pageSize === 'Custom' && (
                <>
                  <div>
                    <label
                      htmlFor="hw-custom-width"
                      className="block text-xs font-medium text-[#64748B]"
                    >
                      Custom width (mm)
                    </label>
                    <input
                      id="hw-custom-width"
                      type="number"
                      min={120}
                      max={420}
                      value={settings.customWidthMm}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          customWidthMm: Number(e.target.value) || 210,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="hw-custom-height"
                      className="block text-xs font-medium text-[#64748B]"
                    >
                      Custom height (mm)
                    </label>
                    <input
                      id="hw-custom-height"
                      type="number"
                      min={160}
                      max={594}
                      value={settings.customHeightMm}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          customHeightMm: Number(e.target.value) || 297,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="hw-line-spacing"
                  className="block text-xs font-medium text-[#64748B]"
                >
                  Line spacing ({settings.lineSpacingMultiplier.toFixed(2)}×)
                </label>
                <input
                  id="hw-line-spacing"
                  type="range"
                  min={0.85}
                  max={1.3}
                  step={0.05}
                  value={settings.lineSpacingMultiplier}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      lineSpacingMultiplier: Number(e.target.value),
                    })
                  }
                  className="mt-2 w-full accent-[#4F46E5]"
                />
              </div>

              <div>
                <label
                  htmlFor="hw-header-title"
                  className="block text-xs font-medium text-[#64748B]"
                >
                  Header title
                </label>
                <input
                  id="hw-header-title"
                  type="text"
                  value={settings.headerTitle}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      headerTitle: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm text-[#172033]"
                />
              </div>

              <div className="grid grid-cols-4 gap-2 sm:col-span-2">
                {(
                  [
                    ['top', 'Top (mm)'],
                    ['right', 'Right'],
                    ['bottom', 'Bottom'],
                    ['left', 'Left'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <label
                      htmlFor={`hw-margin-${key}`}
                      className="block text-[11px] font-medium text-[#64748B]"
                    >
                      {label}
                    </label>
                    <input
                      id={`hw-margin-${key}`}
                      type="number"
                      min={key === 'top' || key === 'bottom' ? 4 : 6}
                      max={45}
                      value={settings.margins[key]}
                      onChange={(e) =>
                        onSettingsChange({
                          ...settings,
                          margins: {
                            ...settings.margins,
                            [key]: Number(e.target.value) || 10,
                          },
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-2 py-1.5 text-xs tabular-nums"
                    />
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-6 sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172033] cursor-pointer">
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
                  <span>Show left margin line</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172033] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.showHeader}
                    onChange={(e) =>
                      onSettingsChange({
                        ...settings,
                        showHeader: e.target.checked,
                      })
                    }
                    className="rounded border-[#CBD5E1] text-[#4F46E5]"
                  />
                  <span>Include header on page</span>
                </label>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Right 30% Open Column */}
      <aside className="space-y-5 border-t border-[#E2E8F0] pt-6 lg:col-span-4 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0">
        <div>
          <h3 className="text-base font-semibold text-[#172033]">
            Output page count
          </h3>
          <p className="mt-1 text-xs text-[#64748B]">
            Choose how many handwritten pages to generate. Never shrinks text
            below readable limits.
          </p>

          <div className="mt-4 space-y-2.5">
            {(
              [
                { id: 'auto', label: 'Automatic page count' },
                { id: 'exact', label: 'Exact page count' },
                { id: 'min', label: 'Minimum page count' },
                { id: 'max', label: 'Maximum page count' },
              ] as const
            ).map((opt) => (
              <label
                key={opt.id}
                className="flex items-center gap-2 text-sm text-[#172033] cursor-pointer"
              >
                <input
                  type="radio"
                  name="output-page-mode"
                  checked={settings.pageCountMode === opt.id}
                  onChange={() =>
                    onSettingsChange({
                      ...settings,
                      pageCountMode: opt.id as PageCountMode,
                    })
                  }
                  className="text-[#4F46E5] focus:ring-[#4F46E5]"
                />
                <span>{opt.label}</span>
              </label>
            ))}

            {settings.pageCountMode !== 'auto' && (
              <div className="pt-1">
                <label
                  htmlFor="target-output-pages"
                  className="block text-xs font-medium text-[#64748B]"
                >
                  Target output pages
                </label>
                <input
                  id="target-output-pages"
                  type="number"
                  min={1}
                  max={50}
                  value={settings.targetPageCount}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      targetPageCount: Math.max(
                        1,
                        parseInt(e.target.value, 10) || 1
                      ),
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm font-medium text-[#172033] tabular-nums focus:border-[#4F46E5] focus:outline-none"
                />
              </div>
            )}
          </div>

          <div
            className={`mt-5 border-l-2 pl-3.5 py-0.5 ${
              fitResult.fits ? 'border-[#16A34A]' : 'border-[#D97706]'
            }`}
          >
            <div className="flex items-start gap-2">
              {fitResult.fits ? (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]"
                  aria-hidden="true"
                />
              ) : (
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]"
                  aria-hidden="true"
                />
              )}
              <div>
                <div className="text-xs font-semibold text-[#172033] tabular-nums">
                  Estimated output: {fitResult.estimatedPages}{' '}
                  {fitResult.estimatedPages === 1 ? 'page' : 'pages'}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  {fitResult.message}
                </p>
                {fitResult.suggestions.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-[#64748B]">
                    {fitResult.suggestions.map((sug, idx) => (
                      <li key={idx}>{sug}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-[#E2E8F0] pt-5 space-y-2">
          <button
            type="button"
            onClick={onContinue}
            className="w-full rounded-lg bg-[#4F46E5] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4338CA]"
          >
            Preview &amp; Export
          </button>
          <button
            type="button"
            onClick={onBack}
            className="w-full rounded-lg px-4 py-2 text-sm font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]"
          >
            Back to Answers
          </button>
        </div>
      </aside>

      <NeuralSynthesizerModal
        open={showNeuralModal}
        onClose={() => setShowNeuralModal(false)}
        initialBias={resolveActiveNeuralBias(
          getHandwritingTemplate(settings.handwritingTemplateId),
          settings
        )}
        initialInkColor={
          settings.penColorOverride ||
          getHandwritingTemplate(settings.handwritingTemplateId).penColor
        }
        onApplyToAssignment={(chosenBias) =>
          onSettingsChange({
            ...settings,
            strokeEngineMode: 'neural-iam',
            neuralBias: chosenBias,
          })
        }
      />
    </div>
  );
}
