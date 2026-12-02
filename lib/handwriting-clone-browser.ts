import { ClonedHandwritingConfig, ClonedPageRenderMode } from './types';
import {
  VisionCloneStyleHints,
  analyzeSamplePixels,
  buildClonedHandwritingConfig,
  inpaintInkFromPagePixels,
} from './handwriting-clone';

async function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode sample page image.'));
    img.src = src;
  });
}

/**
 * Browser-side Handwriting & Page Clone builder:
 * 1) Decodes an uploaded PNG/JPG (or built-in sample URL) onto a clean A4-proportioned offscreen canvas.
 * 2) Analyzes pen ink color, paper tone, horizontal ruling spacing, and vertical margin rule in ~200ms.
 * 3) Cleanly inpaints old handwriting strokes & highlighter streaks off the page so the exact sheet becomes reusable immediately.
 * 4) Optionally runs Vision AI in the background via `onVisionRefined` so the UI responds in real time without blocking.
 */
export async function processHandwritingCloneSource(params: {
  source: File | string;
  fileName?: string;
  renderMode?: ClonedPageRenderMode;
  onVisionRefined?: (refined: ClonedHandwritingConfig) => void;
}): Promise<ClonedHandwritingConfig> {
  if (typeof document === 'undefined') {
    throw new Error('Cloning requires browser canvas context.');
  }

  let objectUrl: string | null = null;
  let imgSrc: string;
  let fileName: string;

  if (typeof params.source === 'string') {
    imgSrc = params.source;
    fileName = params.fileName || 'Sample_Handwritten_Page.png';
  } else {
    objectUrl = URL.createObjectURL(params.source);
    imgSrc = objectUrl;
    fileName = params.fileName || params.source.name;
  }

  try {
    const img = await loadImageElement(imgSrc);
    const naturalW = Math.max(1, img.naturalWidth);
    const naturalH = Math.max(1, img.naturalHeight);

    // Normalize to crisp lightweight JPEG (~900px wide) so localStorage & canvas cache stay fast
    const targetW = Math.min(960, Math.max(680, naturalW));
    const targetH = Math.round((naturalH / naturalW) * targetW);

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize canvas for page cloning.');
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const sourcePreviewDataUrl = canvas.toDataURL('image/jpeg', 0.72);

    const imgData = ctx.getImageData(0, 0, targetW, targetH);
    const metrics = analyzeSamplePixels(imgData.data, targetW, targetH);
    const cleanedPixels = inpaintInkFromPagePixels(
      imgData.data,
      targetW,
      targetH,
      metrics.inkHex
    );

    const cleanedImgData = new ImageData(
      new Uint8ClampedArray(cleanedPixels),
      targetW,
      targetH
    );
    ctx.putImageData(cleanedImgData, 0, 0);
    const cleanedPageDataUrl = canvas.toDataURL('image/jpeg', 0.84);

    const initialConfig = buildClonedHandwritingConfig({
      fileName,
      cleanedPageDataUrl,
      sourcePreviewDataUrl,
      metrics,
      visionHints: null,
      renderMode: params.renderMode ?? 'exact-page',
    });

    // Non-blocking background Vision AI style refinement so clone activates in real time (~200ms)
    if (params.onVisionRefined) {
      const onRefined = params.onVisionRefined;
      const visionController = new AbortController();
      const visionTimer = setTimeout(() => visionController.abort(), 11000);
      void fetch('/api/nvidia/analyze-handwriting-clone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: sourcePreviewDataUrl }),
        signal: visionController.signal,
      })
        .then(async (res) => {
          if (!res.ok) return;
          const payload = await res.json();
          if (payload?.aiEnhanced && payload?.hints) {
            const refined = buildClonedHandwritingConfig({
              fileName,
              cleanedPageDataUrl,
              sourcePreviewDataUrl,
              metrics,
              visionHints: payload.hints as VisionCloneStyleHints,
              renderMode: params.renderMode ?? 'exact-page',
            });
            onRefined(refined);
          }
        })
        .catch(() => {
          // Deterministic canvas analysis already handles full cloning reliably
        })
        .finally(() => {
          clearTimeout(visionTimer);
        });
    }

    return initialConfig;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
