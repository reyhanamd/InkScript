'use client';

import React, { useEffect, useRef } from 'react';
import {
  DEFAULT_ASSIGNMENT_SETTINGS,
  getHandwritingTemplate,
  getPaperTemplate,
} from '@/lib/templates';
import {
  buildAssignmentBlocks,
  getPageGeometry,
  paginateBlocks,
} from '@/lib/page-fitting';
import {
  createCanvasTextMeasurer,
  ensureTemplateFontLoaded,
  renderPageToCanvas,
} from '@/lib/handwriting-renderer';
import { resolveFormattingPreset } from '@/lib/handwriting-analysis';
import { AssignmentSettings, QuestionItem, AnswerItem } from '@/lib/types';

interface HandwrittenSamplePreviewProps {
  templateId: string;
  paperId?: string;
  penColor?: string | null;
  customText?: string;
  compact?: boolean;
  halfSheet?: boolean;
  className?: string;
  testId?: string;
}

export default function HandwrittenSamplePreview({
  templateId,
  paperId = 'standard-ruled',
  penColor = null,
  customText,
  compact = false,
  halfSheet = false,
  className = '',
  testId,
}: HandwrittenSamplePreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isNearViewport, setIsNearViewport] = React.useState(!compact);

  useEffect(() => {
    if (isNearViewport) return;
    const el = canvasRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: '320px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isNearViewport]);

  useEffect(() => {
    if (!isNearViewport) return;
    let active = true;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const template = getHandwritingTemplate(templateId);
    const paper = getPaperTemplate(paperId);

    const settings: AssignmentSettings = {
      ...DEFAULT_ASSIGNMENT_SETTINGS,
      handwritingTemplateId: template.id,
      paperTemplateId: paper.id,
      penColorOverride: penColor,
      showHeader: !compact,
      headerTitle: 'Computer Science — Assignment 1',
      pageNumberPosition: compact ? 'none' : 'bottom-right',
      humanMistakes: compact ? 'none' : 'subtle',
      paperWear: halfSheet ? 'subtle' : 'clean',
      naturalMarginDrift: !compact,
      inkVariation: true,
      pageFilterPreset: halfSheet ? 'custom' : 'none',
      filterBlurPx: 0,
      filterContrast: halfSheet ? 1.03 : 1,
      filterBrightness: halfSheet ? 1.01 : 1,
      filterWarmth: halfSheet ? 2 : 0,
      filterLightingShadow: halfSheet ? 0.09 : 0,
      filterNoise: halfSheet ? 0.1 : 0,
      filterPageTilt: false,
      margins: compact
        ? { top: 4, right: 12, bottom: 4, left: 20 }
        : halfSheet
        ? { top: 8, right: 14, bottom: 8, left: 20 }
        : { top: 10, right: 14, bottom: 10, left: 22 },
      headerSpaceMm: compact ? 3 : halfSheet ? 8 : 9,
      footerSpaceMm: compact ? 3 : 7,
    };

    const formatting = resolveFormattingPreset(template, settings);

    const sampleQuestions: QuestionItem[] = compact
      ? [
          {
            id: 'preview-1',
            number: '1',
            text: 'Summarize modular program design and its key benefits.',
            selected: true,
            subquestions: [],
          },
        ]
      : [
          {
            id: 'preview-1',
            number: '1',
            text: 'Explain the difference between a stack and a queue.',
            selected: true,
            subquestions: [],
          },
          {
            id: 'preview-2',
            number: '2',
            text: 'State the time complexity of binary search.',
            selected: true,
            subquestions: [],
          },
        ];

    const bodySample = customText?.trim()
      ? customText.trim()
      : template.previewSample;

    const sampleAnswers: Record<string, AnswerItem> = compact
      ? {
          'preview-1': {
            questionId: 'preview-1',
            content: `### Key Overview\n${bodySample}\n1. Clarity - Separates logic into readable units.\n2. Reuse - Allows functions to be shared cleanly.`,
            wordCount: 32,
            estimatedPages: 1,
            editedByUser: false,
            generatedAt: '',
          },
        }
      : {
          'preview-1': {
            questionId: 'preview-1',
            content: `### Stack vs Queue\nA stack follows LIFO (Last In, First Out) order, where push and pop happen at the top.\n1. Stack Example - Browser back history and function call stacks.\n2. Queue Example - Print job spooling and CPU scheduling.`,
            wordCount: 52,
            estimatedPages: 1,
            editedByUser: false,
            generatedAt: '',
          },
          'preview-2': {
            questionId: 'preview-2',
            content: `### Binary Search Complexity\nBinary search divides a sorted array in half at every comparison:\n$$T(n) = O(log n)$$\nIt checks the middle element and discards half the search space each step.`,
            wordCount: 30,
            estimatedPages: 1,
            editedByUser: false,
            generatedAt: '',
          },
        };

    const blocks = buildAssignmentBlocks(
      sampleQuestions,
      sampleAnswers,
      formatting
    );

    const geometry = getPageGeometry(settings, paper, template);
    if (compact) {
      geometry.heightPx = 310;
      geometry.headerPx = paper.hasTopicDateBox ? 46 : paper.hasTopRightPageBox ? 40 : 8;
      geometry.footerPx = 8;
      geometry.printableHeightPx = Math.max(
        210,
        geometry.heightPx -
          geometry.marginTopPx -
          geometry.marginBottomPx -
          geometry.headerPx -
          geometry.footerPx
      );
      geometry.linesPerPage = Math.max(
        7,
        Math.floor(geometry.printableHeightPx / geometry.lineHeightPx)
      );
    } else if (halfSheet) {
      geometry.heightPx = 620;
      geometry.printableHeightPx = Math.max(
        220,
        geometry.heightPx -
          geometry.marginTopPx -
          geometry.marginBottomPx -
          geometry.headerPx -
          geometry.footerPx
      );
      geometry.linesPerPage = Math.max(
        10,
        Math.floor(geometry.printableHeightPx / geometry.lineHeightPx)
      );
    }

    const rafId = requestAnimationFrame(() => {
      if (!active) return;
      const renderSample = async () => {
        await ensureTemplateFontLoaded(template);
        if (!active) return;
        const measureFn = createCanvasTextMeasurer(template, settings);
        const pages = paginateBlocks(blocks, geometry, template, measureFn);
        const firstPage = pages[0];
        await renderPageToCanvas(
          canvas,
          firstPage,
          pages.length,
          geometry,
          template,
          paper,
          settings,
          compact ? 1.1 : 1.35
        );
      };

      renderSample().catch(() => {
        // Ignore unmount cancellation
      });
    });

    return () => {
      active = false;
      cancelAnimationFrame(rafId);
    };
  }, [templateId, paperId, penColor, customText, compact, halfSheet, isNearViewport]);

  return (
    <canvas
      ref={canvasRef}
      data-testid={testId}
      aria-label={`Handwritten notebook preview using ${templateId}`}
      className={`block w-full h-auto bg-white ${
        compact ? 'border-b border-[#E2E8F0]' : 'border border-[#E2E8F0] shadow-xs'
      } ${className}`}
    />
  );
}
