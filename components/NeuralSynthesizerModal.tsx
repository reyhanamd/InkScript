'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eraser,
  Loader2,
  PenTool,
  Play,
  Square,
  X,
  Check,
} from 'lucide-react';

interface SynthesizedPoint {
  x: number;
  y: number;
  eos: number;
}

interface NeuralSynthesizerModalProps {
  open: boolean;
  onClose: () => void;
  initialBias?: number;
  initialInkColor?: string;
  onApplyToAssignment?: (bias: number) => void;
}

const DEFAULT_PROMPT = 'Clean handwritten notes.';

function detrendBaseline(points: SynthesizedPoint[]): SynthesizedPoint[] {
  if (points.length < 24) return points;
  let sumX = 0;
  let sumY = 0;
  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
  }
  const meanX = sumX / points.length;
  const meanY = sumY / points.length;
  let varX = 0;
  let covXY = 0;
  for (const p of points) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    varX += dx * dx;
    covXY += dx * dy;
  }
  if (varX < 2500) return points;
  const slope = Math.max(-0.55, Math.min(0.55, covXY / varX));
  return points.map((p) => ({
    x: p.x,
    y: p.y - slope * (p.x - meanX),
    eos: p.eos,
  }));
}

export default function NeuralSynthesizerModal({
  open,
  onClose,
  initialBias = 1.45,
  initialInkColor = '#1E3A8A',
  onApplyToAssignment,
}: NeuralSynthesizerModalProps) {
  const [lineText, setLineText] = useState(DEFAULT_PROMPT);
  const [customBias, setCustomBias] = useState<number | null>(null);
  const bias = customBias ?? initialBias;
  const [usePriming, setUsePriming] = useState(false);
  const [primingText, setPrimingText] = useState('hello');
  const [primingPoints, setPrimingPoints] = useState<SynthesizedPoint[]>([]);
  const [synthesizedPoints, setSynthesizedPoints] = useState<SynthesizedPoint[]>(
    []
  );
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string>(
    'Ready to run IAM-OnDB PeepholeLSTM in browser WebAssembly.'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const outputCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const primingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingPrimeRef = useRef(false);
  const pointsAccumRef = useRef<SynthesizedPoint[]>([]);

  // Terminate worker on unmount
  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  // Render synthesized stroke sequence onto ruled output canvas
  const drawSynthesizedPreview = useCallback(
    (rawPoints: SynthesizedPoint[]) => {
      const canvas = outputCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Clean warm cream paper + ruled line
      ctx.fillStyle = '#FDFBF7';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      for (let ry = 42; ry < h - 14; ry += 42) {
        ctx.beginPath();
        ctx.moveTo(0, ry);
        ctx.lineTo(w, ry);
        ctx.stroke();
      }

      if (rawPoints.length < 2) {
        ctx.fillStyle = '#64748B';
        ctx.font = '13px sans-serif';
        ctx.fillText(
          'Tap "Synthesize Strokes" to generate live handwriting trajectory...',
          20,
          76
        );
        return;
      }

      const points = detrendBaseline(rawPoints);
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of points) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const spanX = Math.max(40, maxX - minX);
      const spanY = Math.max(24, maxY - minY);
      const padX = 24;
      const padY = 20;
      const scale = Math.min(
        (w - padX * 2) / spanX,
        (h - padY * 2) / spanY,
        0.5
      );
      const offsetX = padX - minX * scale;
      const offsetY = (h - spanY * scale) * 0.52 - minY * scale;

      ctx.save();
      ctx.strokeStyle = initialInkColor;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1.9;

      ctx.beginPath();
      let penDown = true;
      for (let i = 0; i < points.length; i++) {
        const px = offsetX + points[i].x * scale;
        const py = offsetY + points[i].y * scale;
        if (i === 0 || !penDown) {
          ctx.moveTo(px, py);
          penDown = true;
        } else {
          const prevX = offsetX + points[i - 1].x * scale;
          const prevY = offsetY + points[i - 1].y * scale;
          ctx.quadraticCurveTo(
            prevX,
            prevY,
            (prevX + px) * 0.5,
            (prevY + py) * 0.5
          );
        }
        if (points[i].eos > 0.5) {
          ctx.stroke();
          ctx.beginPath();
          penDown = false;
        }
      }
      ctx.stroke();
      ctx.restore();
    },
    [initialInkColor]
  );

  useEffect(() => {
    if (open) {
      drawSynthesizedPreview(synthesizedPoints);
    }
  }, [open, synthesizedPoints, drawSynthesizedPreview]);

  // Redraw priming canvas
  const redrawPrimingCanvas = useCallback(
    (pts: SynthesizedPoint[]) => {
      const canvas = primingCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, canvas.height * 0.68);
      ctx.lineTo(canvas.width, canvas.height * 0.68);
      ctx.stroke();

      if (pts.length < 2) return;
      ctx.strokeStyle = initialInkColor;
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        if (i === 0 || pts[i - 1].eos > 0.5) {
          ctx.moveTo(pts[i].x, pts[i].y);
        } else {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
      }
      ctx.stroke();
    },
    [initialInkColor]
  );

  useEffect(() => {
    if (open && usePriming) {
      redrawPrimingCanvas(primingPoints);
    }
  }, [open, usePriming, primingPoints, redrawPrimingCanvas]);

  const handlePrimePointerDown = (
    e: React.PointerEvent<HTMLCanvasElement>
  ) => {
    const canvas = primingCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    isDrawingPrimeRef.current = true;
    setPrimingPoints((prev) => [...prev, { x, y, eos: 0 }]);
  };

  const handlePrimePointerMove = (
    e: React.PointerEvent<HTMLCanvasElement>
  ) => {
    if (!isDrawingPrimeRef.current) return;
    const canvas = primingCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    setPrimingPoints((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(x - last.x, y - last.y) < 3) return prev;
      return [...prev, { x, y, eos: 0 }];
    });
  };

  const handlePrimePointerUp = () => {
    if (!isDrawingPrimeRef.current) return;
    isDrawingPrimeRef.current = false;
    setPrimingPoints((prev) => {
      if (prev.length === 0) return prev;
      const copy = [...prev];
      copy[copy.length - 1] = { ...copy[copy.length - 1], eos: 1 };
      return copy;
    });
  };

  const startSynthesis = () => {
    const cleanText = lineText.trim();
    if (!cleanText) {
      setErrorMsg('Please enter a short sentence to synthesize.');
      return;
    }

    setErrorMsg(null);
    setProgress(5);
    setIsRunning(true);
    pointsAccumRef.current = [];
    setSynthesizedPoints([]);
    setStatusMsg('Initializing ONNX WebAssembly neural session...');

    if (!workerRef.current) {
      workerRef.current = new Worker('/workers/neural-hw-worker.js');
    }
    const worker = workerRef.current;

    worker.onmessage = (ev: MessageEvent) => {
      const msg = ev.data || {};
      if (msg.event === 'status') {
        setStatusMsg(msg.message || 'Running neural LSTM...');
      } else if (msg.event === 'progressChanged') {
        if (Array.isArray(msg.results)) {
          pointsAccumRef.current = [
            ...pointsAccumRef.current,
            ...msg.results,
          ];
          setSynthesizedPoints([...pointsAccumRef.current]);
        }
        if (typeof msg.value === 'number') {
          setProgress(msg.value);
        }
      } else if (msg.event === 'resultsReady') {
        const finalPts: SynthesizedPoint[] = Array.isArray(msg.results)
          ? msg.results
          : pointsAccumRef.current;
        setSynthesizedPoints(finalPts);
        setProgress(100);
        setIsRunning(false);
        setStatusMsg(
          `Synthesized ${finalPts.length} neural pen coordinates cleanly.`
        );
      } else if (msg.event === 'aborted') {
        setIsRunning(false);
        setStatusMsg('Synthesis stopped.');
      } else if (msg.event === 'error') {
        setIsRunning(false);
        setErrorMsg(msg.message || 'Neural synthesis error.');
      }
    };

    worker.onerror = (err) => {
      setIsRunning(false);
      setErrorMsg(err.message || 'Failed to load neural synthesis worker.');
    };

    worker.postMessage({
      type: 'generate',
      text: cleanText,
      bias,
      primingSequence: usePriming ? primingPoints : undefined,
      primingText: usePriming ? primingText : undefined,
    });
  };

  const stopSynthesis = () => {
    workerRef.current?.postMessage({ type: 'abort' });
    setIsRunning(false);
  };

  const handleCloseModal = () => {
    stopSynthesis();
    setCustomBias(null);
    onClose();
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="neural-synth-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="w-full max-w-2xl rounded-xl border border-[#E2E8F0] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <PenTool className="h-4 w-4 text-[#4F46E5]" aria-hidden="true" />
            <h2
              id="neural-synth-title"
              className="text-sm font-semibold text-[#172033]"
            >
              Live Neural LSTM Stroke Synthesizer &amp; Style Priming
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close neural synthesizer"
            onClick={handleCloseModal}
            className="rounded-md p-1 text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <p className="text-xs text-[#64748B]">
            Test the local IAM-OnDB PeepholeLSTM ONNX model directly in your
            browser, tune your neatness bias, or draw a short stroke sample to
            prime the handwriting kinematics before applying to your assignment.
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-8">
              <label
                htmlFor="neural-sample-line"
                className="block text-xs font-medium text-[#64748B]"
              >
                Sample sentence to synthesize
              </label>
              <input
                id="neural-sample-line"
                type="text"
                maxLength={85}
                value={lineText}
                onChange={(e) => setLineText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#172033] focus:border-[#4F46E5] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="neural-modal-bias"
                className="block text-xs font-medium text-[#64748B] tabular-nums"
              >
                Stroke neatness / bias ({bias.toFixed(2)})
              </label>
              <input
                id="neural-modal-bias"
                type="range"
                min={0.4}
                max={2.0}
                step={0.05}
                value={bias}
                onChange={(e) => setCustomBias(Number(e.target.value))}
                className="mt-2.5 w-full accent-[#4F46E5]"
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#172033]">
              <input
                type="checkbox"
                checked={usePriming}
                onChange={(e) => setUsePriming(e.target.checked)}
                className="rounded border-[#CBD5E1] text-[#4F46E5]"
              />
              <span>
                Prime LSTM hidden state with a short handwritten stroke sample
              </span>
            </label>

            {usePriming && (
              <div className="space-y-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="neural-prime-text"
                      className="text-[11px] font-medium text-[#64748B]"
                    >
                      Word you write below:
                    </label>
                    <input
                      id="neural-prime-text"
                      type="text"
                      maxLength={24}
                      value={primingText}
                      onChange={(e) => setPrimingText(e.target.value)}
                      className="w-32 rounded border border-[#E2E8F0] bg-white px-2 py-1 text-xs text-[#172033]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPrimingPoints([])}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#64748B] hover:bg-white hover:text-[#172033]"
                  >
                    <Eraser className="h-3 w-3" />
                    <span>Clear stroke</span>
                  </button>
                </div>

                <canvas
                  ref={primingCanvasRef}
                  width={560}
                  height={96}
                  onPointerDown={handlePrimePointerDown}
                  onPointerMove={handlePrimePointerMove}
                  onPointerUp={handlePrimePointerUp}
                  onPointerCancel={handlePrimePointerUp}
                  className="w-full cursor-crosshair touch-none rounded border border-[#CBD5E1] bg-white"
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[#64748B]">
              <span>{statusMsg}</span>
              {isRunning && (
                <span className="font-semibold text-[#4F46E5] tabular-nums">
                  {progress}%
                </span>
              )}
            </div>
            <canvas
              ref={outputCanvasRef}
              width={620}
              height={132}
              className="w-full rounded-lg border border-[#E2E8F0]"
            />
          </div>

          {errorMsg && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-[#DC2626]">
              {errorMsg}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] px-5 py-3.5">
          <div className="flex items-center gap-2">
            {isRunning ? (
              <button
                type="button"
                onClick={stopSynthesis}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#DC2626] hover:bg-red-50"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startSynthesis}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#4338CA]"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Synthesize Strokes</span>
              </button>
            )}
            {isRunning && (
              <Loader2 className="h-4 w-4 animate-spin text-[#4F46E5]" />
            )}
          </div>

          <div className="flex items-center gap-2">
            {onApplyToAssignment && (
              <button
                type="button"
                onClick={() => {
                  onApplyToAssignment(bias);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#4F46E5] bg-indigo-50 px-3.5 py-2 text-xs font-medium text-[#4F46E5] hover:bg-indigo-100"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Use Neural Strokes &amp; Bias ({bias.toFixed(2)})</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCloseModal}
              className="rounded-lg px-3 py-2 text-xs font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172033]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
