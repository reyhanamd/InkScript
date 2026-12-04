'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Heart, Search, Check, ArrowRight, PenTool } from 'lucide-react';
import TopNav from '@/components/TopNav';
import Footer from '@/components/Footer';
import HandwrittenSamplePreview from '@/components/HandwrittenSamplePreview';
import NeuralSynthesizerModal from '@/components/NeuralSynthesizerModal';
import {
  HANDWRITING_CATEGORIES,
  HANDWRITING_TEMPLATES,
  PAPER_TEMPLATES,
  PEN_INK_PRESETS,
  getHandwritingTemplate,
} from '@/lib/templates';
import { deriveStyleAnalysis } from '@/lib/handwriting-analysis';
import {
  loadFavoriteTemplateIds,
  toggleFavoriteTemplateId,
} from '@/lib/storage';
import { HandwritingCategory } from '@/lib/types';

export default function HandwritingLibraryPage() {
  const [selectedCategory, setSelectedCategory] = useState<
    'all' | 'favorites' | HandwritingCategory
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [customPreviewText, setCustomPreviewText] = useState('');
  const [paperId, setPaperId] = useState('standard-ruled');
  const [penColor, setPenColor] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [selectedStyleId, setSelectedStyleId] = useState('neat-student');
  const [neuralModalOpen, setNeuralModalOpen] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setFavorites(loadFavoriteTemplateIds());
    });
    return () => {
      active = false;
    };
  }, []);

  const filteredTemplates = useMemo(() => {
    return HANDWRITING_TEMPLATES.filter((t) => {
      if (selectedCategory === 'favorites' && !favorites.includes(t.id)) {
        return false;
      }
      if (
        selectedCategory !== 'all' &&
        selectedCategory !== 'favorites' &&
        t.category !== selectedCategory
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          t.name.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [selectedCategory, favorites, searchQuery]);

  const handleFavoriteToggle = (id: string) => {
    const next = toggleFavoriteTemplateId(id);
    setFavorites(next);
  };

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#172033]">
      <TopNav />

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:py-10">
        <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-6 md:flex-row md:items-end">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#172033] sm:text-[28px]">
              Handwriting template library
            </h1>
            <p className="mt-1.5 text-sm text-[#64748B]">
              Preview {HANDWRITING_TEMPLATES.length} authentic handwriting templates across 10 styles and test
              them on any notebook paper before opening the workspace.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setNeuralModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm font-medium text-[#4F46E5] hover:bg-indigo-50/70 whitespace-nowrap"
            >
              <PenTool className="h-4 w-4" aria-hidden="true" />
              <span>Test Live Neural LSTM</span>
            </button>
            <Link
              href={`/workspace?style=${encodeURIComponent(selectedStyleId)}`}
              className="inline-flex items-center gap-2 rounded-lg bg-[#4F46E5] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4338CA] whitespace-nowrap"
            >
              <span>Use selected style</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Open Customization Strip (no outer box) */}
        <section
          aria-label="Preview customization"
          className="grid grid-cols-1 gap-4 border-b border-[#E2E8F0] py-5 md:grid-cols-12"
        >
          <div className="md:col-span-5">
            <label
              htmlFor="custom-preview-input"
              className="block text-xs font-medium text-[#64748B]"
            >
              Custom sample text
            </label>
            <input
              id="custom-preview-input"
              type="text"
              value={customPreviewText}
              onChange={(e) => setCustomPreviewText(e.target.value)}
              placeholder="Type your own sentence to preview..."
              className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] placeholder:text-[#94A3B8] focus:border-[#4F46E5] focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="library-paper-select"
              className="block text-xs font-medium text-[#64748B]"
            >
              Notebook paper
            </label>
            <select
              id="library-paper-select"
              value={paperId}
              onChange={(e) => setPaperId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:outline-none"
            >
              {PAPER_TEMPLATES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="library-search-input"
              className="block text-xs font-medium text-[#64748B]"
            >
              Search styles &amp; pen ink
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  id="library-search-input"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search style..."
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white py-2 pl-9 pr-3 text-sm text-[#172033] placeholder:text-[#94A3B8] focus:border-[#4F46E5] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {PEN_INK_PRESETS.slice(0, 3).map((ink) => (
                  <button
                    key={ink.id}
                    type="button"
                    aria-label={`Use ${ink.label} ink`}
                    onClick={() =>
                      setPenColor((prev) => (prev === ink.hex ? null : ink.hex))
                    }
                    className={`h-8 w-8 rounded-lg border transition-transform ${
                      penColor === ink.hex
                        ? 'border-[#4F46E5] ring-2 ring-[#4F46E5]/30 scale-105'
                        : 'border-[#E2E8F0]'
                    }`}
                    style={{ backgroundColor: ink.hex }}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Handwriting categories"
          className="mt-5 flex flex-nowrap items-center gap-5 overflow-x-auto border-b border-[#E2E8F0]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === 'all'}
            onClick={() => setSelectedCategory('all')}
            className={`border-b-2 pb-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
              selectedCategory === 'all'
                ? 'border-[#4F46E5] text-[#4F46E5]'
                : 'border-transparent text-[#64748B] hover:text-[#172033]'
            }`}
          >
            All styles ({HANDWRITING_TEMPLATES.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === 'favorites'}
            onClick={() => setSelectedCategory('favorites')}
            className={`inline-flex items-center gap-1.5 border-b-2 pb-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
              selectedCategory === 'favorites'
                ? 'border-[#4F46E5] text-[#4F46E5]'
                : 'border-transparent text-[#64748B] hover:text-[#172033]'
            }`}
          >
            <Heart className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Favorites ({favorites.length})</span>
          </button>
          {HANDWRITING_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={selectedCategory === cat}
              onClick={() => setSelectedCategory(cat)}
              className={`border-b-2 pb-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
                selectedCategory === cat
                  ? 'border-[#4F46E5] text-[#4F46E5]'
                  : 'border-transparent text-[#64748B] hover:text-[#172033]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Open Hairline Grid (minimized box styling) */}
        {filteredTemplates.length === 0 ? (
          <div className="mt-10 py-12 text-center">
            <p className="text-base font-medium text-[#172033]">
              No handwriting styles match this filter.
            </p>
            <p className="mt-1 text-sm text-[#64748B]">
              Try clearing your search or switching back to all styles.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('all');
                setSearchQuery('');
              }}
              className="mt-4 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#172033] hover:bg-[#F8FAFC]"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-8 md:grid-cols-2">
            {filteredTemplates.map((tpl) => {
              const isSelected = selectedStyleId === tpl.id;
              const isFav = favorites.includes(tpl.id);
              const analysis = deriveStyleAnalysis(tpl);
              const activePaperId =
                paperId === 'standard-ruled' && tpl.recommendedPaperId
                  ? tpl.recommendedPaperId
                  : paperId;
              return (
                <article
                  key={tpl.id}
                  className={`flex flex-col justify-between border-t pt-5 ${
                    isSelected
                      ? 'border-t-2 border-[#4F46E5]'
                      : tpl.referenceInspired
                      ? 'border-t-2 border-[#312E81]/35'
                      : 'border-[#E2E8F0]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold text-[#172033]">
                            {tpl.name}
                          </h2>
                          {tpl.referenceBadge && (
                            <span className="text-[11px] font-semibold text-[#4F46E5]">
                              · {tpl.referenceBadge}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                          <span>{tpl.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">
                            {tpl.writingDensity} density
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            ~{tpl.charsPerLineApprox} chars/line
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        aria-label={
                          isFav
                            ? `Remove ${tpl.name} from favorites`
                            : `Favorite ${tpl.name}`
                        }
                        onClick={() => handleFavoriteToggle(tpl.id)}
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors ${
                          isFav
                            ? 'text-[#4F46E5] hover:bg-indigo-50/70'
                            : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]'
                        }`}
                      >
                        <Heart
                          className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`}
                        />
                      </button>
                    </div>

                    <p className="mt-2 text-sm text-[#64748B]">
                      {tpl.description}
                    </p>

                    {tpl.referenceInspired && (
                      <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1 border-l-2 border-[#E2E8F0] pl-3 text-[11px] text-[#64748B]">
                        <div>
                          <dt className="inline font-medium text-[#172033]">Slant: </dt>
                          <dd className="inline">{analysis.letterSlant}</dd>
                        </div>
                        <div>
                          <dt className="inline font-medium text-[#172033]">Ink: </dt>
                          <dd className="inline">{analysis.penColor}</dd>
                        </div>
                        <div>
                          <dt className="inline font-medium text-[#172033]">Joins: </dt>
                          <dd className="inline">{analysis.letterConnections}</dd>
                        </div>
                        <div>
                          <dt className="inline font-medium text-[#172033]">Headings: </dt>
                          <dd className="inline">{analysis.headingAppearance}</dd>
                        </div>
                      </dl>
                    )}

                    <div className="mt-3.5">
                      <HandwrittenSamplePreview
                        templateId={tpl.id}
                        paperId={activePaperId}
                        penColor={penColor}
                        customText={customPreviewText || undefined}
                        compact
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="text-xs text-[#64748B]">
                      Languages: {tpl.supportedLanguages.join(', ')}
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedStyleId(tpl.id)}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                          isSelected
                            ? 'bg-[#4F46E5] text-white'
                            : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]'
                        }`}
                      >
                        {isSelected && <Check className="h-3.5 w-3.5" />}
                        <span>{isSelected ? 'Selected' : 'Select'}</span>
                      </button>
                      <Link
                        href={`/workspace?style=${encodeURIComponent(tpl.id)}`}
                        className="text-xs font-medium text-[#4F46E5] hover:underline whitespace-nowrap"
                      >
                        Open in workspace
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <Footer />

      <NeuralSynthesizerModal
        open={neuralModalOpen}
        onClose={() => setNeuralModalOpen(false)}
        initialBias={
          getHandwritingTemplate(selectedStyleId).neuralBias ?? 1.4
        }
        initialInkColor={
          penColor || getHandwritingTemplate(selectedStyleId).penColor
        }
      />
    </div>
  );
}
