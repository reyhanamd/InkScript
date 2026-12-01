'use client';

import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
  Edit3,
  ArrowUp,
  ArrowDown,
  Check,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import ConfirmDialog from '@/components/ConfirmDialog';
import { QuestionItem } from '@/lib/types';

interface StepQuestionsProps {
  questions: QuestionItem[];
  sourcePagesCount: number;
  sourcePageFilter: string;
  documentContext?: string;
  hasRawText?: boolean;
  reanalyzing?: boolean;
  onReanalyzeWithAi?: () => void;
  onSourcePageFilterChange: (filter: string) => void;
  onQuestionsChange: (questions: QuestionItem[]) => void;
  onBack: () => void;
  onContinue: () => void;
}

export default function StepQuestions({
  questions,
  sourcePagesCount,
  sourcePageFilter,
  documentContext,
  hasRawText,
  reanalyzing,
  onReanalyzeWithAi,
  onSourcePageFilterChange,
  onQuestionsChange,
  onBack,
  onContinue,
}: StepQuestionsProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [newQuestionText, setNewQuestionText] = useState('');
  const [newQuestionMarks, setNewQuestionMarks] = useState('');
  const [pendingDelete, setPendingDelete] = useState<QuestionItem | null>(
    null
  );
  const [filterMode, setFilterMode] = useState<'all' | 'specific' | 'range'>(
    sourcePageFilter === 'all'
      ? 'all'
      : sourcePageFilter.includes('-')
      ? 'range'
      : 'specific'
  );

  const selectedCount = questions.filter((q) => {
    if (q.subquestions.length > 0) {
      return q.selected || q.subquestions.some((sq) => sq.selected);
    }
    return q.selected;
  }).length;

  const totalMarks = questions
    .filter((q) => q.selected)
    .reduce((sum, q) => sum + (q.marks || 0), 0);

  const toggleQuestion = (id: string) => {
    onQuestionsChange(
      questions.map((q) => {
        if (q.id !== id) return q;
        const nextSel = !q.selected;
        return {
          ...q,
          selected: nextSel,
          subquestions: q.subquestions.map((sq) => ({
            ...sq,
            selected: nextSel,
          })),
        };
      })
    );
  };

  const toggleSubquestion = (qId: string, sqId: string) => {
    onQuestionsChange(
      questions.map((q) => {
        if (q.id !== qId) return q;
        const nextSubs = q.subquestions.map((sq) =>
          sq.id === sqId ? { ...sq, selected: !sq.selected } : sq
        );
        return {
          ...q,
          selected: nextSubs.some((s) => s.selected),
          subquestions: nextSubs,
        };
      })
    );
  };

  const selectAll = (selected: boolean) => {
    onQuestionsChange(
      questions.map((q) => ({
        ...q,
        selected,
        subquestions: q.subquestions.map((sq) => ({ ...sq, selected })),
      }))
    );
  };

  const moveQuestion = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= questions.length) return;
    const copy = [...questions];
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed);
    onQuestionsChange(copy);
  };

  const confirmDeleteQuestion = () => {
    if (!pendingDelete) return;
    onQuestionsChange(questions.filter((q) => q.id !== pendingDelete.id));
    setPendingDelete(null);
  };

  const updateMarks = (id: string, val: string) => {
    const num = val
      ? Math.max(1, Math.min(100, parseInt(val, 10) || 1))
      : undefined;
    onQuestionsChange(
      questions.map((q) => (q.id === id ? { ...q, marks: num } : q))
    );
  };

  const saveEdit = (id: string) => {
    if (!editDraft.trim()) return;
    onQuestionsChange(
      questions.map((q) =>
        q.id === id ? { ...q, text: editDraft.trim() } : q
      )
    );
    setEditingId(null);
  };

  const handleAddQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestionText.trim()) return;
    const nextNumber = String(questions.length + 1);
    const marks = newQuestionMarks
      ? Math.max(1, parseInt(newQuestionMarks, 10) || 1)
      : undefined;
    const item: QuestionItem = {
      id: `q-${Date.now()}`,
      number: nextNumber,
      text: newQuestionText.trim(),
      marks,
      sourcePage: 1,
      selected: true,
      subquestions: [],
    };
    onQuestionsChange([...questions, item]);
    setNewQuestionText('');
    setNewQuestionMarks('');
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      {/* Main 70% Questions List (open list with hairline dividers) */}
      <div className="space-y-5 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#172033]">
              Detected questions
            </h2>
            <p className="text-xs text-[#64748B]">
              Select, edit, reorder, or add questions to include in your
              assignment.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {hasRawText && onReanalyzeWithAi && (
              <>
                <button
                  type="button"
                  onClick={onReanalyzeWithAi}
                  disabled={reanalyzing}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4F46E5] hover:underline disabled:opacity-50"
                >
                  {reanalyzing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {reanalyzing ? 'Arranging...' : 'Re-check & arrange with AI'}
                  </span>
                </button>
                <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
              </>
            )}
            <button
              type="button"
              onClick={() => selectAll(true)}
              className="text-xs font-medium text-[#4F46E5] hover:underline"
            >
              Select all
            </button>
            <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => selectAll(false)}
              className="text-xs font-medium text-[#64748B] hover:text-[#172033]"
            >
              Deselect all
            </button>
          </div>
        </div>

        {documentContext && (
          <p className="border-t border-[#E2E8F0] pt-3 text-xs leading-relaxed text-[#64748B]">
            <span className="font-semibold text-[#172033]">
              Shared document context:{' '}
            </span>
            {documentContext}
          </p>
        )}

        <div className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0]">
          {questions.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#64748B]">
              No questions available yet. Add a question below or return to
              Step 1.
            </div>
          ) : (
            questions.map((q, idx) => {
              const isExpanded = expandedIds[q.id] ?? true;
              const isEditing = editingId === q.id;
              return (
                <div key={q.id} className="py-4">
                  <div className="flex items-start gap-3">
                    <input
                      id={`chk-${q.id}`}
                      type="checkbox"
                      checked={q.selected}
                      onChange={() => toggleQuestion(q.id)}
                      aria-label={`Select Question ${q.number}`}
                      className="mt-1 h-4 w-4 rounded border-[#CBD5E1] text-[#4F46E5] focus:ring-[#4F46E5]"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor={`chk-${q.id}`}
                          className="text-xs font-semibold text-[#4F46E5] cursor-pointer"
                        >
                          Question {q.number}
                          {q.sourcePage ? (
                            <span className="ml-2 font-normal text-[#64748B]">
                              · Source p.{q.sourcePage}
                            </span>
                          ) : null}
                        </label>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className="inline-flex items-center gap-1 text-xs text-[#64748B]">
                            <span>Marks:</span>
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={q.marks ?? ''}
                              onChange={(e) => updateMarks(q.id, e.target.value)}
                              aria-label={`Marks for Question ${q.number}`}
                              placeholder="—"
                              className="w-14 rounded border border-[#E2E8F0] px-1.5 py-0.5 text-xs text-[#172033] tabular-nums focus:border-[#4F46E5] focus:outline-none"
                            />
                          </label>

                          <button
                            type="button"
                            aria-label={`Move Question ${q.number} up`}
                            disabled={idx === 0}
                            onClick={() => moveQuestion(idx, -1)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033] disabled:opacity-35"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move Question ${q.number} down`}
                            disabled={idx === questions.length - 1}
                            onClick={() => moveQuestion(idx, 1)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033] disabled:opacity-35"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Edit Question ${q.number}`}
                            onClick={() => {
                              setEditingId(q.id);
                              setEditDraft(q.text);
                            }}
                            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete Question ${q.number}`}
                            onClick={() => setPendingDelete(q)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#DC2626] hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {isEditing ? (
                        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                          <textarea
                            rows={2}
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            aria-label={`Edit text for Question ${q.number}`}
                            className="flex-1 rounded-lg border border-[#4F46E5] px-3 py-2 text-sm text-[#172033] focus:outline-none"
                          />
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => saveEdit(q.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#4F46E5] px-3 py-2 text-xs font-medium text-white hover:bg-[#4338CA]"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>Save</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs font-medium text-[#64748B]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-1.5 text-sm leading-relaxed text-[#172033]">
                          {q.text}
                        </p>
                      )}

                      {q.subquestions.length > 0 && (
                        <div className="mt-3">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() =>
                              setExpandedIds((prev) => ({
                                ...prev,
                                [q.id]: !isExpanded,
                              }))
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#172033]"
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                            <span>Subquestions ({q.subquestions.length})</span>
                          </button>

                          {isExpanded && (
                            <div className="mt-2 space-y-2 border-t border-[#E2E8F0] pt-2.5 pl-4">
                              {q.subquestions.map((sq) => (
                                <label
                                  key={sq.id}
                                  className="flex items-start gap-2.5 text-sm text-[#172033] cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={sq.selected}
                                    onChange={() =>
                                      toggleSubquestion(q.id, sq.id)
                                    }
                                    className="mt-1 h-4 w-4 rounded border-[#CBD5E1] text-[#4F46E5] focus:ring-[#4F46E5]"
                                  />
                                  <span>
                                    <strong className="font-medium text-[#4F46E5]">
                                      {sq.label}
                                    </strong>{' '}
                                    {sq.text}
                                    {sq.marks ? (
                                      <span className="ml-1.5 text-xs text-[#64748B]">
                                        ({sq.marks}m)
                                      </span>
                                    ) : null}
                                  </span>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Add New Question (flat inline form) */}
        <form onSubmit={handleAddQuestion} className="pt-2">
          <div className="text-xs font-semibold text-[#172033]">
            Add a question manually
          </div>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={newQuestionText}
              onChange={(e) => setNewQuestionText(e.target.value)}
              placeholder="Type a new assignment question..."
              aria-label="New question text"
              className="flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] placeholder:text-[#94A3B8] focus:border-[#4F46E5] focus:outline-none"
            />
            <input
              type="number"
              min={1}
              max={100}
              value={newQuestionMarks}
              onChange={(e) => setNewQuestionMarks(e.target.value)}
              placeholder="Marks"
              aria-label="New question marks"
              className="w-24 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] placeholder:text-[#94A3B8] focus:border-[#4F46E5] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newQuestionText.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#172033] hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add question</span>
            </button>
          </div>
        </form>
      </div>

      {/* Right 30% Open Column */}
      <aside className="space-y-6 border-t border-[#E2E8F0] pt-6 lg:col-span-4 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0">
        <div>
          <h3 className="text-sm font-semibold text-[#172033]">
            Source page selection
          </h3>
          <p className="mt-1 text-xs text-[#64748B]">
            Controls which uploaded document pages questions are extracted from
            (separate from output page count).
          </p>

          <div className="mt-3 space-y-2">
            {(
              [
                {
                  id: 'all',
                  label: `All source pages (${sourcePagesCount || 1})`,
                },
                { id: 'specific', label: 'Specific source pages' },
                { id: 'range', label: 'Custom page range' },
              ] as const
            ).map((opt) => (
              <label
                key={opt.id}
                className="flex items-center gap-2 text-sm text-[#172033] cursor-pointer"
              >
                <input
                  type="radio"
                  name="source-page-mode"
                  checked={filterMode === opt.id}
                  onChange={() => {
                    setFilterMode(opt.id);
                    if (opt.id === 'all') onSourcePageFilterChange('all');
                  }}
                  className="text-[#4F46E5] focus:ring-[#4F46E5]"
                />
                <span>{opt.label}</span>
              </label>
            ))}

            {filterMode !== 'all' && (
              <input
                type="text"
                value={sourcePageFilter === 'all' ? '' : sourcePageFilter}
                onChange={(e) => onSourcePageFilterChange(e.target.value)}
                placeholder={
                  filterMode === 'range' ? 'e.g. 1-3' : 'e.g. 1, 3'
                }
                aria-label="Source page filter input"
                className="mt-2 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:bg-white focus:outline-none"
              />
            )}
          </div>
        </div>

        <div className="border-t border-[#E2E8F0] pt-5">
          <dl className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-[#64748B]">Selected questions</dt>
              <dd className="font-semibold text-[#172033] tabular-nums">
                {selectedCount} of {questions.length}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[#64748B]">Total specified marks</dt>
              <dd className="font-semibold text-[#172033] tabular-nums">
                {totalMarks > 0 ? totalMarks : 'Not set'}
              </dd>
            </div>
          </dl>

          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={onContinue}
              disabled={selectedCount === 0}
              className="w-full rounded-lg bg-[#4F46E5] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4338CA] disabled:opacity-50"
            >
              Generate Answers
            </button>
            <button
              type="button"
              onClick={onBack}
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#172033] hover:bg-[#F8FAFC]"
            >
              Back to Upload
            </button>
          </div>
        </div>
      </aside>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={`Delete Question ${pendingDelete?.number || ''}?`}
        description="This removes the question from your assignment list. Any answer written for this question will no longer appear."
        confirmLabel="Delete question"
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDeleteQuestion}
      />
    </div>
  );
}
