'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  FileText,
  Copy,
  Download,
  Trash2,
  Edit3,
  Plus,
  ExternalLink,
} from 'lucide-react';
import TopNav from '@/components/TopNav';
import Footer from '@/components/Footer';
import ConfirmDialog from '@/components/ConfirmDialog';
import { AssignmentRecord } from '@/lib/types';
import {
  deleteAssignmentRecord,
  duplicateAssignmentRecord,
  loadAssignments,
  renameAssignmentRecord,
} from '@/lib/storage';
import {
  getHandwritingTemplate,
  getPaperTemplate,
} from '@/lib/templates';
import { buildAssignmentBlocks, evaluatePageFit } from '@/lib/page-fitting';
import {
  createCanvasTextMeasurer,
  ensureTemplateFontLoaded,
} from '@/lib/handwriting-renderer';
import { resolveFormattingPreset } from '@/lib/handwriting-analysis';
import { resolveClonedTemplates } from '@/lib/handwriting-clone';
import { exportAssignmentToPdf } from '@/lib/pdf-export';

export default function MyAssignmentsPage() {
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AssignmentRecord | null>(
    null
  );

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setAssignments(loadAssignments());
    });
    return () => {
      active = false;
    };
  }, []);

  const handleRenameSubmit = (id: string) => {
    const updated = renameAssignmentRecord(id, renameValue);
    setAssignments(updated);
    setRenamingId(null);
  };

  const handleDuplicate = (id: string) => {
    const copy = duplicateAssignmentRecord(id);
    if (copy) {
      setAssignments(loadAssignments());
    }
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    const updated = deleteAssignmentRecord(pendingDelete.id);
    setAssignments(updated);
    setPendingDelete(null);
  };

  const handleDownloadPdf = async (record: AssignmentRecord) => {
    setExportError(null);
    setDownloadingId(record.id);
    try {
      const baseTemplate = getHandwritingTemplate(
        record.settings.handwritingTemplateId
      );
      const basePaper = getPaperTemplate(record.settings.paperTemplateId);
      const resolved = resolveClonedTemplates(
        baseTemplate,
        basePaper,
        record.settings
      );
      await ensureTemplateFontLoaded(resolved.template);
      const measureFn = createCanvasTextMeasurer(
        resolved.template,
        record.settings
      );
      const blocks = buildAssignmentBlocks(
        record.questions,
        record.answers,
        resolveFormattingPreset(resolved.template, record.settings)
      );
      const { pages, geometry } = evaluatePageFit(
        blocks,
        resolved.template,
        resolved.paper,
        record.settings,
        measureFn
      );
      await exportAssignmentToPdf(
        record.title,
        pages,
        geometry,
        resolved.template,
        resolved.paper,
        record.settings
      );
    } catch {
      setExportError(
        `Could not export "${record.title}" as PDF. Try opening it in the workspace first.`
      );
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#172033]">
      <TopNav />

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:py-10">
        <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-6 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#172033] sm:text-[28px]">
              My assignments
            </h1>
            <p className="mt-1 text-sm text-[#64748B]">
              Saved locally in your browser so you can continue editing,
              duplicate drafts, or download PDFs anytime.
            </p>
          </div>
          <Link
            href="/workspace?new=1"
            className="inline-flex items-center gap-2 rounded-lg bg-[#4F46E5] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4338CA] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create Assignment</span>
          </Link>
        </div>

        {exportError && (
          <div className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-xs text-[#DC2626]">
            {exportError}
          </div>
        )}

        {assignments.length === 0 ? (
          <div className="py-16 text-center">
            <FileText
              className="mx-auto h-10 w-10 text-[#64748B]"
              aria-hidden="true"
            />
            <h2 className="mt-4 text-lg font-semibold text-[#172033]">
              No saved assignments yet
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[#64748B]">
              Create your first assignment in the workspace and save it to keep
              track of your handwritten drafts here.
            </p>
            <Link
              href="/workspace?new=1"
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#4F46E5] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#4338CA]"
            >
              <span>Create your first assignment</span>
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {assignments.map((item) => {
              const style = getHandwritingTemplate(
                item.settings.handwritingTemplateId
              );
              const isRenaming = renamingId === item.id;
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-4 py-5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleRenameSubmit(item.id);
                        }}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <input
                          type="text"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          aria-label="Assignment title"
                          className="rounded-lg border border-[#4F46E5] px-3 py-1.5 text-sm text-[#172033] focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="submit"
                          className="rounded-lg bg-[#4F46E5] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#4338CA]"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          className="rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-[#64748B] hover:text-[#172033]"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <h2 className="truncate text-base font-semibold text-[#172033]">
                        {item.title}
                      </h2>
                    )}

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B]">
                      <span>{item.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {item.questions.length}{' '}
                        {item.questions.length === 1 ? 'question' : 'questions'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {item.estimatedPages}{' '}
                        {item.estimatedPages === 1 ? 'page' : 'pages'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{style.name}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{item.status}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        Updated{' '}
                        {new Date(item.updatedAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Link
                      href={`/workspace?id=${encodeURIComponent(item.id)}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5] px-3 py-2 text-xs font-medium text-white hover:bg-[#4338CA] whitespace-nowrap"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Open</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(item)}
                      disabled={downloadingId === item.id}
                      className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-medium text-[#172033] hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                      <span>
                        {downloadingId === item.id ? 'Exporting...' : 'Download PDF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      aria-label={`Rename ${item.title}`}
                      onClick={() => {
                        setRenamingId(item.id);
                        setRenameValue(item.title);
                      }}
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-2 text-xs font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Rename</span>
                    </button>

                    <button
                      type="button"
                      aria-label={`Duplicate ${item.title}`}
                      onClick={() => handleDuplicate(item.id)}
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-2 text-xs font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Duplicate</span>
                    </button>

                    <button
                      type="button"
                      aria-label={`Delete ${item.title}`}
                      onClick={() => setPendingDelete(item)}
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-2 text-xs font-medium text-[#DC2626] hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={`Delete "${pendingDelete?.title || 'assignment'}"?`}
        description="This permanently removes the assignment and its saved answers from your browser."
        confirmLabel="Delete assignment"
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />

      <Footer />
    </div>
  );
}
