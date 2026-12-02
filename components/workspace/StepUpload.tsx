'use client';

import React, { useRef, useState } from 'react';
import {
  Upload,
  FileText,
  X,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ClipboardPaste,
  BookOpen,
} from 'lucide-react';
import ConfirmDialog from '@/components/ConfirmDialog';
import {
  AnswerLengthPreset,
  ParsedDocumentResponse,
  QuestionItem,
} from '@/lib/types';
import {
  inferAssignmentMetadata,
  parseQuestionsFromText,
  parseSourcePageRange,
} from '@/lib/question-parser';
import { runOcrOnImageFile, runOcrOnPdfPages } from '@/lib/client-ocr';
import {
  SAMPLE_ASSIGNMENT_TEXT,
  SAMPLE_PREWRITTEN_ANSWERS,
} from '@/lib/templates';

interface StepUploadProps {
  title: string;
  onTitleChange: (title: string) => void;
  subject: string;
  onSubjectChange: (subject: string) => void;
  onAutoFillDetails: (details: {
    title: string;
    subject: string;
    lengthPreset: AnswerLengthPreset;
  }) => void;
  sourceDocName?: string;
  sourceDocType?: string;
  sourceDocSize?: number;
  sourcePagesCount?: number;
  rawText: string;
  documentContext?: string;
  aiArranged?: boolean;
  questions: QuestionItem[];
  sourcePageFilter: string;
  onDocumentProcessed: (payload: {
    rawText: string;
    questions: QuestionItem[];
    docName?: string;
    docType?: string;
    docSize?: number;
    pagesCount?: number;
    documentContext?: string;
    aiArranged?: boolean;
    prefillSampleAnswers?: Record<string, string>;
  }) => void;
  onClearDocument: () => void;
  onContinue: () => void;
}

const MAX_MB = 15;

