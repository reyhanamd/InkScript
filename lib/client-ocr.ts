export interface OcrProgressUpdate {
  currentPage: number;
  totalPages: number;
  pageProgress: number; // 0..100
  statusText: string;
}

/**
 * Loads an image File cleanly into an HTMLImageElement.
 */
async function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode uploaded image'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Encodes an image file as a crisp scaled JPEG data URL (max 1500px) suitable
 * for fast multimodal Vision AI transcription of PNGs and handwritten photos.
 */
export async function prepareImageForVisionApi(
  file: File,
  maxDimension = 1500
): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  try {
    const img = await loadImageFromFile(file);
    const scale = Math.min(
      1,
      maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
    );
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.88);
  } catch {
    return null;
  }
}

/**
 * Enhances contrast & upscales low-resolution screenshots/PNGs so browser
 * Tesseract OCR reads faint ink, ruled backgrounds, and small text far more reliably.
 */
export async function preprocessImageForOcr(
  file: File
): Promise<HTMLCanvasElement | null> {
  if (typeof document === 'undefined') return null;
  try {
    const img = await loadImageFromFile(file);
    const maxDim = Math.max(img.naturalWidth || 1, img.naturalHeight || 1);
    const targetScale = maxDim < 1100 ? Math.min(2.2, 1400 / maxDim) : Math.min(1, 2200 / maxDim);
    const w = Math.max(1, Math.round(img.naturalWidth * targetScale));
    const h = Math.max(1, Math.round(img.naturalHeight * targetScale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;

    // Adaptive percentile grayscale contrast stretch to lift dark ink cleanly off ruled paper
    let minLum = 255;
    let maxLum = 0;
    for (let i = 0; i < data.length; i += 16) {
      const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (l < minLum) minLum = l;
      if (l > maxLum) maxLum = l;
    }
    const span = Math.max(36, maxLum - minLum);

    for (let i = 0; i < data.length; i += 4) {
      const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      let norm = ((l - minLum) / span) * 255;
      // Mild S-curve contrast boost to suppress faint notebook lines & clarify ink
      if (norm > 188) norm = Math.min(255, norm + (norm - 188) * 0.45);
      else if (norm < 135) norm = Math.max(0, norm * 0.85);
      const val = Math.max(0, Math.min(255, Math.round(norm)));
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
    }
    ctx.putImageData(imageData, 0, 0);
    return canvas;
  } catch {
    return null;
  }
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
 * Smart PNG/Image reader:
 * 1) Tries Vision AI first so handwritten notes, skewed photos, equations, and question PNGs read cleanly.
 * 2) Falls back seamlessly to contrast-preprocessed Tesseract OCR when Vision AI is unavailable or returns sparse text.
 */
export async function runOcrOnImageFile(
  file: File,
  onProgress?: (update: OcrProgressUpdate) => void,
  purpose: 'questions' | 'handwritten-notes' = 'questions'
): Promise<string> {
  onProgress?.({
    currentPage: 1,
    totalPages: 1,
    pageProgress: 12,
    statusText: 'Reading image with Vision AI...',
  });

  try {
    const visionDataUrl = await prepareImageForVisionApi(file, 1500);
    if (visionDataUrl) {
      const res = await fetch('/api/nvidia/read-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: visionDataUrl,
          purpose,
          fileName: file.name,
        }),
      });
      if (res.ok) {
        const payload = await res.json();
        if (
          payload?.aiEnhanced &&
          typeof payload?.text === 'string' &&
          payload.text.trim().length >= 12
        ) {
          onProgress?.({
            currentPage: 1,
            totalPages: 1,
            pageProgress: 100,
            statusText: 'Vision AI read image cleanly.',
          });
          return payload.text.trim();
        }
      }
    }
  } catch {
    // Fall through cleanly to preprocessed browser OCR
  }

  onProgress?.({
    currentPage: 1,
    totalPages: 1,
    pageProgress: 20,
    statusText: 'Enhancing image contrast for OCR...',
  });

  const preprocessedCanvas = await preprocessImageForOcr(file);
  const { createWorker } = await import('tesseract.js');

  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.({
          currentPage: 1,
          totalPages: 1,
          pageProgress: Math.max(25, Math.round(m.progress * 100)),
          statusText: `Reading uploaded image (${Math.round(
            m.progress * 100
          )}%)...`,
        });
      }
    },
  });

  const objectUrl = preprocessedCanvas ? null : URL.createObjectURL(file);
  try {
    const source = preprocessedCanvas || objectUrl!;
    const { data } = await worker.recognize(source);
    return (data?.text || '').trim();
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    await worker.terminate();
  }
}
