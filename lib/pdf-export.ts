import { jsPDF } from 'jspdf';
import {
  AssignmentSettings,
  HandwritingTemplate,
  PaperTemplate,
  QuestionItem,
  AnswerItem,
} from './types';
import { PX_PER_MM_96DPI, PageGeometry, PagePlan } from './page-fitting';
import { getLineBaselineY, renderPageToCanvas } from './handwriting-renderer';
import { getPdfExportProfile } from './handwriting-realism';
import { getDisplayPageNumberInfo } from './page-numbering';

export interface PdfTextOverlayItem {
  text: string;
  xMm: number;
  yMm: number;
  fontSizePt: number;
}

const PDF_UNICODE_FALLBACK: Record<string, string> = {
  '•': '*',
  '→': '->',
  '←': '<-',
  '⇒': '=>',
  '↔': '<->',
  '—': '-',
  '–': '-',
  '√': 'sqrt',
  '≤': '<=',
  '≥': '>=',
  '≠': '!=',
  '≈': '~=',
  '≡': '===',
  '∞': 'infinity',
  '∑': 'sum',
  '∏': 'prod',
  '∫': 'integral',
  '∂': 'd',
  '∇': 'nabla',
  '∀': 'forall',
  '∃': 'exists',
  '∈': 'in',
  '∉': 'notin',
  '⊂': 'subset',
  '⊆': 'subseteq',
  '∪': 'U',
  '∩': 'intersect',
  'α': 'alpha',
  'β': 'beta',
  'γ': 'gamma',
  'δ': 'delta',
  'Δ': 'Delta',
  'θ': 'theta',
  'λ': 'lambda',
  'μ': 'mu',
  'π': 'pi',
  'σ': 'sigma',
  'Σ': 'Sigma',
  'ω': 'omega',
  'Ω': 'Omega',
  'φ': 'phi',
  '⁰': '^0',
  '¹': '^1',
  '²': '^2',
  '³': '^3',
  '⁴': '^4',
  '⁵': '^5',
  '⁶': '^6',
  '⁷': '^7',
  '⁸': '^8',
  '⁹': '^9',
  '⁺': '^+',
  '⁻': '^-',
  'ⁿ': '^n',
  'ⁱ': '^i',
  '₀': '_0',
  '₁': '_1',
  '₂': '_2',
  '₃': '_3',
  '₄': '_4',
  '₅': '_5',
  '₆': '_6',
  '₇': '_7',
  '₈': '_8',
  '₉': '_9',
};

/**
 * Converts text to clean PDF WinAnsi-safe searchable strings without losing symbols
 * or distorting ASCII characters.
 */
export function toPdfSearchableText(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const mapped = PDF_UNICODE_FALLBACK[ch];
    if (mapped) {
      out += mapped;
      continue;
    }
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code <= 0xff) {
      out += ch;
    } else {
      out += ' ';
    }
  }
  return out;
}

/**
 * Computes mm coordinates matching rendered handwritten baselines so PDF viewers support
 * accurate invisible text selection, search, and accessibility alongside raster ink strokes.
 */
