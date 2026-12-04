'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { X } from 'lucide-react';
import { HANDWRITING_TEMPLATES, PAPER_TEMPLATES } from '@/lib/templates';

type FooterSection = 'About' | 'Privacy' | 'Terms' | 'Contact' | 'Help' | null;

const FOOTER_CONTENT: Record<
  Exclude<FooterSection, null>,
  { title: string; body: string[] }
> = {
  About: {
    title: 'About InkScript',
    body: [
      'InkScript turns typed or uploaded assignment questions into clean, print-ready handwritten-style PDFs.',
      `It combines document parsing (PDF, DOCX, TXT, and scanned OCR), automatic AI answer generation, ${HANDWRITING_TEMPLATES.length} genuine handwriting styles, ${PAPER_TEMPLATES.length} notebook templates, and deterministic page fitting.`,
    ],
  },
  Privacy: {
    title: 'Privacy & Data Handling',
    body: [
      'Uploaded PDFs and DOCX files are parsed strictly in server memory during your request and discarded immediately afterward.',
      'Saved assignments and preferences are stored locally in your browser. You can clear all local data anytime from Settings.',
    ],
  },
  Terms: {
    title: 'Terms of Use',
    body: [
      'InkScript is an assistive writing and formatting tool. Always review generated answers for accuracy and follow your institution’s academic guidelines.',
      'All handwriting templates use open-source OFL-licensed fonts suitable for personal and academic PDF exports.',
    ],
  },
  Contact: {
    title: 'Contact & Feedback',
    body: [
      'Have a question about document parsing, handwriting styles, or PDF export?',
      'Email: rehan515ahmad@gmail.com',
      'GitHub: github.com/reyhanamd',
    ],
  },
  Help: {
    title: 'Quick Workflow Guide',
    body: [
      '1. Upload a PDF, DOCX, or TXT assignment (or paste questions directly). Scanned PDFs automatically run browser OCR.',
      '2. Review and select specific questions or source pages, then generate answers with AI or write/edit answers manually.',
      '3. Pick a handwriting template, notebook paper style, and target output page count, then preview and download your print-ready PDF.',
    ],
  },
};

export default function Footer() {
  const [activeModal, setActiveModal] = useState<FooterSection>(null);
  const info = activeModal ? FOOTER_CONTENT[activeModal] : null;

  return (
    <>
      <footer className="no-print border-t border-[#E2E8F0] bg-[#F8FAFC]">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-[#64748B]">
            <span className="inline-flex items-center gap-2 font-semibold text-[#172033]">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded bg-[#4F46E5]">
                <Image
                  src="/inkscript-logo.jpg"
                  alt=""
                  width={20}
                  height={20}
                  referrerPolicy="no-referrer"
                  className="h-5 w-5 scale-110 object-cover"
                />
              </span>
              <span>InkScript</span>
            </span>
            <span aria-hidden="true">·</span>
            <a
              href="mailto:rehan515ahmad@gmail.com"
              className="hover:text-[#172033] hover:underline underline-offset-4"
            >
              rehan515ahmad@gmail.com
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://github.com/reyhanamd"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#172033] hover:underline underline-offset-4"
            >
              GitHub (@reyhanamd)
            </a>
          </div>

          <nav
            aria-label="Footer links"
            className="flex flex-wrap items-center gap-6"
          >
            {(['About', 'Privacy', 'Terms', 'Contact', 'Help'] as const).map(
              (item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setActiveModal(item)}
                  className="text-sm text-[#64748B] transition-colors hover:text-[#172033] hover:underline underline-offset-4 cursor-pointer"
                >
                  {item}
                </button>
              )
            )}
          </nav>
        </div>
      </footer>

      {info && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="footer-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#172033]/40 p-4"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <h2
                id="footer-modal-title"
                className="text-lg font-semibold text-[#172033]"
              >
                {info.title}
              </h2>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setActiveModal(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#64748B]">
              {info.body.map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="rounded-lg bg-[#4F46E5] px-4 py-2 text-sm font-medium text-white hover:bg-[#4338CA]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
