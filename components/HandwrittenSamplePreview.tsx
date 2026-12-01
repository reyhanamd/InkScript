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

  useEffect(() => {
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
      paperWear: compact ? 'clean' : 'subtle',
      naturalMarginDrift: !compact,
      inkVariation: true,
      margins: compact
        ? { top: 4, right: 12, bottom: 4, left: 18 }
        : halfSheet
        ? { top: 8, right: 14, bottom: 8, left: 20 }
        : { top: 10, right: 14, bottom: 10, left: 22 },
      headerSpaceMm: compact ? 4 : halfSheet ? 8 : 9,
      footerSpaceMm: compact ? 4 : 7,
    };

    const sampleQuestions: QuestionItem[] = compact
      ? [
          {
            id: 'preview-1',
            number: '1',
            text: customText ? 'Sample' : 'Explain stack vs queue.',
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

    const sampleAnswers: Record<string, AnswerItem> = compact
      ? {
          'preview-1': {
            questionId: 'preview-1',
            content: customText || template.previewSample,
            wordCount: 20,
            estimatedPages: 1,
            editedByUser: false,
            generatedAt: '',
          },
        }
      : {
          'preview-1': {
            questionId: 'preview-1',
            content: `A stack follows LIFO (Last In, First Out) order, where push and pop happen at the top.\n- Example: Browser back history and call stacks.\n\nA queue follows FIFO (First In, First Out) order, adding at the rear and removing from the front.\n- Example: Print job spooling and task scheduling.`,
            wordCount: 52,
            estimatedPages: 1,
            editedByUser: false,
            generatedAt: '',
          },
          'preview-2': {
            questionId: 'preview-2',
            content: `Binary search divides a sorted array in half at every comparison:\n$$T(n) = O(log n)$$\nIt checks the middle element and discards half the search space each step.`,
            wordCount: 30,
            estimatedPages: 1,
            editedByUser: false,
            generatedAt: '',
          },
        };

    const blocks = compact
      ? [
          {
            type: 'paragraph' as const,
            questionId: 'preview-1',
            text: customText || template.previewSample,
          },
        ]
      : buildAssignmentBlocks(sampleQuestions, sampleAnswers);

    const geometry = getPageGeometry(settings, paper, template);
    if (compact) {
      geometry.heightPx = 190;
      geometry.printableHeightPx = 160;
      geometry.linesPerPage = Math.max(
        3,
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

    const renderSample = async () => {
      await ensureTemplateFontLoaded(template);
      if (!active) return;
      const measureFn = createCanvasTextMeasurer(template);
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
        compact ? 1.15 : 1.35
      );
    };

    renderSample().catch(() => {
      // Ignore unmount cancellation
    });

    return () => {
      active = false;
    };
  }, [templateId, paperId, penColor, customText, compact, halfSheet]);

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