export function computePdfTextOverlayItems(
  page: PagePlan,
  totalPages: number,
  geometry: PageGeometry,
  template: HandwritingTemplate,
  paper: PaperTemplate,
  settings: AssignmentSettings
): PdfTextOverlayItem[] {
  const items: PdfTextOverlayItem[] = [];
  const isExactClonedPage = Boolean(
    settings.clonedHandwriting?.enabled &&
      settings.clonedHandwriting.renderMode === 'exact-page' &&
      settings.clonedHandwriting.cleanedPageDataUrl
  );

  const clampX = (px: number) =>
    Math.max(4, Math.min(geometry.widthMm - 10, px / PX_PER_MM_96DPI));
  const clampY = (px: number) =>
    Math.max(5, Math.min(geometry.heightMm - 4, px / PX_PER_MM_96DPI));

  const basePt = Math.max(7.5, Math.min(18, template.fontSize * 0.72));

  if (settings.showHeader) {
    const firstRuleY = geometry.marginTopPx + geometry.headerPx;
    const headerY = Math.max(20, firstRuleY - 12);
    const titleStr = settings.headerTitle.trim();
    if (titleStr) {
      items.push({
        text: toPdfSearchableText(titleStr),
        xMm: clampX(geometry.marginLeftPx),
        yMm: clampY(headerY),
        fontSizePt: Math.max(7.5, basePt * 0.9),
      });
    }
  }

  for (let idx = 0; idx < page.lines.length; idx++) {
    const line = page.lines[idx];
    if (!line.text && !line.tableRow) continue;

    const baselineY = getLineBaselineY(geometry, idx, isExactClonedPage);
    const yMm = clampY(baselineY);

    if (line.marginMarker) {
      items.push({
        text: toPdfSearchableText(line.marginMarker),
        xMm: clampX(Math.max(14, geometry.marginLeftPx - 36)),
        yMm,
        fontSizePt: Math.max(7, basePt * 0.92),
      });
    }

    const rowText = line.tableRow
      ? line.tableRow.join('   ')
      : line.marker
      ? `${line.marker} ${line.text}`
      : line.text;

    const clean = toPdfSearchableText(rowText);
    if (!clean.trim()) continue;

    const lineX = line.marker
      ? geometry.marginLeftPx + 4
      : geometry.marginLeftPx + line.indentPx;
    const linePt = line.isCode
      ? Math.max(7, basePt * 0.85)
      : line.blockType === 'heading'
      ? Math.min(18, basePt * 1.03)
      : basePt;

    items.push({
      text: clean,
      xMm: clampX(lineX),
      yMm,
      fontSizePt: linePt,
    });
  }

  const pageInfo = getDisplayPageNumberInfo(
    page.pageNumber,
    totalPages,
    settings
  );
  if (pageInfo.visible) {
    const label = toPdfSearchableText(pageInfo.footerLabel);
    const yPx =
      settings.pageNumberPosition === 'top-right' || paper.hasTopRightPageBox
        ? Math.max(18, geometry.marginTopPx + geometry.headerPx - 12)
        : geometry.heightPx -
          Math.max(14, Math.min(26, geometry.marginBottomPx * 0.68));
    const xPx =
      settings.pageNumberPosition === 'bottom-center'
        ? geometry.widthPx / 2 - 20
        : geometry.widthPx - geometry.marginRightPx - 90;
    items.push({
      text: label,
      xMm: clampX(xPx),
      yMm: clampY(yPx),
      fontSizePt: Math.max(7, basePt * 0.78),
    });
  }

  return items;
}

/**
 * Builds a print-ready jsPDF document containing high-resolution rendered page images
 * paired with an invisible selectable/searchable text layer (`3 Tr`).
 */
export function buildAssignmentPdfDocument(
  title: string,
  pageImageDataUrls: Array<string | null>,
  pages: PagePlan[],
  geometry: PageGeometry,
  template: HandwritingTemplate,
  paper: PaperTemplate,
  settings: AssignmentSettings,
  options?: { compress?: boolean }
): jsPDF {
  const orientation =
    geometry.widthMm > geometry.heightMm ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [geometry.widthMm, geometry.heightMm],
    compress: options?.compress ?? true,
  });

  if (title.trim()) {
    doc.setProperties({ title: title.trim() });
  }
  doc.setFont('helvetica', 'normal');

  for (let i = 0; i < pages.length; i++) {
    if (i > 0) {
      doc.addPage([geometry.widthMm, geometry.heightMm], orientation);
    }

    const overlayItems = computePdfTextOverlayItems(
      pages[i],
      pages.length,
      geometry,
      template,
      paper,
      settings
    );
    for (const item of overlayItems) {
      doc.setFontSize(item.fontSizePt);
      doc.text(item.text, item.xMm, item.yMm, {
        renderingMode: 'invisible',
      });
    }

    const imgData = pageImageDataUrls[i];
    if (imgData) {
      doc.addImage(imgData, 'JPEG', 0, 0, geometry.widthMm, geometry.heightMm);
    }
  }

  return doc;
}

