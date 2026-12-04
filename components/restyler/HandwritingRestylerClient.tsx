'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Upload,
  Sparkles,
  Download,
  Image as ImageIcon,
  Printer,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  RefreshCw,
  Loader2,
  AlertTriangle,
  FilePlus2,
  Trash2,
} from 'lucide-react';
import {
  AssignmentSettings,
  HumanMistakesMode,
  PageCountMode,
  PageFilterPreset,
  PageNumberPosition,
  PaperWearMode,
  ParsedDocumentResponse,
  PdfFormationMode,
  StrokeEngineMode,
} from '@/lib/types';
import {
  DEFAULT_ASSIGNMENT_SETTINGS,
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
import { evaluatePageFit } from '@/lib/page-fitting';
import {
  PageRenderCache,
  createCanvasTextMeasurer,
  ensureTemplateFontLoaded,
  renderPageToCanvas,
  resolveActiveNeuralBias,
  resolveActiveStrokeEngine,
} from '@/lib/handwriting-renderer';
import { getDisplayPageNumberInfo } from '@/lib/page-numbering';
import {
  SAMPLE_HANDWRITTEN_OCR_TEXT,
  buildRestyledDocumentBlocks,
  extractHeaderMetadataFromNotes,
  normalizeRestyledMarkdown,
} from '@/lib/restyler-utils';
import { runOcrOnImageFile, runOcrOnPdfPages } from '@/lib/client-ocr';
import {
  downloadSinglePagePng,
  exportAssignmentToPdf,
  printAssignmentPages,
} from '@/lib/pdf-export';
import { resolveClonedTemplates } from '@/lib/handwriting-clone';
import HandwritingClonePanel from '@/components/HandwritingClonePanel';

interface UploadedSourceImage {
  name: string;
  previewUrl: string;
}

const PEN_INK_SWATCHES = [
  { label: 'Style default', value: null },
  { label: 'Fine blue', value: '#1D4ED8' },
  { label: 'Dark ink blue', value: '#1E3A8A' },
  { label: 'Blue-gray', value: '#263B59' },
  { label: 'Deep black', value: '#111827' },
  { label: 'Teal ink', value: '#0F766E' },
] as const;

export default function HandwritingRestylerClient() {
  const searchParams = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cacheRef = useRef<PageRenderCache>(new PageRenderCache());

  const isAutostart = searchParams.get('autostart') === '1';
  const initialSample = isAutostart
    ? extractHeaderMetadataFromNotes(SAMPLE_HANDWRITTEN_OCR_TEXT)
    : null;

  const [sourceImages, setSourceImages] = useState<UploadedSourceImage[]>([]);
  const [sourceFileLabel, setSourceFileLabel] = useState<string | null>(() =>
    isAutostart ? 'Sample_Handwritten_Notes.jpg' : null
  );
  const [notesText, setNotesText] = useState<string>(() =>
    initialSample ? initialSample.bodyText : ''
  );
  const [cleanupMode, setCleanupMode] = useState<
    'clean-structure' | 'exact-preserve'
  >('clean-structure');

  const [ocrStatus, setOcrStatus] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [aiCleaning, setAiCleaning] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(() =>
    isAutostart ? 'Loaded sample handwritten notes ready to restyle.' : null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [settings, setSettings] = useState<AssignmentSettings>(() => ({
    ...DEFAULT_ASSIGNMENT_SETTINGS,
    headerTitle: initialSample
      ? initialSample.title
      : 'Restyled Handwritten Assignment',
    headerDate: initialSample ? initialSample.date : '',
    handwritingTemplateId: 'fine-cursive-assignment',
    paperTemplateId: 'standard-ruled',
    pageNumberPosition: 'bottom-right',
    startPageNumber: 1,
  }));
  const [lastVisiblePagePos, setLastVisiblePagePos] = useState<
    Exclude<PageNumberPosition, 'none'>
  >('bottom-right');

  const [fontReadyTick, setFontReadyTick] = useState(0);
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [zoom, setZoom] = useState(0.85);
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState(false);

  const loadSampleHandwriting = () => {
    const meta = extractHeaderMetadataFromNotes(SAMPLE_HANDWRITTEN_OCR_TEXT);
    setSourceImages([]);
    setSourceFileLabel('Sample_Handwritten_Notes.jpg');
    setNotesText(meta.bodyText);
    setSettings((prev) => ({
      ...prev,
      headerTitle: meta.title,
      headerDate: meta.date,
    }));
    setAiNote('Loaded sample handwritten notes ready to restyle.');
    setErrorMsg(null);
    setCurrentPageIdx(0);
  };

  // Revoke object URLs cleanly on unmount
  useEffect(() => {
    return () => {
      sourceImages.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    };
  }, [sourceImages]);

  const template = useMemo(
    () => getHandwritingTemplate(settings.handwritingTemplateId),
    [settings.handwritingTemplateId]
  );
  const paper = useMemo(
    () => getPaperTemplate(settings.paperTemplateId),
    [settings.paperTemplateId]
  );

  useEffect(() => {
    let active = true;
    ensureTemplateFontLoaded(template).then(() => {
      if (active) setFontReadyTick((t) => t + 1);
    });
    return () => {
      active = false;
    };
  }, [template]);

  const layoutEvaluation = useMemo(() => {
    void fontReadyTick;
    const resolvedClone = resolveClonedTemplates(template, paper, settings);
    const formatting = resolveFormattingPreset(resolvedClone.template, settings);
    const bodyText =
      notesText.trim() ||
      'Upload handwritten assignment photos or a scanned PDF on the left—or click "Load sample notes"—to preview your rewritten handwritten pages here.';
    const blocks = buildRestyledDocumentBlocks(bodyText, formatting);
    const measureFn = createCanvasTextMeasurer(resolvedClone.template, settings);
    return evaluatePageFit(
      blocks,
      resolvedClone.template,
      resolvedClone.paper,
      settings,
      measureFn
    );
  }, [notesText, template, paper, settings, fontReadyTick]);

  const pages = layoutEvaluation.pages;
  const geometry = layoutEvaluation.geometry;
  const safeIdx = Math.min(currentPageIdx, Math.max(0, pages.length - 1));
  const currentPage = pages[safeIdx];

  useEffect(() => {
    const canvas = canvasRef.current;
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
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Preview render hit a temporary error.'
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
    const renderThumbs = async () => {
      const next: Record<number, string> = {};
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
          next[p.pageNumber] = cached;
        } else {
          await renderPageToCanvas(
            offscreen,
            p,
            pages.length,
            geometry,
            template,
            paper,
            settings,
            0.42
          );
          if (cancelled) return;
          const url = offscreen.toDataURL('image/jpeg', 0.65);
          cacheRef.current.set(key, url);
          next[p.pageNumber] = url;
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
      }
      if (!cancelled) setThumbnails(next);
    };
    const timer = setTimeout(() => {
      void renderThumbs();
    }, 240);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pages, geometry, template, paper, settings]);

  const runAiCleanup = async (
    rawTextToClean: string,
    modeOverride?: 'clean-structure' | 'exact-preserve',
    fileName?: string
  ) => {
    if (!rawTextToClean.trim()) return;
    setAiCleaning(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/nvidia/restyle-handwriting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: rawTextToClean,
          fileName: fileName || sourceFileLabel || undefined,
          mode: modeOverride ?? cleanupMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not clean handwritten text.');
        return;
      }
      if (typeof data?.cleanedText === 'string' && data.cleanedText.trim()) {
        const meta = extractHeaderMetadataFromNotes(data.cleanedText);
        setNotesText(meta.bodyText || data.cleanedText);
        if (meta.title !== 'Restyled Handwritten Assignment') {
          setSettings((prev) => ({
            ...prev,
            headerTitle: meta.title,
            headerDate: meta.date || prev.headerDate,
          }));
        }
        setAiNote(
          data.aiEnhanced
            ? 'AI cleaned OCR text and organized headings & answers.'
            : data.note || 'Formatted extracted text cleanly.'
        );
      }
    } catch {
      setErrorMsg('Network error while cleaning text with AI.');
    } finally {
      setAiCleaning(false);
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setErrorMsg(null);
    setAiNote(null);

    const imageFiles = files.filter((f) =>
      f.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|bmp|gif|tiff?)$/i.test(f.name)
    );

    if (imageFiles.length > 0) {
      sourceImages.forEach((img) => URL.revokeObjectURL(img.previewUrl));
      const nextPreviews = imageFiles.map((f) => ({
        name: f.name,
        previewUrl: URL.createObjectURL(f),
      }));
      setSourceImages(nextPreviews);
      setSourceFileLabel(
        imageFiles.length === 1
          ? imageFiles[0].name
          : `${imageFiles.length} handwritten pages`
      );

      const extractedChunks: string[] = [];
      for (let i = 0; i < imageFiles.length; i++) {
        setOcrStatus(
          `Reading handwritten page ${i + 1} of ${imageFiles.length}...`
        );
        setOcrProgress(Math.round(((i + 0.1) / imageFiles.length) * 100));
        try {
          const text = await runOcrOnImageFile(
            imageFiles[i],
            (u) => {
              const overall = Math.round(
                ((i + u.pageProgress / 100) / imageFiles.length) * 100
              );
              setOcrProgress(overall);
              setOcrStatus(
                `Reading page ${i + 1} of ${imageFiles.length} (${u.pageProgress}%)...`
              );
            },
            'handwritten-notes'
          );
          if (text) extractedChunks.push(text);
        } catch {
          setErrorMsg(
            `OCR failed on ${imageFiles[i].name}. Please try a clearer photo or paste text.`
          );
        }
      }
      setOcrStatus(null);
      setOcrProgress(0);

      const combined = extractedChunks.join('\n\n').trim();
      if (!combined) {
        setErrorMsg(
          'Could not read legible handwriting from those images. Try brighter lighting or edit the text manually.'
        );
        return;
      }

      const cleanedLocal = normalizeRestyledMarkdown(combined);
      setNotesText(cleanedLocal);
      setCurrentPageIdx(0);
      await runAiCleanup(cleanedLocal, cleanupMode, imageFiles[0].name);
      return;
    }

    // Single document upload (PDF / DOCX / TXT)
    const docFile = files[0];
    setSourceImages([]);
    setSourceFileLabel(docFile.name);
    setOcrStatus(`Extracting pages from ${docFile.name}...`);
    setOcrProgress(15);

    try {
      const fd = new FormData();
      fd.append('file', docFile);
      const res = await fetch('/api/documents/parse', {
        method: 'POST',
        body: fd,
      });
      const data = (await res.json()) as ParsedDocumentResponse & {
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not parse uploaded file.');
        setOcrStatus(null);
        return;
      }

      let finalPages = data.pages || [];
      const scannedPages = finalPages
        .filter((p) => p.needsOcr)
        .map((p) => p.pageNumber);

      if (data.fileType === 'PDF' && scannedPages.length > 0) {
        const ocrMap = await runOcrOnPdfPages(docFile, scannedPages, (u) => {
          setOcrStatus(u.statusText);
          setOcrProgress(
            Math.round(
              ((u.currentPage - 1 + u.pageProgress / 100) / u.totalPages) * 100
            )
          );
        });
        finalPages = finalPages.map((p) =>
          ocrMap[p.pageNumber] ? { ...p, text: ocrMap[p.pageNumber] } : p
        );
      }

      setOcrStatus(null);
      setOcrProgress(0);

      const combined = finalPages
        .map((p) => p.text)
        .filter(Boolean)
        .join('\n\n')
        .trim();

      if (!combined) {
        setErrorMsg(
          'No text could be extracted from that document. Try uploading page photos or pasting notes directly.'
        );
        return;
      }

      const normalized = normalizeRestyledMarkdown(combined);
      setNotesText(normalized);
      setCurrentPageIdx(0);
      await runAiCleanup(normalized, cleanupMode, docFile.name);
    } catch {
      setOcrStatus(null);
      setErrorMsg('Failed to process uploaded document.');
    }
  };

  const handleReset = () => {
    sourceImages.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    setSourceImages([]);
    setSourceFileLabel(null);
    setNotesText('');
    setAiNote(null);
    setErrorMsg(null);
    setCurrentPageIdx(0);
    setSettings({
      ...DEFAULT_ASSIGNMENT_SETTINGS,
      headerTitle: 'Restyled Handwritten Assignment',
      handwritingTemplateId: 'fine-cursive-assignment',
      paperTemplateId: 'standard-ruled',
      pageNumberPosition: 'bottom-right',
      startPageNumber: 1,
    });
  };

  const handleDownloadPdf = async () => {
    if (!notesText.trim()) return;
    setErrorMsg(null);
    setExportStatus(`Preparing PDF (1/${pages.length})...`);
    try {
      await exportAssignmentToPdf(
        settings.headerTitle || 'Restyled_Assignment',
        pages,
        geometry,
        template,
        paper,
        settings,
        (cur, tot) => setExportStatus(`Rendering PDF page ${cur}/${tot}...`)
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to export restyled PDF.'
      );
    } finally {
      setExportStatus(null);
    }
  };

  const handleDownloadPng = async () => {
    if (!currentPage || !notesText.trim()) return;
    setErrorMsg(null);
    setExportStatus(`Exporting page ${currentPage.pageNumber}...`);
    try {
      await downloadSinglePagePng(
        settings.headerTitle || 'Restyled_Assignment',
        currentPage,
        pages.length,
        geometry,
        template,
        paper,
        settings
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to export page PNG.'
      );
    } finally {
      setExportStatus(null);
    }
  };

  const handlePrint = async () => {
    if (!notesText.trim()) return;
    setErrorMsg(null);
    setExportStatus('Preparing print view...');
    try {
      await printAssignmentPages(pages, geometry, template, paper, settings);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to open print dialog.'
      );
    } finally {
      setExportStatus(null);
    }
  };

  const handleCopyText = async () => {
    if (!notesText.trim()) return;
    try {
      await navigator.clipboard.writeText(notesText);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2000);
    } catch {
      // Clipboard blocked in headless mode
    }
  };

  const resolvedFilter = resolvePageFilterSettings(settings);
  const applyFilterPreset = (presetId: Exclude<PageFilterPreset, 'custom'>) => {
    const p =
      PAGE_FILTER_PRESETS.find((item) => item.id === presetId) ||
      PAGE_FILTER_PRESETS[0];
    setSettings((prev) => ({
      ...prev,
      pageFilterPreset: presetId,
      filterBlurPx: p.blurPx,
      filterContrast: p.contrast,
      filterBrightness: p.brightness,
      filterWarmth: p.warmth,
      filterLightingShadow: p.lightingShadow,
      filterNoise: p.noise,
      filterPageTilt: p.pageTilt,
    }));
  };

  const updateCustomFilter = (patch: Partial<AssignmentSettings>) => {
    setSettings((prev) => ({
      ...prev,
      pageFilterPreset: 'custom',
      ...patch,
    }));
  };

  const handleSelectTemplate = (templateId: string) => {
    const nextTpl = getHandwritingTemplate(templateId);
    setSettings((prev) => ({
      ...prev,
      handwritingTemplateId: templateId,
      paperTemplateId: nextTpl.recommendedPaperId || prev.paperTemplateId,
      penColorOverride: null,
      strokeEngineMode: undefined,
      neuralBias: undefined,
      questionNumberPlacement: undefined,
      questionNumberStyle: undefined,
      includeAnswerLabel: undefined,
      highlightHeadings: undefined,
      handwrittenCode: undefined,
      circledNumbers: undefined,
    }));
  };

  const currentPageInfo = getDisplayPageNumberInfo(
    safeIdx + 1,
    pages.length,
    settings
  );

  return (
    <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6">
      <div className="border-b border-[#E2E8F0] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#172033] sm:text-[28px]">
            Handwriting &amp; Page Restyler
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#64748B]">
            Upload photos or a scanned PDF of an existing handwritten assignment
            to rewrite it onto clean notebook paper with your chosen handwriting
            style, ink, cuts, folds, page numbers, and scan filters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadSampleHandwriting}
            className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#172033] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            Load sample notes
          </button>
          {(notesText.trim() || sourceFileLabel) && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033] whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Control & Transcript Column */}
        <div className="space-y-6 lg:col-span-5">
          {/* 1. Upload Handwritten Assignment */}
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-[#172033]">
              01. Upload handwritten pages
            </h2>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".png,.jpg,.jpeg,.webp,.bmp,.pdf,.docx,.txt"
              onChange={(e) => handleFilesSelected(e.target.files)}
              className="sr-only"
              aria-label="Upload handwritten assignment photos or PDF"
            />

            <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 text-center">
              <Upload
                className="mx-auto h-6 w-6 text-[#4F46E5]"
                aria-hidden="true"
              />
              <p className="mt-2 text-xs font-medium text-[#172033]">
                {sourceFileLabel ||
                  'Select photos of handwritten pages (JPG, PNG) or a scanned PDF'}
              </p>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                Multiple page photos are read in order and combined automatically.
              </p>
              <div className="mt-3 flex justify-center">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-medium text-white hover:bg-[#4338CA] whitespace-nowrap"
                >
                  Choose handwritten files
                </button>
              </div>
            </div>

            {sourceImages.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {sourceImages.map((img, i) => (
                  <div key={img.previewUrl} className="shrink-0 text-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.previewUrl}
                      alt={`Uploaded handwritten page ${i + 1}`}
                      className="h-16 w-12 rounded border border-[#E2E8F0] object-cover"
                    />
                    <span className="mt-0.5 block text-[10px] text-[#64748B] tabular-nums">
                      Src {i + 1}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {ocrStatus && (
              <div className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-[#4F46E5]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{ocrStatus}</span>
                  </span>
                  <span className="tabular-nums font-semibold">
                    {ocrProgress}%
                  </span>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-[#DC2626]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {aiNote && !errorMsg && (
              <p className="text-xs text-[#16A34A]">{aiNote}</p>
            )}
          </section>

          {/* 2. Recognized Text & AI Cleanup */}
          <section className="border-t border-[#E2E8F0] pt-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="restyle-notes-editor"
                className="text-sm font-semibold text-[#172033]"
              >
                02. Recognized text &amp; AI cleanup
              </label>

              <button
                type="button"
                disabled={aiCleaning || !notesText.trim()}
                onClick={() => runAiCleanup(notesText, cleanupMode)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#4F46E5] hover:bg-indigo-50/70 disabled:opacity-50 whitespace-nowrap"
              >
                {aiCleaning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {aiCleaning ? 'Cleaning...' : 'Clean & Structure with AI'}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#64748B]">AI rewrite mode:</span>
              <div className="inline-flex items-center gap-1 rounded-lg bg-[#F1F5F9] p-0.5">
                <button
                  type="button"
                  onClick={() => setCleanupMode('clean-structure')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    cleanupMode === 'clean-structure'
                      ? 'bg-white text-[#172033] shadow-sm'
                      : 'text-[#64748B] hover:text-[#172033]'
                  }`}
                >
                  Clean &amp; structure
                </button>
                <button
                  type="button"
                  onClick={() => setCleanupMode('exact-preserve')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    cleanupMode === 'exact-preserve'
                      ? 'bg-white text-[#172033] shadow-sm'
                      : 'text-[#64748B] hover:text-[#172033]'
                  }`}
                >
                  Exact wording
                </button>
              </div>
            </div>

            <textarea
              id="restyle-notes-editor"
              rows={8}
              value={notesText}
              onChange={(e) => {
                setNotesText(e.target.value);
                setCurrentPageIdx(0);
              }}
              placeholder="Recognized handwriting appears here. You can also paste or edit Q1., Ans., headings (###), bullet lists, code, or equations directly..."
              className="w-full rounded-lg border border-[#E2E8F0] bg-white p-3 text-xs leading-relaxed text-[#172033] focus:border-[#4F46E5] focus:outline-none"
            />

            <div className="space-y-2.5 border-t border-[#E2E8F0] pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#64748B]">
                  Assignment header &amp; title
                </span>
                <div className="inline-flex items-center gap-1 rounded-lg bg-[#F1F5F9] p-0.5">
                  <button
                    type="button"
                    aria-pressed={settings.showHeader}
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, showHeader: true }))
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
                      setSettings((prev) => ({ ...prev, showHeader: false }))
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

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="restyle-header-title"
                    className="block text-[11px] font-medium text-[#64748B]"
                  >
                    Assignment name / Topic
                  </label>
                  <input
                    id="restyle-header-title"
                    type="text"
                    disabled={!settings.showHeader}
                    value={settings.headerTitle}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        headerTitle: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#172033] disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="restyle-header-date"
                    className="block text-[11px] font-medium text-[#64748B]"
                  >
                    Date
                  </label>
                  <input
                    id="restyle-header-date"
                    type="text"
                    placeholder="18/11/2026"
                    value={settings.headerDate || ''}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        headerDate: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#172033]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="restyle-student-name"
                    className="block text-[11px] font-medium text-[#64748B]"
                  >
                    Student name
                  </label>
                  <input
                    id="restyle-student-name"
                    type="text"
                    placeholder="Optional"
                    value={settings.studentName || ''}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        studentName: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#172033]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="restyle-roll-class"
                    className="block text-[11px] font-medium text-[#64748B]"
                  >
                    Roll / Class
                  </label>
                  <input
                    id="restyle-roll-class"
                    type="text"
                    placeholder="Optional"
                    value={settings.rollNumber || ''}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        rollNumber: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#172033]"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-xs text-[#172033]">
                <input
                  type="checkbox"
                  checked={settings.showLeftMarginLine !== false}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      showLeftMarginLine: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 accent-[#4F46E5]"
                />
                <span>Show left vertical margin line</span>
              </label>
            </div>
          </section>

          {/* 3. Target Handwriting, Paper, Clone, Ink & Page Numbers */}
          <section className="border-t border-[#E2E8F0] pt-5 space-y-3.5">
            <h2 className="text-sm font-semibold text-[#172033]">
              03. Target handwriting, paper &amp; layout
            </h2>

            <div className="border-b border-[#E2E8F0] pb-3.5">
              <HandwritingClonePanel
                settings={settings}
                onSettingsChange={setSettings}
                compact
              />
            </div>

            <div>
              <label
                htmlFor="restyle-hw-select"
                className="block text-xs font-medium text-[#64748B]"
              >
                Target handwriting style
              </label>
              <select
                id="restyle-hw-select"
                value={settings.handwritingTemplateId}
                onChange={(e) => handleSelectTemplate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#172033]"
              >
                {HANDWRITING_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.referenceInspired ? `★ ${t.name}` : t.name} ({t.category})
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
                      htmlFor="restyle-stroke-engine"
                      className="block text-[11px] font-medium text-[#64748B]"
                    >
                      Stroke engine
                    </label>
                    <select
                      id="restyle-stroke-engine"
                      value={settings.strokeEngineMode ?? 'auto'}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          strokeEngineMode: e.target.value as StrokeEngineMode,
                        }))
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
                      htmlFor="restyle-neural-bias"
                      className="block text-[11px] font-medium text-[#64748B] tabular-nums"
                    >
                      Stroke neatness ({activeBias.toFixed(2)})
                    </label>
                    <input
                      id="restyle-neural-bias"
                      type="range"
                      min={0.4}
                      max={2.0}
                      step={0.05}
                      value={activeBias}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          strokeEngineMode:
                            prev.strokeEngineMode ?? activeEngine,
                          neuralBias: Number(e.target.value),
                        }))
                      }
                      className="mt-2 w-full accent-[#4F46E5]"
                    />
                  </div>
                </div>
              );
            })()}

            <div>
              <label
                htmlFor="restyle-paper-select"
                className="block text-xs font-medium text-[#64748B]"
              >
                Notebook paper template
              </label>
              <select
                id="restyle-paper-select"
                value={settings.paperTemplateId}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    paperTemplateId: e.target.value,
                  }))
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

            <div>
              <span className="block text-xs font-medium text-[#64748B]">
                Ink color
              </span>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {PEN_INK_SWATCHES.map((sw) => {
                  const active = settings.penColorOverride === sw.value;
                  return (
                    <button
                      key={sw.label}
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          penColorOverride: sw.value,
                        }))
                      }
                      aria-label={`Ink color: ${sw.label}`}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-[#4F46E5] bg-indigo-50/70 text-[#4F46E5]'
                          : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#172033]'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-black/15"
                        style={{
                          backgroundColor: sw.value || template.penColor,
                        }}
                      />
                      <span>{sw.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Page Numbers Keep/Remove + Starting Page # */}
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
                      setSettings((prev) => ({
                        ...prev,
                        pageNumberPosition:
                          prev.pageNumberPosition === 'none'
                            ? lastVisiblePagePos
                            : prev.pageNumberPosition,
                      }))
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
                      setSettings((prev) => ({
                        ...prev,
                        pageNumberPosition: 'none',
                      }));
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
                      htmlFor="restyle-page-num-pos"
                      className="block text-[11px] font-medium text-[#64748B]"
                    >
                      Position
                    </label>
                    <select
                      id="restyle-page-num-pos"
                      value={settings.pageNumberPosition}
                      onChange={(e) => {
                        const pos = e.target.value as PageNumberPosition;
                        if (pos !== 'none') setLastVisiblePagePos(pos);
                        setSettings((prev) => ({
                          ...prev,
                          pageNumberPosition: pos,
                        }));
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
                      htmlFor="restyle-start-page-num"
                      className="block text-[11px] font-medium text-[#64748B]"
                    >
                      Start at page #
                    </label>
                    <input
                      id="restyle-start-page-num"
                      type="number"
                      min={1}
                      max={9999}
                      value={settings.startPageNumber ?? 1}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          startPageNumber: Math.max(
                            1,
                            Math.min(9999, parseInt(e.target.value, 10) || 1)
                          ),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#172033] tabular-nums"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Page Count Mode & Realism */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="restyle-page-count-mode"
                  className="block text-xs font-medium text-[#64748B]"
                >
                  Page count mode
                </label>
                <select
                  id="restyle-page-count-mode"
                  value={settings.pageCountMode}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      pageCountMode: e.target.value as PageCountMode,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs text-[#172033]"
                >
                  <option value="auto">Automatic</option>
                  <option value="exact">Exact pages</option>
                  <option value="min">Minimum pages</option>
                  <option value="max">Maximum pages</option>
                </select>
              </div>

              {settings.pageCountMode !== 'auto' ? (
                <div>
                  <label
                    htmlFor="restyle-target-pages"
                    className="block text-xs font-medium text-[#64748B]"
                  >
                    Target pages
                  </label>
                  <input
                    id="restyle-target-pages"
                    type="number"
                    min={1}
                    max={50}
                    value={settings.targetPageCount}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        targetPageCount: Math.max(
                          1,
                          parseInt(e.target.value, 10) || 1
                        ),
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#172033] tabular-nums"
                  />
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="restyle-mistakes"
                    className="block text-xs font-medium text-[#64748B]"
                  >
                    Mistakes &amp; cuts
                  </label>
                  <select
                    id="restyle-mistakes"
                    value={settings.humanMistakes ?? 'subtle'}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        humanMistakes: e.target.value as HumanMistakesMode,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs text-[#172033]"
                  >
                    <option value="none">None (Clean)</option>
                    <option value="subtle">Subtle cuts</option>
                    <option value="realistic">Natural cuts</option>
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="restyle-paper-folds"
                  className="block text-xs font-medium text-[#64748B]"
                >
                  Paper folds
                </label>
                <select
                  id="restyle-paper-folds"
                  value={settings.paperWear ?? 'clean'}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      paperWear: e.target.value as PaperWearMode,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs text-[#172033]"
                >
                  <option value="clean">Clean sheet</option>
                  <option value="subtle">Subtle fold</option>
                  <option value="creased">Creased</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="restyle-filter-preset"
                  className="block text-xs font-medium text-[#64748B]"
                >
                  Camera/scan filter
                </label>
                <select
                  id="restyle-filter-preset"
                  value={resolvedFilter.preset}
                  onChange={(e) => {
                    const v = e.target.value as PageFilterPreset;
                    if (v !== 'custom') applyFilterPreset(v);
                  }}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs text-[#172033]"
                >
                  {PAGE_FILTER_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                  {resolvedFilter.preset === 'custom' && (
                    <option value="custom">Custom filter</option>
                  )}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="restyle-pdf-formation"
                  className="block text-xs font-medium text-[#64748B]"
                >
                  PDF formation
                </label>
                <select
                  id="restyle-pdf-formation"
                  value={resolvedFilter.pdfFormationMode}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      pdfFormationMode: e.target.value as PdfFormationMode,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs text-[#172033]"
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
                  htmlFor="restyle-blur-range"
                  className="block text-xs font-medium text-[#64748B] tabular-nums"
                >
                  Optical blur ({resolvedFilter.blurPx.toFixed(2)} px)
                </label>
                <input
                  id="restyle-blur-range"
                  type="range"
                  min={0}
                  max={1.2}
                  step={0.05}
                  value={resolvedFilter.blurPx}
                  onChange={(e) =>
                    updateCustomFilter({
                      filterBlurPx: Number(e.target.value),
                    })
                  }
                  className="mt-2 w-full accent-[#4F46E5]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-[#172033] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.naturalMarginDrift ?? true}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      naturalMarginDrift: e.target.checked,
                    }))
                  }
                  className="rounded border-[#CBD5E1] text-[#4F46E5]"
                />
                <span>Natural margin drift</span>
              </label>

              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    realismSeed: (prev.realismSeed ?? 1) + 1,
                  }))
                }
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#4F46E5] hover:bg-indigo-50/70"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Vary strokes &amp; folds</span>
              </button>
            </div>
          </section>
        </div>

        {/* Right Live Preview & Export Column */}
        <div className="space-y-4 lg:col-span-7">
          {!layoutEvaluation.result.fits && (
            <div className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-[#D97706]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{layoutEvaluation.result.message}</span>
            </div>
          )}

          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous restyled page"
                disabled={safeIdx === 0}
                onClick={() => setCurrentPageIdx((i) => Math.max(0, i - 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#172033] hover:bg-[#F8FAFC] disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2 text-xs font-medium text-[#172033] tabular-nums">
                {currentPageInfo.visible
                  ? `Page ${currentPageInfo.displayPageNumber} of ${currentPageInfo.displayTotalPages}`
                  : `Sheet ${safeIdx + 1} of ${pages.length} · No page #`}
              </span>
              <button
                type="button"
                aria-label="Next restyled page"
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

          {/* Thumbnail Strip */}
          {pages.length > 1 && (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {pages.map((p, idx) => {
                const active = idx === safeIdx;
                const pInfo = getDisplayPageNumberInfo(
                  p.pageNumber,
                  pages.length,
                  settings
                );
                const thumb = thumbnails[p.pageNumber];
                return (
                  <button
                    key={p.pageNumber}
                    type="button"
                    onClick={() => setCurrentPageIdx(idx)}
                    aria-label={`View restyled sheet ${idx + 1}`}
                    className={`flex shrink-0 flex-col items-center rounded-lg p-1 transition-colors ${
                      active ? 'bg-indigo-50/70' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumb}
                        alt={`Restyled page ${pInfo.displayPageNumber} thumbnail`}
                        className={`h-20 w-14 rounded border object-cover ${
                          active ? 'border-[#4F46E5]' : 'border-[#E2E8F0]'
                        }`}
                      />
                    ) : (
                      <div className="flex h-20 w-14 items-center justify-center rounded border border-[#E2E8F0] bg-[#F8FAFC] text-xs text-[#64748B]">
                        {pInfo.visible ? pInfo.displayPageNumber : idx + 1}
                      </div>
                    )}
                    <span
                      className={`mt-1 text-[10px] font-medium tabular-nums ${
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
          )}

          {/* Rendered Handwritten Canvas */}
          <div className="flex justify-center overflow-auto rounded-xl border border-[#E2E8F0] bg-[#EDF0F4]/70 p-3 sm:p-5">
            <canvas
              ref={canvasRef}
              data-testid="restyle-preview-canvas"
              aria-label={`Restyled handwritten preview page ${safeIdx + 1}`}
              style={{
                width: `${Math.round(geometry.widthPx * zoom)}px`,
                maxWidth: '100%',
                height: 'auto',
              }}
              className="border border-[#CBD5E1]/80 bg-[#F8F7F3] shadow-[0_14px_32px_-12px_rgba(15,23,42,0.22),0_3px_10px_-2px_rgba(15,23,42,0.1)]"
            />
          </div>

          {exportStatus && (
            <div
              role="status"
              className="rounded-lg bg-indigo-50 px-3 py-2 text-xs font-medium text-[#4F46E5]"
            >
              {exportStatus}
            </div>
          )}

          {/* Export Actions */}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-[#E2E8F0] pt-4">
            <button
              type="button"
              disabled={!notesText.trim() || Boolean(exportStatus)}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 rounded-lg bg-[#4F46E5] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#4338CA] disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download Restyled PDF</span>
            </button>

            <button
              type="button"
              disabled={!notesText.trim() || Boolean(exportStatus)}
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-xs font-medium text-[#172033] hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap"
            >
              <ImageIcon className="h-3.5 w-3.5 text-[#64748B]" />
              <span>Page PNG</span>
            </button>

            <button
              type="button"
              disabled={!notesText.trim() || Boolean(exportStatus)}
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-xs font-medium text-[#172033] hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5 text-[#64748B]" />
              <span>Print</span>
            </button>

            <button
              type="button"
              disabled={!notesText.trim()}
              onClick={handleCopyText}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-xs font-medium text-[#172033] hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap"
            >
              {copiedText ? (
                <Check className="h-3.5 w-3.5 text-[#16A34A]" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#64748B]" />
              )}
              <span>{copiedText ? 'Copied' : 'Copy text'}</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#4F46E5]/30 bg-indigo-50/50 px-3.5 py-2.5 text-xs font-semibold text-[#4F46E5] hover:bg-indigo-50 whitespace-nowrap"
            >
              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Restyle another assignment</span>
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
