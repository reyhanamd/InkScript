'use client';

import React, { useEffect, useState } from 'react';
import { Trash2, ShieldCheck, RotateCcw } from 'lucide-react';
import TopNav from '@/components/TopNav';
import Footer from '@/components/Footer';
import ConfirmDialog from '@/components/ConfirmDialog';
import {
  HANDWRITING_TEMPLATES,
  LANGUAGE_OPTIONS,
  PAPER_TEMPLATES,
} from '@/lib/templates';
import {
  clearAllAssignments,
  loadUserPreferences,
  resetUserPreferences,
  saveUserPreferences,
} from '@/lib/storage';
import { UserPreferences } from '@/lib/types';

export default function SettingsPage() {
  const [prefs, setPrefs] = useState<UserPreferences>(loadUserPreferences);
  const [prefsMessage, setPrefsMessage] = useState<string | null>(null);
  const [privacyMessage, setPrivacyMessage] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    'clear-assignments' | 'reset-prefs' | null
  >(null);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setPrefs(loadUserPreferences());
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSavePrefs = (next: UserPreferences) => {
    setPrefs(next);
    saveUserPreferences(next);
    setPrefsMessage('Default preferences saved.');
    setTimeout(() => setPrefsMessage(null), 2500);
  };

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#172033]">
      <TopNav />

      <main className="mx-auto w-full max-w-[880px] flex-1 px-4 py-8 sm:px-6 lg:py-10">
        <div className="border-b border-[#E2E8F0] pb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-[#172033] sm:text-[28px]">
            Settings
          </h1>
          <p className="mt-1.5 text-sm text-[#64748B]">
            Customize default assignment formatting and manage locally stored
            data.
          </p>
        </div>

        {/* Default Assignment Settings (open layout with hairline dividers) */}
        <section
          aria-labelledby="default-settings-heading"
          className="border-b border-[#E2E8F0] py-8"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                id="default-settings-heading"
                className="text-lg font-semibold text-[#172033]"
              >
                Default assignment settings
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Applied automatically whenever you start a new assignment.
              </p>
            </div>
            {prefsMessage && (
              <span className="text-xs font-medium text-[#16A34A]">
                {prefsMessage}
              </span>
            )}
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="default-language"
                className="block text-sm font-medium text-[#172033]"
              >
                Default answer language
              </label>
              <select
                id="default-language"
                value={prefs.defaultLanguage}
                onChange={(e) =>
                  handleSavePrefs({ ...prefs, defaultLanguage: e.target.value })
                }
                className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:outline-none"
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="default-length"
                className="block text-sm font-medium text-[#172033]"
              >
                Default answer length
              </label>
              <select
                id="default-length"
                value={prefs.defaultLengthPreset}
                onChange={(e) =>
                  handleSavePrefs({
                    ...prefs,
                    defaultLengthPreset: e.target
                      .value as UserPreferences['defaultLengthPreset'],
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:outline-none"
              >
                <option value="short">Short (~75 words)</option>
                <option value="medium">Medium (~165 words)</option>
                <option value="detailed">Detailed (~320 words)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="default-page-size"
                className="block text-sm font-medium text-[#172033]"
              >
                Default page size
              </label>
              <select
                id="default-page-size"
                value={prefs.defaultPageSize}
                onChange={(e) =>
                  handleSavePrefs({
                    ...prefs,
                    defaultPageSize: e.target
                      .value as UserPreferences['defaultPageSize'],
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:outline-none"
              >
                <option value="A4">A4 (210 × 297 mm)</option>
                <option value="Letter">US Letter (8.5 × 11 in)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="default-handwriting"
                className="block text-sm font-medium text-[#172033]"
              >
                Default handwriting template
              </label>
              <select
                id="default-handwriting"
                value={prefs.defaultHandwritingTemplateId}
                onChange={(e) =>
                  handleSavePrefs({
                    ...prefs,
                    defaultHandwritingTemplateId: e.target.value,
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:outline-none"
              >
                {HANDWRITING_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.category})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="default-paper"
                className="block text-sm font-medium text-[#172033]"
              >
                Default paper template
              </label>
              <select
                id="default-paper"
                value={prefs.defaultPaperTemplateId}
                onChange={(e) =>
                  handleSavePrefs({
                    ...prefs,
                    defaultPaperTemplateId: e.target.value,
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4F46E5] focus:outline-none"
              >
                {PAPER_TEMPLATES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.description}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Privacy Settings */}
        <section aria-labelledby="privacy-settings-heading" className="py-8">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#4F46E5]" aria-hidden="true" />
            <h2
              id="privacy-settings-heading"
              className="text-lg font-semibold text-[#172033]"
            >
              Privacy &amp; stored data
            </h2>
          </div>

          <div className="mt-4 space-y-2.5 text-sm text-[#64748B]">
            <p>
              <strong className="font-medium text-[#172033]">
                Uploaded files:
              </strong>{' '}
              PDF, DOCX, and TXT files are processed purely in server memory
              during upload and discarded immediately—no uploaded documents are
              retained on the server.
            </p>
            <p>
              <strong className="font-medium text-[#172033]">
                Saved assignments &amp; preferences:
              </strong>{' '}
              Stored locally in your browser until you delete them.
            </p>
            <p>
              <strong className="font-medium text-[#172033]">
                AI answer generation:
              </strong>{' '}
              Powered automatically via server-side environment configuration
              with the optimal academic model selected automatically.
            </p>
          </div>

          {privacyMessage && (
            <p className="mt-3 text-sm font-medium text-[#16A34A]">
              {privacyMessage}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setConfirmAction('clear-assignments')}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-[#DC2626] hover:bg-red-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Clear local assignments</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmAction('reset-prefs')}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Reset default preferences</span>
            </button>
          </div>
        </section>
      </main>

      <ConfirmDialog
        open={confirmAction === 'clear-assignments'}
        title="Clear all saved assignments?"
        description="This permanently removes all locally saved assignments from this browser. This action cannot be undone."
        confirmLabel="Clear assignments"
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          clearAllAssignments();
          setConfirmAction(null);
          setPrivacyMessage('All locally saved assignments cleared.');
        }}
      />

      <ConfirmDialog
        open={confirmAction === 'reset-prefs'}
        title="Reset default preferences?"
        description="Your default language, answer length, page size, handwriting template, and paper template will revert to initial defaults."
        confirmLabel="Reset preferences"
        destructive={false}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          resetUserPreferences();
          setPrefs(loadUserPreferences());
          setConfirmAction(null);
          setPrivacyMessage('Default preferences reset.');
        }}
      />

      <Footer />
    </div>
  );
}
