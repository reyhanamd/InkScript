<div align="center">

<img src="public/inkscript-logo.jpg" alt="InkScript App Icon & Logo" width="96" height="96" />

# InkScript — AI Assignment to Handwriting Studio

**Turn assignment documents, question photos, and handwritten notes into authentic, print-ready handwritten notebook PDFs in real time.**

[![License: MIT](https://img.shields.io/badge/License-MIT-4F46E5.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-15.4-172033?logo=next.js)](package.json)
[![React](https://img.shields.io/badge/React-19.2-2563EB?logo=react)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript)](tsconfig.json)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-0EA5E9?logo=tailwindcss)](app/globals.css)
[![Unit Tests](https://img.shields.io/badge/Unit_Tests-34%2F34_Passing-16A34A.svg)](#testing--verification)

---

*25 Handwriting Styles · 23 Notebook Sheets · Instant Handwriting & Page Cloning · Optical Scan & PDF Filters · Streaming AI Answers*

</div>

---

## Table of Contents

1. [Overview](#overview)
2. [Key Features](#key-features)
3. [Working Application Screenshots](#working-application-screenshots)
4. [Reference-Based Handwriting System](#reference-based-handwriting-system)
5. [Handwriting & Page Clone Engine](#handwriting--page-clone-engine)
6. [Camera, Scan & PDF Formation Filters](#camera-scan--pdf-formation-filters)
7. [Architecture & Project Structure](#architecture--project-structure)
8. [API Routes Overview](#api-routes-overview)
9. [Getting Started](#getting-started)
10. [Testing & Verification](#testing--verification)
11. [Privacy & Security](#privacy--security)
12. [MIT License & Open-Source Certificates](#mit-license--open-source-certificates)
13. [Author & Contact](#author--contact)

---

## Overview

**InkScript** (`Assignment Studio`) is a full-stack Next.js 15 web application built for students, educators, and researchers who want typed or uploaded assignments converted into natural, realistic handwritten notebook pages — or want to restyle existing handwritten notes onto clean notebook templates with customized formatting.

Instead of placing flat typed text over static images, InkScript features an HTML5 Canvas handwriting rendering engine paired with:
- A **15-metric handwriting style analysis configuration** and **3 signature academic presets** (`Fine Cursive Assignment`, `Spacious Student Handwriting`, `Neat Blue Assignment Notes`)
- An **instant real-time Handwriting & Page Clone Engine** that cleans ink/highlights off an uploaded sample sheet via pixel inpainting while matching ink color, stroke size, slant, and notebook rulings
- **Organic human imperfections** including non-uniform margin drift, variable word spacing, natural strike-through mistakes and caret insertions (`^word`), and varied per-page fold creases
- **Real-time AI streaming** for generating and structuring structured academic answers (`### headings`, bullet lists, circled numbers, arrow markers, handwritten code blocks, and mathematical equations)
- **Camera, scan, and PDF formation filters** so exports look authentically photographed or app-scanned on paper

---

## Key Features

- **Multi-Format Document Ingestion (`/workspace`)**: Upload **PDF** (both text-based and scanned via browser Tesseract OCR), **DOCX / DOC / ODT / RTF**, **TXT / MD / HTML**, or **PNG / JPG / WEBP** question photos parsed by Vision AI.
- **5-Step Guided Workspace**:
  1. **Upload** — Drag-and-drop file parser or paste questions directly with automatic subject, title, and target length inference.
  2. **Questions** — Select/deselect individual questions or subquestions, assign marks, filter by source PDF page range, reorder, or re-arrange cleanly with AI.
  3. **Answers** — Parallel streaming AI answer generation (`4x` concurrency), markdown structuring (`###`, `-`, `1.`, code blocks, `$math$`), manual live editing, and target word-length tuning.
  4. **Handwriting** — Instant Handwriting & Page Clone uploader, 25 categorized handwriting templates, 23 notebook paper templates, and deterministic page-count fitting (`Auto`, `Exact`, `Min`, `Max`).
  5. **Preview & Export** — Real-time `requestAnimationFrame`-coalesced canvas preview, customizable assignment title & student header (`Keep` / `Remove`), page number positioning & starting number, camera/scan filters, and high-DPI **PDF / PNG / Print / TXT** exports.
- **Dedicated Handwriting & Page Restyler (`/restyle`)**: Upload photos or scanned PDFs of an existing handwritten assignment, OCR and structure them cleanly (or preserve exact wording), then rewrite onto a brand-new handwriting style, ink, paper sheet, or cloned page.
- **25 Handwriting Styles (`/styles`)**: Filter across 10 handwriting categories (`Neat student handwriting`, `Cursive handwriting`, `Natural handwritten print`, `Compact handwriting`, etc.), live-preview custom text across 23 paper textures, star favorites, and swap pen ink presets.
- **Local Assignment Vault (`/assignments`)**: Automatically debounced browser storage for drafts and completed assignments with instant search, inline rename, duplicate, direct PDF export, and delete.
- **Persistent Preferences & Privacy Controls (`/settings`)**: Configure default language, answer length, paper size (`A4` / `Letter`), default handwriting/paper templates, and one-click local storage reset.
- **Custom App Brand Icon & Dynamic Social Assets**: Branded InkScript SVG/raster mark (`public/inkscript-logo.jpg`) wired into Next.js App Router metadata routes (`app/icon.tsx`, `app/apple-icon.tsx`, `app/opengraph-image.tsx`).

---

## Working Application Screenshots

> All screenshots below were captured directly from the live running application (`http://localhost:3000`) at `1440×900` in headless Chromium.

### 1. Landing Showcase (`/`)
Clean editorial hero featuring live interactive handwritten sample switching (`Neat Student`, `Natural Cursive`, `Compact Notes`), 3-step workflow breakdown, and direct launch actions.

![InkScript Home Landing Showcase](docs/screenshots/doc-home.png)

---

### 2. Handwriting Template Library (`/styles`)
Browse all **25 handwriting styles** (including the 3 reference-inspired academic presets), customize live sample text, swap pen inks, switch among 23 notebook papers, and inspect exact slant/join/heading metadata.

![InkScript Handwriting Template Library](docs/screenshots/doc-styles.png)

---

### 3. Workspace Step 1 — Upload & Auto-Extraction (`/workspace`)
Upload multi-format files or paste raw questions; title, subject, source page count, and question marks are extracted automatically.

<details>
<summary>View Empty Upload Dropzone & Populated Extraction State</summary>

#### Empty Upload State
![Workspace Step 1 Upload](docs/screenshots/doc-workspace-upload.png)

#### Sample Assignment Loaded & Auto-Filled
![Workspace Step 1 Loaded](docs/screenshots/doc-workspace-upload-loaded.png)

</details>

![Workspace Step 1 Loaded](docs/screenshots/doc-workspace-upload-loaded.png)

---

### 4. Workspace Step 2 — Question Organizer (`/workspace`)
Toggle questions or nested subquestions (`4(a)`, `4(b)`), edit marks, filter source PDF pages (`1, 3-5`), add manual questions, or run AI question arrangement.

![Workspace Step 2 Questions](docs/screenshots/doc-workspace-questions.png)

---

### 5. Workspace Step 3 — Streaming AI Answer Editor (`/workspace`)
Generate, edit, and regenerate structured academic answers with headings, bullet points, equations, and code snippets tailored to marks and target length.

![Workspace Step 3 Answers](docs/screenshots/doc-workspace-answers.png)

---

### 6. Workspace Step 4 — Handwriting Clone & Page Fitting (`/workspace`)
Upload any handwritten page PNG/photo to clone its exact cleaned sheet and ink/ruling rhythm in ~200ms, or select from the 25 handwriting presets and exact page-count rules.

![Workspace Step 4 Handwriting & Clone](docs/screenshots/doc-workspace-handwriting.png)

---

### 7. Workspace Step 5 — Live Preview, Realistic Presets, Filters & Export (`/workspace`)

#### A. Exact Cloned Sheet Mode (`Exact uploaded page` + Authentic Cuts)
Ink and cyan/yellow highlighter streaks are automatically inpainted off the user's uploaded notebook sheet while keeping its genuine paper folds, lighting, ruling pitch, and matched ballpoint ink.

![Workspace Step 5 Cloned Page Preview](docs/screenshots/doc-workspace-preview.png)

#### B. Reference Preset 3 (`Neat Blue Assignment Notes` + `Natural Phone Photo` Filter)
Features neat royal-blue handwriting, cyan-highlighted headings, `Q1.`/`Ans.` margin cues, subtle organic caret corrections, camera grain/shadow lighting, and customizable header & page numbering.

![Workspace Step 5 Neat Blue Phone Photo Preview](docs/screenshots/doc-workspace-preview-neat.png)

---

### 8. Dedicated Handwriting & Page Restyler (`/restyle`)
Upload photos or a scanned PDF of an existing handwritten notebook assignment and transform its handwriting, paper stock, ink color, page numbers, folds, and scan appearance without mixing workflows.

![Handwriting & Page Restyler](docs/screenshots/doc-restyle.png)

---

### 9. My Assignments Vault (`/assignments`) & Settings (`/settings`)

| Saved Assignments Manager (`/assignments`) | Default Preferences & Privacy (`/settings`) |
| :---: | :---: |
| ![My Assignments](docs/screenshots/doc-assignments.png) | ![Settings & Privacy](docs/screenshots/doc-settings.png) |

---

## Reference-Based Handwriting System

Every preset is backed by a reusable 15-metric `HandwritingStyleAnalysis` profile (`lib/handwriting-analysis.ts`) covering:
1. Letter slant (`slantDegrees`)
2. Letter height (`fontSize` & x-height ratio)
3. Character width (`charWidthRatio`)
4. Word spacing (`wordSpacingRatio`)
5. Character spacing (`characterSpacing`)
6. Line spacing (`lineSpacing`)
7. Baseline consistency (`baselineVariation`)
8. Stroke thickness (`penThickness`)
9. Pen color (`penColor`)
10. Letter connections (`joinStyle`: print, semi-cursive, cursive)
11. Uppercase vs lowercase proportion
12. Natural writing irregularities (drift, slant jitter, strike-cuts, caret insertions)
13. Paragraph writing density (`compact`, `medium`, `spacious`)
14. Heading appearance (underlined, double-underlined, light-cyan highlight stroke)
15. Overall handwriting neatness

### Featured Reference-Inspired Presets
- **Fine Cursive Assignment (`fine-cursive-assignment`)**: Fine slate-navy/blue-gray pen (`#243963`), slight rightward slant (`-2.6°`), connected lowercase curves, underlined headings, handwritten indented code blocks.
- **Spacious Student Handwriting (`spacious-student`)**: Larger dark blue-charcoal script (`#1B253A`), wider word gaps and vertical rhythm, `1)` margin question numbers, open paragraph pacing.
- **Neat Blue Assignment Notes (`neat-blue-notes`)**: Crisp royal ballpoint blue (`#1E4499`), distinct uppercase/lowercase proportions, light-cyan underlined heading highlights, circled point numbers (`①`, `②`, `③`), and `Q1.` / `Ans.` left-margin labels.

---

## Handwriting & Page Clone Engine

Located across `lib/handwriting-clone.ts`, `lib/handwriting-clone-browser.ts`, and `components/HandwritingClonePanel.tsx`:

1. **Instant Client-Side Pixel Analysis (~200ms)**:
   - Measures dominant paper color and lifts dim camera paper cleanly (`normalizeCleanPaperHex`)
   - Samples genuine pen ink color, stroke thickness, estimated character height, horizontal ruling pitch, and vertical left margin rule offset
   - Runs `inpaintInkFromPagePixels` to strip previous handwritten ink, top-right date/page boxes, and cyan/yellow highlighter strokes while keeping authentic ruled lines and paper grain intact
2. **Non-Blocking Vision AI Refinement**:
   - Optionally calls `/api/nvidia/analyze-handwriting-clone` in the background to refine slant angle, cursive join style, and formatting cues without ever blocking UI interaction
3. **Two Seamless Modes**:
   - **Exact uploaded page**: Writes your new assignment directly onto the cleaned cloned notebook sheet aligned to its original rulings
   - **Same page style**: Applies the extracted handwriting metrics, ink color, and matched ruled paper cleanly across unlimited print sheets

---

## Camera, Scan & PDF Formation Filters

Configured in `lib/handwriting-realism.ts` and `lib/pdf-export.ts`:

- **7 Camera & Scan Presets**: `Original Clean`, `CamScanner Clean`, `Natural Phone Photo`, `Flatbed Scanner PDF`, `B&W Photocopy (Xerox)`, `Warm Desk Lamp`, `Soft Aged Print`
- **Real-Time Filter Sliders**: Optical blur (`0–1.20 px`), directional page shadow (`0–100%`), paper/sensor grain (`0–100%`), contrast (`0.85–1.35×`), and per-page scan tilt
- **4 PDF Formation Styles**:
  - `Clean Print PDF` — High-resolution crisp archival export
  - `Scanned PDF (App Scan)` — Balanced phone/app scanner look
  - `Compact Portal PDF` — Optimized smaller file size for LMS/portal uploads
  - `Grayscale Scan PDF` — Classic monochrome photocopier / scanner PDF
- **Varied Human Realism**:
  - **Mistakes & cuts**: Subtle or natural strike-through words and superscript `^caret` corrections placed only where horizontal line space permits
  - **Paper folds**: Per-page deterministic fold locations (never folding every page at the exact same pixel) with realistic highlight/crease shading
  - **Natural margin drift**: Subtle line-by-line horizontal wander so consecutive lines never start in an artificial ruler-straight computer column

---

## Architecture & Project Structure

```text
├── app/
│   ├── api/
│   │   ├── documents/parse/        # In-memory PDF (unpdf), DOCX (mammoth), TXT/HTML/RTF parser
│   │   └── nvidia/                 # Server-side AI routes (generate, analyze-questions, read-image,
│   │                               #   analyze-handwriting-clone, restyle-handwriting, models)
│   ├── assignments/                # Saved browser drafts manager
│   ├── restyle/                    # Handwriting & Page Restyler route
│   ├── settings/                   # Default formatting & privacy controls
│   ├── styles/                     # 25-style Handwriting Template Library
│   ├── workspace/                  # 5-step Assignment Workspace
│   ├── icon.tsx / apple-icon.tsx   # Branded InkScript favicon & Apple touch icon
│   ├── opengraph-image.tsx         # Dynamic OpenGraph social share card
│   ├── layout.tsx                  # Root layout loading 21 SIL OFL handwriting font families
│   └── page.tsx                    # Landing showcase
├── components/
│   ├── HandwritingClonePanel.tsx   # Upload & instant pixel-clean cloning UI
│   ├── HandwrittenSamplePreview.tsx# Lazy IntersectionObserver style card renderer
│   ├── TopNav.tsx / Footer.tsx     # Navigation + interactive About/Privacy/Terms/Help modals
│   ├── restyler/                   # Restyler interactive client UI
│   └── workspace/                  # StepUpload, StepQuestions, StepAnswers, StepHandwriting, StepPreview
├── docs/screenshots/               # Verified application screenshots (1440×900)
├── lib/
│   ├── handwriting-analysis.ts     # 15-metric style analysis + reference presets
│   ├── handwriting-clone.ts        # Pixel analysis, ink/highlighter inpainting & clone resolver
│   ├── handwriting-clone-browser.ts# Non-blocking browser canvas clone pipeline
│   ├── handwriting-realism.ts      # Line drift, mistakes/cuts, page folds, camera filters & PDF profiles
│   ├── handwriting-renderer.ts     # Core HTML5 Canvas realistic handwriting & paper renderer
│   ├── model-selection.ts          # Dynamic Vision & LLM model ranking/fallback chain
│   ├── page-fitting.ts             # Exact glyph-width pagination & page-count constraint solver
│   ├── page-numbering.ts           # Keep/remove & custom starting page numbers
│   ├── pdf-export.ts               # jsPDF, high-DPI PNG, TXT & hidden-iframe print export
│   ├── question-parser.ts          # Structured question/subquestion/marks extraction
│   ├── restyler-utils.ts           # OCR cleanup & Markdown block builder for Restyler
│   ├── storage.ts                  # Client-side localStorage persistence & preferences
│   └── templates.ts                # 25 handwriting templates & 23 notebook paper definitions
├── public/
│   ├── inkscript-logo.jpg          # Brand logo & icon mark
│   └── assets/aistudio/            # Sample handwritten assignment references
├── LICENSE                         # MIT License
└── .env.example                    # Environment variable template
```

---

## API Routes Overview

| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/api/documents/parse` | `POST` | Parses uploaded `PDF`, `DOCX`, `DOC`, `ODT`, `RTF`, `TXT`, `MD`, or `HTML` in memory and flags scanned pages for client OCR |
| `/api/nvidia/analyze-questions` | `POST` | Structures extracted assignment text into numbered questions, subquestions, marks, and context |
| `/api/nvidia/generate` | `POST` | Streams academic answers via Server-Sent Events (SSE) with automatic model fallback and `<think>` tag filtering |
| `/api/nvidia/read-image` | `POST` | Vision AI transcription for uploaded question images or handwritten assignments |
| `/api/nvidia/analyze-handwriting-clone` | `POST` | Vision AI style estimation (slant, cursive join style, heading style, question numbering) for cloned sheets |
| `/api/nvidia/restyle-handwriting` | `POST` | Cleans and structures raw handwritten OCR transcripts in `Clean & structure` or `Exact wording` mode |
| `/api/nvidia/models` | `GET` | Lists and ranks healthy chat & vision models |

---

## Getting Started

### Prerequisites
- **Node.js 20+** and **npm**

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and supply your server-side API keys (never commit `.env.local` or expose secrets with `NEXT_PUBLIC_`):
```bash
cp .env.example .env.local
```
Relevant environment variables defined in `.env.example`:
- `NVIDIA_API_KEY` — Server-side API key used by `/api/nvidia/*` routes for streaming answer generation, question analysis, and Vision OCR.
- `GEMINI_API_KEY` — Server-side Gemini API key (configured via runtime environment secrets).
- `APP_URL` — Public deployment URL used for self-referential metadata/OpenGraph links.

### 3. Run Development Server
```bash
npm run dev
```
Open `http://localhost:3000` in your browser.

### 4. Production Build & Start
```bash
npm run build
npm run start
```

---

## Testing & Verification

InkScript includes an automated unit test suite (`node:test` via `tsx`) covering style analysis, pixel cleaning/inpainting, margin drift, strike-cut planning, fold variation, camera/PDF profiles, question parsing, model fallback logic, page numbering, and pagination:

```bash
# Run all 34 unit tests
npx --yes tsx --test lib/*.test.ts

# Run ESLint validation
npm run lint

# Verify production build
npm run build
```

---

## Privacy & Security

- Uploaded PDFs, DOCX files, and images are processed strictly in server memory during the active request and discarded immediately afterward.
- API keys (`NVIDIA_API_KEY`, `GEMINI_API_KEY`) remain strictly server-side and are never transmitted to browser code.
- Draft assignments and user preferences stay inside the user's browser `localStorage` and can be cleared anytime from `/settings`.

---

## MIT License & Open-Source Certificates

### MIT License Certificate

```text
================================================================================
                        OPEN SOURCE LICENSE CERTIFICATE
================================================================================
  Software       : InkScript — AI Assignment to Handwriting Studio
  License Type   : MIT License (SPDX: MIT)
  Copyright Year : 2026
  Copyright Holder: Rehan Ahmad (rehan515ahmad@gmail.com | @reyhanamd)
  Status         : Approved Open Source Initiative (OSI) Permissive License
================================================================================
```

This software is released under the **MIT License** — see the [`LICENSE`](LICENSE) file for the complete legal text:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.

---

### Typography & Library Attribution Certificates

- **Handwriting Typography (SIL Open Font License 1.1 — OFL)**:
  All 21 handwriting font families loaded via `next/font/google` in `app/layout.tsx` (`Caveat`, `Patrick Hand`, `Kalam`, `Indie Flower`, `Shadows Into Light`, `Architects Daughter`, `Gloria Hallelujah`, `Homemade Apple`, `Reenie Beanie`, `Satisfy`, `Handlee`, `Sedgwick Ave`, `Edu NSW ACT Foundation`, `Bad Script`, `Coming Soon`, `Dancing Script`, `Just Another Hand`, `Covered By Your Grace`, `Nothing You Could Do`, `Mali`, `Courgette`) alongside UI fonts (`Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`) are licensed under the **SIL Open Font License, Version 1.1**, certifying free commercial, personal, and academic PDF embedding.
- **Core Open-Source Packages**:
  - `Next.js`, `React`, `Tailwind CSS`, `Motion`, `jsPDF`, `pdfjs-dist`, `unpdf` — **MIT / Apache-2.0**
  - `Tesseract.js` — **Apache-2.0**
  - `Lucide React` — **ISC**
  - `Mammoth` — **BSD-2-Clause**

---

## Author & Contact

- **Author**: Rehan Ahmad
- **Email**: [rehan515ahmad@gmail.com](mailto:rehan515ahmad@gmail.com)
- **GitHub**: [@reyhanamd](https://github.com/reyhanamd)
