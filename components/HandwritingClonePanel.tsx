'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Upload,
  Loader2,
  Trash2,
  AlertTriangle,
  FileImage,
} from 'lucide-react';
import {
  AssignmentSettings,
  ClonedHandwritingConfig,
  ClonedPageRenderMode,
} from '@/lib/types';
import { processHandwritingCloneSource } from '@/lib/handwriting-clone-browser';

interface HandwritingClonePanelProps {
  settings: AssignmentSettings;
  onSettingsChange: (next: AssignmentSettings) => void;
  compact?: boolean;
}

const DEMO_SAMPLE_URL =
  '/assets/aistudio/Screenshot_20261202-125131.Drive_e35180e7.png';

export default function HandwritingClonePanel({
  settings,
  onSettingsChange,
  compact = false,
}: HandwritingClonePanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  const activeCloneTokenRef = useRef(0);

  const clone = settings.clonedHandwriting;
  const isActive = Boolean(clone?.enabled);

  const applyCloneConfig = (
    config: ClonedHandwritingConfig,
    baseSettings: AssignmentSettings
  ) => {
    onSettingsChange({
      ...baseSettings,
      handwritingTemplateId: config.baseTemplateId,
      penColorOverride: null,
      showLeftMarginLine: config.hasLeftMarginRule,
      questionNumberStyle:
        config.questionNumberStyle ?? baseSettings.questionNumberStyle,
      includeAnswerLabel:
        typeof config.includeAnswerLabel === 'boolean'
          ? config.includeAnswerLabel
          : baseSettings.includeAnswerLabel,
      highlightHeadings:
        config.highlightHeadings ?? baseSettings.highlightHeadings,
      clonedHandwriting: config,
    });
  };

  const handleRunClone = async (source: File | string, label?: string) => {
    setErrorMsg(null);
    setProcessing(true);
    const token = ++activeCloneTokenRef.current;
    try {
      const result = await processHandwritingCloneSource({
        source,
        fileName: label,
        renderMode: settingsRef.current.clonedHandwriting?.renderMode ?? 'exact-page',
        onVisionRefined: (refined) => {
          if (activeCloneTokenRef.current !== token) return;
          const latest = settingsRef.current;
          if (!latest.clonedHandwriting?.enabled) return;
          applyCloneConfig(
            {
              ...refined,
              renderMode: latest.clonedHandwriting.renderMode,
            },
            latest
          );
        },
      });
      if (activeCloneTokenRef.current === token) {
        applyCloneConfig(result, settingsRef.current);
      }
    } catch {
      setErrorMsg(
        'Could not process that handwriting image. Please upload a clear PNG or JPG page.'
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleModeChange = (mode: ClonedPageRenderMode) => {
    if (!clone) return;
    onSettingsChange({
      ...settings,
      clonedHandwriting: {
        ...clone,
        renderMode: mode,
      },
    });
  };

  const handleClearClone = () => {
    activeCloneTokenRef.current++;
    onSettingsChange({
      ...settings,
      clonedHandwriting: null,
    });
  };

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleRunClone(file, file.name);
          e.target.value = '';
        }}
        className="sr-only"
        aria-label="Upload handwriting sample PNG or JPG to clone"
      />

      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3
            id={compact ? undefined : 'clone-handwriting-heading'}
            className={`${
              compact ? 'text-xs' : 'text-lg'
            } font-semibold text-[#172033]`}
          >
            Clone my handwriting &amp; page
          </h3>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Upload a PNG/photo of your own handwritten notebook page to write your
            assignment on that exact cleaned sheet or matching page style in the
            same ink, slant, and ruling rhythm.
          </p>
        </div>

        {isActive && (
          <button
            type="button"
            onClick={handleClearClone}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#DC2626] hover:bg-red-50 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Remove clone</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={processing}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5] px-3 py-2 text-xs font-medium text-white hover:bg-[#4338CA] disabled:opacity-50 whitespace-nowrap"
        >
          {processing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>
            {processing
              ? 'Analyzing page & ink...'
              : isActive
              ? 'Replace sample PNG'
              : 'Upload sample PNG'}
          </span>
        </button>

        <button
          type="button"
          disabled={processing}
          onClick={() =>
            handleRunClone(DEMO_SAMPLE_URL, 'Sample_Student_Page.png')
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#172033] hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap"
        >
          <FileImage className="h-3.5 w-3.5 text-[#4F46E5]" aria-hidden="true" />
          <span>Load sample page to clone</span>
        </button>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-[#DC2626]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isActive && clone && (
        <div className="space-y-3 border-t border-[#E2E8F0] pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#172033]">
              <Sparkles className="h-3.5 w-3.5 text-[#4F46E5] shrink-0" />
              <span className="font-medium truncate max-w-[220px]">
                {clone.sourceFileName}
              </span>
              <span
                className="inline-block h-3 w-3 rounded-full border border-black/15 shrink-0"
                style={{ backgroundColor: clone.extractedInkHex }}
                title={`Extracted ink ${clone.extractedInkHex}`}
              />
              <span className="text-[11px] text-[#64748B] tabular-nums">
                {clone.fontSizePx}px · {clone.slantDegrees.toFixed(1)}°
              </span>
            </div>

            <div className="inline-flex items-center gap-1 rounded-lg bg-[#F1F5F9] p-0.5">
              <button
                type="button"
                aria-pressed={clone.renderMode === 'exact-page'}
                onClick={() => handleModeChange('exact-page')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  clone.renderMode === 'exact-page'
                    ? 'bg-white text-[#172033] shadow-sm'
                    : 'text-[#64748B] hover:text-[#172033]'
                }`}
              >
                Exact uploaded page
              </button>
              <button
                type="button"
                aria-pressed={clone.renderMode === 'same-style-paper'}
                onClick={() => handleModeChange('same-style-paper')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  clone.renderMode === 'same-style-paper'
                    ? 'bg-white text-[#172033] shadow-sm'
                    : 'text-[#64748B] hover:text-[#172033]'
                }`}
              >
                Same page style
              </button>
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-[#64748B]">
            {clone.summary}
          </p>

          {!compact && clone.cleanedPageDataUrl && (
            <div className="flex items-center gap-4 pt-1">
              {clone.sourcePreviewDataUrl && (
                <div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={clone.sourcePreviewDataUrl}
                    alt="Uploaded handwriting reference"
                    className="h-24 w-18 rounded border border-[#E2E8F0] object-cover"
                  />
                  <span className="mt-1 block text-[10px] text-[#64748B]">
                    Uploaded sheet
                  </span>
                </div>
              )}
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={clone.cleanedPageDataUrl}
                  alt="Cleaned cloned blank page"
                  className="h-24 w-18 rounded border border-[#E2E8F0] object-cover"
                />
                <span className="mt-1 block text-[10px] text-[#64748B]">
                  Cleaned page base
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