export async function exportAssignmentToPdf(
  title: string,
  pages: PagePlan[],
  geometry: PageGeometry,
  template: HandwritingTemplate,
  paper: PaperTemplate,
  settings: AssignmentSettings,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  const pdfProfile = getPdfExportProfile(settings);
  const offscreen = document.createElement('canvas');
  const pageImages: string[] = [];

  for (let i = 0; i < pages.length; i++) {
    onProgress?.(i + 1, pages.length);
    await renderPageToCanvas(
      offscreen,
      pages[i],
      pages.length,
      geometry,
      template,
      paper,
      settings,
      pdfProfile.scale
    );
    pageImages.push(offscreen.toDataURL('image/jpeg', pdfProfile.jpegQuality));
  }

  const doc = buildAssignmentPdfDocument(
    title,
    pageImages,
    pages,
    geometry,
    template,
    paper,
    settings
  );

  const safeName =
    title
      .trim()
      .replace(/[^a-zA-Z0-9\-_ ]+/g, '')
      .replace(/\s+/g, '_') || 'Handwritten_Assignment';

  doc.save(`${safeName}.pdf`);
}

export async function downloadSinglePagePng(
  title: string,
  page: PagePlan,
  totalPages: number,
  geometry: PageGeometry,
  template: HandwritingTemplate,
  paper: PaperTemplate,
  settings: AssignmentSettings
): Promise<void> {
  const offscreen = document.createElement('canvas');
  await renderPageToCanvas(
    offscreen,
    page,
    totalPages,
    geometry,
    template,
    paper,
    settings,
    2.5
  );

  const url = offscreen.toDataURL('image/png');
  const a = document.createElement('a');
  const safeName =
    title
      .trim()
      .replace(/[^a-zA-Z0-9\-_ ]+/g, '')
      .replace(/\s+/g, '_') || 'Assignment';
  const startNum =
    typeof settings.startPageNumber === 'number' && settings.startPageNumber > 0
      ? Math.floor(settings.startPageNumber)
      : 1;
  const displayNum = startNum + (page.pageNumber - 1);
  a.href = url;
  a.download = `${safeName}_Page_${displayNum}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function downloadAnswerText(
  title: string,
  questions: QuestionItem[],
  answers: Record<string, AnswerItem>
): void {
  const lines: string[] = [title, '='.repeat(Math.min(60, title.length)), ''];

  for (const q of questions.filter((item) => item.selected)) {
    lines.push(`Question ${q.number}: ${q.text}`);
    lines.push('');
    const ans = answers[q.id]?.content?.trim() || '[No answer generated]';
    lines.push(ans);
    lines.push('');
    lines.push('-'.repeat(40));
    lines.push('');
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName =
    title
      .trim()
      .replace(/[^a-zA-Z0-9\-_ ]+/g, '')
      .replace(/\s+/g, '_') || 'Assignment_Answers';
  a.href = url;
  a.download = `${safeName}_Answers.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function printAssignmentPages(
  pages: PagePlan[],
  geometry: PageGeometry,
  template: HandwritingTemplate,
  paper: PaperTemplate,
  settings: AssignmentSettings
): Promise<void> {
  const dataUrls: string[] = [];
  const offscreen = document.createElement('canvas');

  for (let i = 0; i < pages.length; i++) {
    await renderPageToCanvas(
      offscreen,
      pages[i],
      pages.length,
      geometry,
      template,
      paper,
      settings,
      2.5
    );
    dataUrls.push(offscreen.toDataURL('image/png'));
  }

  // Render into a temporary hidden print iframe inside the same origin so we avoid window.open popups
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    window.print();
    return;
  }

  doc.open();
  doc.write(`<!DOCTYPE html>
<html>
<head>
<style>
  @page { size: ${geometry.widthMm}mm ${geometry.heightMm}mm; margin: 0; }
  body { margin: 0; padding: 0; background: #fff; }
  img { width: 100%; height: auto; display: block; page-break-after: always; }
  img:last-child { page-break-after: auto; }
</style>
</head>
<body></body>
</html>`);
  doc.close();

  for (const src of dataUrls) {
    const img = doc.createElement('img');
    img.src = src;
    doc.body.appendChild(img);
  }

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (iframe.parentNode) document.body.removeChild(iframe);
    }, 1500);
  }, 250);
}
