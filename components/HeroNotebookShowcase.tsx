'use client';

import React, { useState } from 'react';
import HandwrittenSamplePreview from './HandwrittenSamplePreview';

const HERO_PRESETS = [
  { id: 'neat-student', label: 'Neat Student', paperId: 'slightly-gray-ruled' },
  { id: 'natural-cursive', label: 'Natural Cursive', paperId: 'cream-notebook' },
  { id: 'compact-notes', label: 'Compact Notes', paperId: 'assignment-sheet' },
];

export default function HeroNotebookShowcase() {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const current = HERO_PRESETS[selectedIdx];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0]">
        <span className="pb-2 text-xs font-medium text-[#64748B]">
          Live rendered sample
        </span>
        <div
          role="tablist"
          aria-label="Preview handwriting style"
          className="-mb-px flex items-center gap-4"
        >
          {HERO_PRESETS.map((preset, idx) => (
            <button
              key={preset.id}
              type="button"
              role="tab"
              aria-selected={selectedIdx === idx}
              onClick={() => setSelectedIdx(idx)}
              className={`border-b-2 pb-2 text-xs font-medium whitespace-nowrap transition-colors ${
                selectedIdx === idx
                  ? 'border-[#4F46E5] text-[#4F46E5]'
                  : 'border-transparent text-[#64748B] hover:text-[#172033]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <HandwrittenSamplePreview
        templateId={current.id}
        paperId={current.paperId}
        halfSheet
        testId="hero-handwriting-canvas"
      />
    </div>
  );
}
