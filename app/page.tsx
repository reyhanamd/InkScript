import Link from 'next/link';
import {
  FileText,
  Sparkles,
  PenTool,
  Layers,
  BookOpen,
  Download,
  ArrowRight,
} from 'lucide-react';
import TopNav from '@/components/TopNav';
import Footer from '@/components/Footer';
import HeroNotebookShowcase from '@/components/HeroNotebookShowcase';
import { HANDWRITING_TEMPLATES, PAPER_TEMPLATES } from '@/lib/templates';

const STEPS = [
  {
    number: '01.',
    title: 'Upload your questions',
    description:
      'Drop a PDF, DOCX, or TXT assignment—or paste questions directly. Scanned PDFs run browser OCR automatically, and you pick exact questions or source pages.',
  },
  {
    number: '02.',
    title: 'Customize handwriting',
    description:
      `Generate structured answers automatically or edit text directly. Choose from ${HANDWRITING_TEMPLATES.length} neural handwriting styles, ${PAPER_TEMPLATES.length} paper templates, and an exact page count.`,
  },
  {
    number: '03.',
    title: 'Download your assignment',
    description:
      'Inspect every rendered page in live preview, adjust margins or spacing if needed, and export a crisp, print-ready A4 or Letter PDF.',
  },
];

const FEATURES = [
  {
    icon: FileText,
    title: 'PDF and DOCX support',
    description:
      'Extracts numbered questions, subquestions, headings, and tables from PDF, DOCX, and TXT files—with automatic OCR fallback for scanned pages.',
  },
  {
    icon: Sparkles,
    title: 'AI-generated answers',
    description:
      'Automatically creates concise or detailed academic answers tailored by subject, marks, language, and formatting style.',
  },
  {
    icon: PenTool,
    title: 'Multiple handwriting styles',
    description:
      `Browse ${HANDWRITING_TEMPLATES.length} authentic neural handwriting templates across 10 categories—from reference-inspired student notes to IAM-OnDB flowing cursive.`,
  },
  {
    icon: Layers,
    title: 'Custom page count',
    description:
      'Set automatic, exact, minimum, or maximum output pages. Our fitting engine calculates line capacity without shrinking text unreadably.',
  },
  {
    icon: BookOpen,
    title: 'Notebook templates',
    description:
      'Pair any handwriting style with standard ruled, college-ruled, wide-ruled, graph, dotted, cream archival, or assignment sheet paper.',
  },
  {
    icon: Download,
    title: 'Print-ready PDF export',
    description:
      'Preview every page at high resolution and export an exact-match PDF, individual PNG pages, plain answer text, or send straight to print.',
  },
];

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white text-[#172033]">
      <TopNav />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="border-b border-[#E2E8F0] bg-white">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:py-16">
            <div className="lg:col-span-6">
              <h1
                className="font-semibold tracking-tight text-[#172033] text-balance"
                style={{
                  fontSize: 'clamp(2.25rem, 4vw, 3.25rem)',
                  lineHeight: 1.12,
                }}
              >
                Turn your assignments into handwritten pages.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#64748B] sm:text-lg">
                Upload your questions, generate answers with AI, choose your
                handwriting style, and download a print-ready assignment.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/workspace"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#4F46E5] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[#4338CA] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5]"
                >
                  <span>Create Assignment</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/styles"
                  className="inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-5 py-3 text-sm font-medium text-[#172033] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5]"
                >
                  Explore handwriting styles
                </Link>
                <Link
                  href="/restyle"
                  className="inline-flex items-center justify-center rounded-lg px-3 py-3 text-sm font-medium text-[#4F46E5] transition-colors hover:underline underline-offset-4 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5]"
                >
                  Restyle handwritten pages
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <HeroNotebookShowcase />
            </div>
          </div>
        </section>

        {/* Three-Step Workflow (open editorial columns, zero boxes) */}
        <section
          id="how-it-works"
          className="border-b border-[#E2E8F0] bg-[#F8FAFC]"
        >
          <div className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 lg:py-16">
            <div className="max-w-xl">
              <h2 className="text-2xl font-semibold tracking-tight text-[#172033] sm:text-[26px]">
                From question sheet to handwritten PDF in three clear steps
              </h2>
              <p className="mt-2 text-sm text-[#64748B] sm:text-base">
                Every stage keeps your edits intact so you stay in complete
                control of both content and layout.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3">
              {STEPS.map((step) => (
                <div
                  key={step.number}
                  className="border-t border-[#CBD5E1] pt-5"
                >
                  <div className="font-mono text-sm font-semibold text-[#4F46E5] tabular-nums">
                    {step.number}
                  </div>
                  <h3 className="mt-2.5 text-lg font-semibold text-[#172033]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#64748B]">
                    {step.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Features Grid */}
        <section className="bg-white">
          <div className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 lg:py-16">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-[#172033] sm:text-[26px]">
                  Built like a calm document workspace
                </h2>
                <p className="mt-2 max-w-2xl text-sm text-[#64748B] sm:text-base">
                  No cluttered menus—just accurate parsing, structured answers,
                  authentic notebook typography, and deterministic pagination.
                </p>
              </div>
              <Link
                href="/workspace"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#4F46E5] hover:text-[#4338CA] whitespace-nowrap"
              >
                <span>Open workspace</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="border-t border-[#E2E8F0] pt-5"
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon
                        className="h-4 w-4 text-[#4F46E5] shrink-0"
                        aria-hidden="true"
                      />
                      <h3 className="text-base font-semibold text-[#172033]">
                        {feat.title}
                      </h3>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-[#64748B]">
                      {feat.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