export default function StepUpload({
  title,
  onTitleChange,
  subject,
  onSubjectChange,
  onAutoFillDetails,
  sourceDocName,
  sourceDocType,
  sourceDocSize,
  sourcePagesCount,
  rawText,
  documentContext,
  aiArranged,
  questions,
  sourcePageFilter,
  onDocumentProcessed,
  onClearDocument,
  onContinue,
}: StepUploadProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [inputMode, setInputMode] = useState<'upload' | 'paste'>(
    rawText && !sourceDocName ? 'paste' : 'upload'
  );
  const [pasteDraft, setPasteDraft] = useState(rawText || '');
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [ocrStatus, setOcrStatus] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrWarning, setOcrWarning] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showRawEditor, setShowRawEditor] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);

  const subquestionCount = questions.reduce(
    (sum, q) => sum + q.subquestions.length,
    0
  );

  const analyzeWithAiOrFallback = async (
    textToAnalyze: string,
    fileName?: string
  ): Promise<{
    questions: QuestionItem[];
    documentContext: string;
    title: string;
    subject: string;
    lengthPreset: AnswerLengthPreset;
    aiArranged: boolean;
  }> => {
    const allowed = parseSourcePageRange(sourcePageFilter);
    const fallbackQuestions = parseQuestionsFromText(textToAnalyze, allowed);
    const fallbackMeta = inferAssignmentMetadata(
      textToAnalyze,
      fileName,
      fallbackQuestions
    );

    try {
      setAiStatus('Checking all questions & arranging them with AI...');
      const res = await fetch('/api/nvidia/analyze-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: textToAnalyze,
          fileName,
          sourcePageFilter,
        }),
      });
      if (!res.ok) {
        return {
          questions: fallbackQuestions,
          documentContext: '',
          ...fallbackMeta,
          aiArranged: false,
        };
      }
      const data = await res.json();
      const arrangedQuestions =
        Array.isArray(data?.questions) && data.questions.length > 0
          ? (data.questions as QuestionItem[])
          : fallbackQuestions;

      return {
        questions: arrangedQuestions,
        documentContext:
          typeof data?.documentContext === 'string' ? data.documentContext : '',
        title:
          typeof data?.title === 'string' && data.title.trim()
            ? data.title
            : fallbackMeta.title,
        subject:
          typeof data?.subject === 'string' && data.subject.trim()
            ? data.subject
            : fallbackMeta.subject,
        lengthPreset:
          data?.lengthPreset === 'short' ||
          data?.lengthPreset === 'medium' ||
          data?.lengthPreset === 'detailed'
            ? data.lengthPreset
            : fallbackMeta.lengthPreset,
        aiArranged: Boolean(data?.aiArranged),
      };
    } catch {
      return {
        questions: fallbackQuestions,
        documentContext: '',
        ...fallbackMeta,
        aiArranged: false,
      };
    } finally {
      setAiStatus(null);
    }
  };

  const processFile = async (file: File) => {
    setErrorMsg(null);
    setOcrWarning(null);
    setOcrStatus(null);
    setAiStatus(null);

    if (file.size === 0) {
      setErrorMsg('The selected file is empty.');
      return;
    }

    if (file.size > MAX_MB * 1024 * 1024) {
      setErrorMsg(
        `File exceeds the ${MAX_MB} MB upload limit (${(
          file.size /
          (1024 * 1024)
        ).toFixed(1)} MB).`
      );
      return;
    }

    setUploading(true);
    setUploadProgress(20);

    try {
      const formData = new FormData();
      formData.append('file', file);

      setUploadProgress(55);
      const res = await fetch('/api/documents/parse', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(
          data?.error ||
            'Could not extract text from this document. Your current work is preserved.'
        );
        setUploading(false);
        return;
      }

      const parsed = data as ParsedDocumentResponse;
      setUploadProgress(100);

      let combinedText = parsed.combinedText;
      const pagesNeedingOcr = parsed.pages
        .filter((p) => p.needsOcr)
        .map((p) => p.pageNumber);

      if (parsed.fileType === 'IMAGE') {
        setOcrWarning('Image file detected. Reading handwritten or printed questions with Vision AI & OCR...');
        try {
          const ocrText = await runOcrOnImageFile(
            file,
            (u) => {
              setOcrStatus(u.statusText);
              setOcrProgress(u.pageProgress);
            },
            'questions'
          );
          combinedText = `--- Page 1 ---\n${ocrText}`;
          if (!ocrText || ocrText.trim().length < 8) {
            setOcrWarning(
              'Image recognition found limited readable text. You can review or edit the extracted text below.'
            );
            setShowRawEditor(true);
          } else {
            setOcrWarning('Image reading completed. AI checked and arranged the detected questions.');
          }
        } catch {
          setOcrWarning(
            'Could not read text from this image automatically. You can type or paste questions below.'
          );
          setShowRawEditor(true);
        } finally {
          setOcrStatus(null);
        }
      } else if (parsed.fileType === 'PDF' && pagesNeedingOcr.length > 0) {
        setOcrWarning(
          `${pagesNeedingOcr.length} scanned page${
            pagesNeedingOcr.length > 1 ? 's' : ''
          } detected. Running browser OCR to read text...`
        );
        try {
          const ocrMap = await runOcrOnPdfPages(file, pagesNeedingOcr, (u) => {
            setOcrStatus(u.statusText);
            setOcrProgress(u.pageProgress);
          });

          const mergedPages = parsed.pages.map((p) => {
            const text = p.needsOcr ? ocrMap[p.pageNumber] || '' : p.text;
            return `--- Page ${p.pageNumber} ---\n${text}`;
          });
          combinedText = mergedPages.join('\n\n');

          const stillEmpty = pagesNeedingOcr.filter(
            (n) => !(ocrMap[n] && ocrMap[n].trim().length > 5)
          );
          if (stillEmpty.length > 0) {
            setOcrWarning(
              `OCR completed, though page(s) ${stillEmpty.join(
                ', '
              )} had limited readable text. You can review and correct extracted text below.`
            );
            setShowRawEditor(true);
          } else {
            setOcrWarning(
              'Scanned PDF OCR completed. Review extracted text below if needed.'
            );
          }
        } catch {
          setOcrWarning(
            'Automatic OCR could not process all scanned pages. You can edit or paste missing questions below.'
          );
          setShowRawEditor(true);
        } finally {
          setOcrStatus(null);
        }
      }

      // Send full extracted document to AI model to verify all questions, context & order
      const analyzed = await analyzeWithAiOrFallback(combinedText, parsed.fileName);

      if (analyzed.questions.length === 0) {
        setErrorMsg(
          'No questions were detected automatically. Review the extracted text below or paste numbered questions.'
        );
        setShowRawEditor(true);
      }

      onAutoFillDetails({
        title: analyzed.title,
        subject: analyzed.subject,
        lengthPreset: analyzed.lengthPreset,
      });
      setPasteDraft(combinedText);

      onDocumentProcessed({
        rawText: combinedText,
        questions: analyzed.questions,
        docName: parsed.fileName,
        docType: parsed.fileType,
        docSize: parsed.fileSize,
        pagesCount: parsed.pageCount,
        documentContext: analyzed.documentContext,
        aiArranged: analyzed.aiArranged,
      });
    } catch {
      setErrorMsg(
        'Network or server error while processing this file. Please try again.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleRecheckWithAi = async () => {
    const textToAnalyze = pasteDraft || rawText;
    if (!textToAnalyze.trim()) return;
    setErrorMsg(null);
    setUploading(true);
    setUploadProgress(80);
    try {
      const analyzed = await analyzeWithAiOrFallback(textToAnalyze, sourceDocName);
      onAutoFillDetails({
        title: analyzed.title,
        subject: analyzed.subject,
        lengthPreset: analyzed.lengthPreset,
      });
      onDocumentProcessed({
        rawText: textToAnalyze,
        questions: analyzed.questions,
        docName: sourceDocName,
        docType: sourceDocType,
        docSize: sourceDocSize,
        pagesCount: sourcePagesCount || 1,
        documentContext: analyzed.documentContext,
        aiArranged: analyzed.aiArranged,
      });
    } finally {
      setUploading(false);
    }
  };

  const handleParsePasted = (textToParse: string) => {
    setErrorMsg(null);
    setPasteDraft(textToParse);
    if (!textToParse.trim()) {
      onClearDocument();
      return;
    }
    const allowed = parseSourcePageRange(sourcePageFilter);
    const detected = parseQuestionsFromText(textToParse, allowed);

    // Auto-fill assignment details whenever questions are pasted and title is still default
    if (detected.length > 0) {
      const inferred = inferAssignmentMetadata(
        textToParse,
        sourceDocName,
        detected
      );
      if (
        !title ||
        title === 'Untitled Assignment' ||
        title.endsWith('Assignment')
      ) {
        onAutoFillDetails(inferred);
      }
    }

    onDocumentProcessed({
      rawText: textToParse,
      questions: detected,
      docName: sourceDocName,
      docType: sourceDocType,
      docSize: sourceDocSize,
      pagesCount: sourcePagesCount || 1,
    });
  };

  const handleLoadSample = (withSampleAnswers: boolean) => {
    setErrorMsg(null);
    setOcrWarning(null);
    const detected = parseQuestionsFromText(SAMPLE_ASSIGNMENT_TEXT);
    const inferred = inferAssignmentMetadata(
      SAMPLE_ASSIGNMENT_TEXT,
      'Data Structures — Assignment 1.txt',
      detected
    );
    onAutoFillDetails(inferred);
    setPasteDraft(SAMPLE_ASSIGNMENT_TEXT);
    setInputMode('paste');
    onDocumentProcessed({
      rawText: SAMPLE_ASSIGNMENT_TEXT,
      questions: detected,
      docName: 'Sample_DSA_Assignment.txt',
      docType: 'TXT',
      docSize: SAMPLE_ASSIGNMENT_TEXT.length,
      pagesCount: 1,
      prefillSampleAnswers: withSampleAnswers
        ? SAMPLE_PREWRITTEN_ANSWERS
        : undefined,
    });
  };

  const formatBytes = (bytes?: number) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      {/* Main 70% area */}
      <div className="space-y-6 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0]">
          <div
            role="tablist"
            aria-label="Assignment input method"
            className="-mb-px flex items-center gap-6"
          >
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'upload'}
              onClick={() => setInputMode('upload')}
              className={`inline-flex items-center gap-2 border-b-2 pb-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                inputMode === 'upload'
                  ? 'border-[#4F46E5] text-[#4F46E5]'
                  : 'border-transparent text-[#64748B] hover:text-[#172033]'
              }`}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Upload document</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'paste'}
              onClick={() => setInputMode('paste')}
              className={`inline-flex items-center gap-2 border-b-2 pb-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                inputMode === 'paste'
                  ? 'border-[#4F46E5] text-[#4F46E5]'
                  : 'border-transparent text-[#64748B] hover:text-[#172033]'
              }`}
            >
              <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
              <span>Paste questions</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleLoadSample(true)}
            className="inline-flex items-center gap-1.5 pb-2.5 text-xs font-medium text-[#4F46E5] hover:underline whitespace-nowrap"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Load sample assignment</span>
          </button>
        </div>

        {/* Upload Dropzone */}
        {inputMode === 'upload' && (
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.doc,.docx,.docm,.odt,.rtf,.txt,.md,.html,.htm,.csv,.png,.jpg,.jpeg,.webp,.bmp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) processFile(file);
                e.target.value = '';
              }}
            />

            {!sourceDocName ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) processFile(file);
                }}
                className={`flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-12 text-center transition-colors ${
                  isDragging
                    ? 'border-[#4F46E5] bg-indigo-50/30'
                    : 'border-[#CBD5E1] bg-white hover:bg-[#F8FAFC]/60'
                }`}
              >
                <Upload className="h-6 w-6 text-[#4F46E5]" aria-hidden="true" />
                <h2 className="mt-3 text-lg font-semibold text-[#172033]">
                  Upload your assignment
                </h2>
                <p className="mt-1 text-sm text-[#64748B]">
                  Drop your PDF, DOCX, document, or question image here, or browse files.
                </p>
                <p className="mt-1.5 text-xs text-[#64748B]">
                  Supports PDF (text &amp; scanned OCR), DOCX, DOC, ODT, RTF, TXT, MD, HTML, and images (PNG/JPG/WEBP) up to {MAX_MB} MB
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-5 rounded-lg bg-[#4F46E5] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4338CA]"
                >
                  Browse files
                </button>
              </div>
            ) : (
              <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <FileText
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#4F46E5]"
                    aria-hidden="true"
                  />
                  <div>
                    <div className="text-sm font-semibold text-[#172033]">
                      {sourceDocName}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                      <span>{sourceDocType || 'Document'}</span>
                      {sourceDocSize ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatBytes(sourceDocSize)}
                          </span>
                        </>
                      ) : null}
                      {sourcePagesCount ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {sourcePagesCount}{' '}
                            {sourcePagesCount === 1 ? 'page' : 'pages'}
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#172033] hover:bg-[#F8FAFC]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Replace file</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#DC2626] hover:bg-red-50"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Paste Questions Box */}
        {(inputMode === 'paste' || showRawEditor) && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="paste-questions-textarea"
                className="text-sm font-semibold text-[#172033]"
              >
                {inputMode === 'paste'
                  ? 'Paste or type assignment questions'
                  : 'Review or correct extracted text'}
              </label>
              <span className="text-xs text-[#64748B]">
                Supports numbered questions (1., Q2.) &amp; subquestions (4(a))
              </span>
            </div>
            <textarea
              id="paste-questions-textarea"
              rows={9}
              value={pasteDraft}
              onChange={(e) => handleParsePasted(e.target.value)}
              placeholder={`1. Explain the difference between stack and queue. [5 Marks]\n2. What is an array? Explain its applications. [5 Marks]\n3. Explain binary search with an example. [6 Marks]`}
              className="mt-2.5 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-sm leading-relaxed text-[#172033] placeholder:text-[#94A3B8] focus:border-[#4F46E5] focus:bg-white focus:outline-none"
            />
            {pasteDraft.trim().length > 20 && (
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={handleRecheckWithAi}
                  disabled={uploading}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4F46E5] hover:underline disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Check &amp; arrange all questions with AI</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Upload / OCR / AI Analysis Progress */}
        {(uploading || ocrStatus || aiStatus) && (
          <div role="status" className="border-t border-[#E2E8F0] pt-4">
            <div className="flex items-center gap-2.5 text-sm font-medium text-[#172033]">
              <Loader2
                className="h-4 w-4 animate-spin text-[#4F46E5]"
                aria-hidden="true"
              />
              <span>
                {ocrStatus ||
                  aiStatus ||
                  `Processing document (${uploadProgress}%)...`}
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
              <div
                className="h-full bg-[#4F46E5] transition-all"
                style={{
                  width: `${
                    ocrStatus
                      ? ocrProgress
                      : aiStatus
                      ? 88
                      : uploadProgress
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Warnings / Errors */}
        {ocrWarning && (
          <div className="flex items-start gap-2.5 rounded-lg bg-amber-50 p-3.5 text-sm text-[#D97706]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="flex-1">
              <p>{ocrWarning}</p>
              {!showRawEditor && (
                <button
                  type="button"
                  onClick={() => setShowRawEditor(true)}
                  className="mt-1.5 text-xs font-semibold underline"
                >
                  Review or edit extracted text
                </button>
              )}
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg bg-red-50 p-3.5 text-sm text-[#DC2626]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Open Document Summary (no outer box) */}
        {questions.length > 0 && (
          <div className="border-t border-[#E2E8F0] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#16A34A]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>
                  {aiArranged
                    ? 'AI checked full document · Questions arranged & details filled'
                    : 'Document ready · Details auto-filled'}
                </span>
              </div>
              {rawText.trim().length > 20 && (
                <button
                  type="button"
                  onClick={() => setShowRawEditor((v) => !v)}
                  className="text-xs font-medium text-[#4F46E5] hover:underline"
                >
                  {showRawEditor ? 'Hide extracted text' : 'View extracted text'}
                </button>
              )}
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-4">
              <div>
                <dt className="text-xs text-[#64748B]">Source pages</dt>
                <dd className="mt-0.5 text-lg font-semibold text-[#172033] tabular-nums">
                  {sourcePagesCount || 1}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B]">Detected questions</dt>
                <dd className="mt-0.5 text-lg font-semibold text-[#172033] tabular-nums">
                  {questions.length}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B]">Subquestions</dt>
                <dd className="mt-0.5 text-lg font-semibold text-[#172033] tabular-nums">
                  {subquestionCount}
                </dd>
              </div>
            </dl>
            {documentContext && (
              <p className="mt-3 border-t border-[#E2E8F0] pt-2.5 text-xs leading-relaxed text-[#64748B]">
                <span className="font-medium text-[#172033]">
                  Document instructions captured:{' '}
                </span>
                {documentContext}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Right 30% Open Settings Column (hairline divider, no boxes) */}
      <aside className="space-y-5 border-t border-[#E2E8F0] pt-6 lg:col-span-4 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0">
        <div>
          <h2 className="text-base font-semibold text-[#172033]">
            Assignment details
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Automatically filled when you upload or paste questions.
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="assignment-title-input"
                className="block text-xs font-medium text-[#64748B]"
              >
                Assignment name
              </label>
              <input
                id="assignment-title-input"
                type="text"
                value={title}
                onChange={(e) => onTitleChange(e.target.value)}
                placeholder="e.g., Data Structures — Assignment 1"
                className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="assignment-subject-input"
                className="block text-xs font-medium text-[#64748B]"
              >
                Subject
              </label>
              <input
                id="assignment-subject-input"
                type="text"
                value={subject}
                onChange={(e) => onSubjectChange(e.target.value)}
                placeholder="Computer Science"
                className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-6 border-t border-[#E2E8F0] pt-5">
            <button
              type="button"
              onClick={onContinue}
              disabled={questions.length === 0}
              className="w-full rounded-lg bg-[#4F46E5] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Continue to Questions
            </button>
            {questions.length === 0 && (
              <p className="mt-2 text-center text-xs text-[#64748B]">
                Upload a file, paste questions, or load the sample assignment to
                continue.
              </p>
            )}
          </div>
        </div>
      </aside>

      <ConfirmDialog
        open={confirmRemoveOpen}
        title="Remove uploaded document?"
        description="This clears the uploaded document and its detected questions from this draft."
        confirmLabel="Remove document"
        onCancel={() => setConfirmRemoveOpen(false)}
        onConfirm={() => {
          setConfirmRemoveOpen(false);
          setPasteDraft('');
          setOcrWarning(null);
          setErrorMsg(null);
          onClearDocument();
        }}
      />
    </div>
  );
}
