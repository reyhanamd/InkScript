export interface OcrProgressUpdate {
  currentPage: number;
  totalPages: number;
  pageProgress: number; // 0..100
  statusText: string;
}

/**
 * Runs genuine OCR in the browser on scanned PDF pages using pdfjs-dist + tesseract.js.
 * Only processes pages flagged as `needsOcr` so text-based pages stay instant.
 */
export async function runOcrOnPdfPages(
  file: File,
  pageNumbers: number[],
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<Record<number, string>> {
  const results: Record<number, string> = {};
  if (pageNumbers.length === 0) return results;

  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const { createWorker } = await import('tesseract.js');
  const buffer = await file.arrayBuffer();
  const pdfDoc = await pdfjs.getDocument({ data: buffer }).promise;

  let currentIdx = 0;

  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.({
          currentPage: currentIdx + 1,
          totalPages: pageNumbers.length,
          pageProgress: Math.round(m.progress * 100),
          statusText: `Reading scanned page ${pageNumbers[currentIdx]} (${Math.round(
            m.progress * 100
          )}%)...`,
        });
      }
    },
  });

  try {
    for (let i = 0; i < pageNumbers.length; i++) {
      currentIdx = i;
      const pageNum = pageNumbers[i];
      onProgress?.({
        currentPage: i + 1,
        totalPages: pageNumbers.length,
        pageProgress: 5,
        statusText: `Preparing scanned page ${pageNum} of ${pageNumbers.length}...`,
      });

      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      const { data } = await worker.recognize(canvas);
      results[pageNum] = (data?.text || '').trim();
    }
  } finally {
    await worker.terminate();
  }

  return results;
}

/**
 * Runs genuine OCR in the browser on an uploaded image file (PNG, JPG, WEBP, BMP, etc.).
 */
export async function runOcrOnImageFile(
  file: File,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<string> {
  const { createWorker } = await import('tesseract.js');

  onProgress?.({
    currentPage: 1,
    totalPages: 1,
    pageProgress: 5,
    statusText: 'Preparing image for text recognition...',
  });

  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.({
          currentPage: 1,
          totalPages: 1,
          pageProgress: Math.round(m.progress * 100),
          statusText: `Reading uploaded image (${Math.round(
            m.progress * 100
          )}%)...`,
        });
      }
    },
  });

  const objectUrl = URL.createObjectURL(file);
  try {
    const { data } = await worker.recognize(objectUrl);
    return (data?.text || '').trim();
  } finally {
    URL.revokeObjectURL(objectUrl);
    await worker.terminate();
  }
}
