import { jsPDF } from 'jspdf';
import {
  AssignmentSettings,
  HandwritingTemplate,
  PaperTemplate,
  QuestionItem,
  AnswerItem,
} from './types';
import { PageGeometry, PagePlan } from './page-fitting';
import { renderPageToCanvas } from './handwriting-renderer';
import { getPdfExportProfile } from './handwriting-realism';

export async function exportAssignmentToPdf(
  title: string,
  pages: PagePlan[],
  geometry: PageGeometry,
  template: HandwritingTemplate,
  paper: PaperTemplate,
  settings: AssignmentSettings,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  const orientation =
    geometry.widthMm > geometry.heightMm ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [geometry.widthMm, geometry.heightMm],
    compress: true,
  });

  const pdfProfile = getPdfExportProfile(settings);
  const offscreen = document.createElement('canvas');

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

    const imgData = offscreen.toDataURL('image/jpeg', pdfProfile.jpegQuality);
    if (i > 0) {
      doc.addPage([geometry.widthMm, geometry.heightMm], orientation);
    }
    doc.addImage(imgData, 'JPEG', 0, 0, geometry.widthMm, geometry.heightMm);
  }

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
    2.4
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
      2.2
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
