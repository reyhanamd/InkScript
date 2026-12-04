/**
 * Browser Web Worker for live on-demand neural handwriting synthesis
 * backed by Alex Graves's PeepholeLSTM + SoftWindow MDN (synthesis_network_52.onnx)
 * from pytorch-handwriting-synthesis-toolkit (MIT).
 */

importScripts('/ort/ort.wasm.min.js');

if (typeof ort !== 'undefined' && ort.env && ort.env.wasm) {
  ort.env.wasm.wasmPaths = '/ort/';
  ort.env.wasm.numThreads = 1;
}

const CHARSET =
  ' !"#%\'()+,-./0123456789:;?ABCDEFGHIJKLMNOPQRSTUVWXYZ[abcdefghijklmnopqrstuvwxyz';
const CHAR_TO_CODE = new Map();
for (let i = 0; i < CHARSET.length; i++) {
  CHAR_TO_CODE.set(CHARSET[i], i + 1);
}

const NORM_MU = [8.217162132263184, 0.1212363988161087, 0.0];
const NORM_SD = [42.34926223754883, 37.07347869873047, 1.0];

let cachedSession = null;
let abortFlag = false;

async function getSession() {
  if (cachedSession) return cachedSession;
  cachedSession = await ort.InferenceSession.create(
    '/models/synthesis_network_52.onnx',
    { executionProviders: ['wasm'] }
  );
  return cachedSession;
}

function prepareStringTensor(text) {
  const charsetSize = CHARSET.length + 1;
  const arr = new Float32Array(text.length * charsetSize);
  for (let i = 0; i < text.length; i++) {
    const code = CHAR_TO_CODE.get(text[i]) || 0;
    arr[i * charsetSize + code] = 1;
  }
  return new ort.Tensor('float32', arr, [1, text.length, charsetSize]);
}

function getInitialInputs(cTensor, biasTensor) {
  return {
    x: new ort.Tensor('float32', new Float32Array(3), [1, 1, 3]),
    c: cTensor,
    'w.1': new ort.Tensor('float32', new Float32Array(80), [1, 1, 80]),
    'k.1': new ort.Tensor('float32', new Float32Array(10), [1, 10]),
    'h1.1': new ort.Tensor('float32', new Float32Array(400), [1, 400]),
    'c1.1': new ort.Tensor('float32', new Float32Array(400), [1, 400]),
    'h2.1': new ort.Tensor('float32', new Float32Array(400), [1, 400]),
    'c2.1': new ort.Tensor('float32', new Float32Array(400), [1, 400]),
    'h3.1': new ort.Tensor('float32', new Float32Array(400), [1, 400]),
    'c3.1': new ort.Tensor('float32', new Float32Array(400), [1, 400]),
    bias: biasTensor,
  };
}

function sampleComponent(piData) {
  const r = Math.random();
  let sum = 0;
  for (let i = 0; i < piData.length; i++) {
    sum += piData[i];
    if (r <= sum) return i;
  }
  return piData.length - 1;
}

function sampleBivariateNormal(mu1, mu2, sd1, sd2, ro) {
  const u1 = Math.max(1e-7, Math.random());
  const u2 = Math.random();
  const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const z1 = Math.sqrt(-2 * Math.log(u1)) * Math.sin(2 * Math.PI * u2);
  const clampedRo = Math.max(-0.995, Math.min(0.995, ro));
  const x = mu1 + sd1 * z0;
  const y =
    mu2 + sd2 * (clampedRo * z0 + Math.sqrt(1 - clampedRo * clampedRo) * z1);
  return { x, y };
}

function sampleNextPoint(pi, mu, sd, ro, eos) {
  const comp = sampleComponent(pi);
  const numComp = pi.length;
  const mu1 = mu[comp];
  const mu2 = mu[numComp + comp];
  const sd1 = sd[comp];
  const sd2 = sd[numComp + comp];
  const compRo = ro[comp];
  const sample = sampleBivariateNormal(mu1, mu2, sd1, sd2, compRo);
  const out = new Float32Array(3);
  out[0] = sample.x;
  out[1] = sample.y;
  out[2] = eos[0] > 0.5 ? 1.0 : 0.0;
  return out;
}

function argmax(arr) {
  let idx = 0;
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] > arr[idx]) idx = i;
  }
  return idx;
}

function sumArray(arr) {
  let total = 0;
  for (let i = 0; i < arr.length; i++) {
    total += arr[i];
  }
  return total;
}

function isEndOfString(phi, strLen, isEos, tailSteps, maxPhiIdx, step) {
  const lastPhi = phi[strLen - 1];
  const phiIdx = argmax(phi);
  const phiSum = sumArray(phi);
  if (lastPhi > 0.65) return true;
  if (phiIdx === strLen - 1 && (isEos > 0.5 || tailSteps > 12)) return true;
  if (maxPhiIdx >= strLen - 2 && phiSum < 0.08 && step > strLen * 18) return true;
  return false;
}

function absoluteToNormalizedOffsets(points) {
  const norm = [{ x: 0, y: 0, eos: 0 }];
  if (!points || points.length < 2) return norm;
  let prev = points[0];
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    const dx = p.x - prev.x;
    const dy = p.y - prev.y;
    norm.push({
      x: (dx - NORM_MU[0]) / NORM_SD[0],
      y: (dy - NORM_MU[1]) / NORM_SD[1],
      eos: Number(p.eos ? 1 : 0),
    });
    prev = p;
  }
  return norm;
}

async function runGeneration(rawText, biasVal, primingPoints, primingText) {
  abortFlag = false;
  self.postMessage({ event: 'status', message: 'Loading neural handwriting model...' });
  const session = await getSession();

  const text = rawText.endsWith(' ') ? rawText : rawText + ' ';
  const usePriming =
    Array.isArray(primingPoints) &&
    primingPoints.length >= 4 &&
    typeof primingText === 'string' &&
    primingText.trim().length > 0;

  const fullText = usePriming ? primingText.trimEnd() + ' ' + text : text;
  const cTensor = prepareStringTensor(fullText);
  const biasTensor = new ort.Tensor('float32', new Float32Array([biasVal]), [1]);
  let feeds = getInitialInputs(cTensor, biasTensor);

  if (usePriming) {
    self.postMessage({ event: 'status', message: 'Priming LSTM hidden state...' });
    const primedOffsets = absoluteToNormalizedOffsets(primingPoints);
    for (let t = 0; t < primedOffsets.length - 1; t++) {
      if (abortFlag) {
        self.postMessage({ event: 'aborted' });
        return;
      }
      const v = primedOffsets[t];
      feeds.x = new ort.Tensor('float32', new Float32Array([v.x, v.y, v.eos]), [1, 1, 3]);
      const res = await session.run(feeds);
      feeds = {
        c: cTensor,
        'w.1': new ort.Tensor('float32', new Float32Array(res.w.data), [1, 1, 80]),
        'k.1': new ort.Tensor('float32', new Float32Array(res.k.data), [1, 10]),
        'h1.1': new ort.Tensor('float32', new Float32Array(res.h1.data), [1, 400]),
        'c1.1': new ort.Tensor('float32', new Float32Array(res.c1.data), [1, 400]),
        'h2.1': new ort.Tensor('float32', new Float32Array(res.h2.data), [1, 400]),
        'c2.1': new ort.Tensor('float32', new Float32Array(res.c2.data), [1, 400]),
        'h3.1': new ort.Tensor('float32', new Float32Array(res.h3.data), [1, 400]),
        'c3.1': new ort.Tensor('float32', new Float32Array(res.c3.data), [1, 400]),
        bias: biasTensor,
      };
    }
    const lastV = primedOffsets[primedOffsets.length - 1];
    feeds.x = new ort.Tensor(
      'float32',
      new Float32Array([lastV.x, lastV.y, lastV.eos]),
      [1, 1, 3]
    );
  }

  self.postMessage({ event: 'status', message: 'Synthesizing strokes...' });
  const maxSteps = Math.min(2200, Math.max(180, text.length * 42));
  const cLen = cTensor.dims[1];
  let prevX = 0;
  let prevY = 0;
  let tailSteps = 0;
  let maxPhiIdx = 0;
  const outputs = [];

  for (let i = 0; i < maxSteps; i++) {
    if (abortFlag) {
      self.postMessage({ event: 'aborted' });
      return;
    }
    const res = await session.run(feeds);
    const xTemp = sampleNextPoint(
      res.pi.data,
      res.mu.data,
      res.sd.data,
      res.ro.data,
      res.eos.data
    );
    prevX += xTemp[0] * NORM_SD[0] + NORM_MU[0];
    prevY += xTemp[1] * NORM_SD[1] + NORM_MU[1];

    const phi = res.phi.data;
    const phiIdx = argmax(phi);
    if (phiIdx > maxPhiIdx) maxPhiIdx = phiIdx;
    if (phiIdx >= cLen - 1) tailSteps++;

    if (cLen >= 6 && isEndOfString(phi, cLen, xTemp[2], tailSteps, maxPhiIdx, i)) {
      outputs.push({ x: Math.round(prevX), y: Math.round(prevY), eos: 1 });
      break;
    }
    outputs.push({
      x: Math.round(prevX),
      y: Math.round(prevY),
      eos: xTemp[2],
    });

    if (i % 6 === 0) {
      self.postMessage({
        event: 'progressChanged',
        value: Math.min(99, Math.round(((i + 1) / maxSteps) * 100)),
        results: outputs.slice(-6),
      });
    }

    feeds = {
      x: new ort.Tensor('float32', new Float32Array(xTemp), [1, 1, 3]),
      c: cTensor,
      'w.1': new ort.Tensor('float32', new Float32Array(res.w.data), [1, 1, 80]),
      'k.1': new ort.Tensor('float32', new Float32Array(res.k.data), [1, 10]),
      'h1.1': new ort.Tensor('float32', new Float32Array(res.h1.data), [1, 400]),
      'c1.1': new ort.Tensor('float32', new Float32Array(res.c1.data), [1, 400]),
      'h2.1': new ort.Tensor('float32', new Float32Array(res.h2.data), [1, 400]),
      'c2.1': new ort.Tensor('float32', new Float32Array(res.c2.data), [1, 400]),
      'h3.1': new ort.Tensor('float32', new Float32Array(res.h3.data), [1, 400]),
      'c3.1': new ort.Tensor('float32', new Float32Array(res.c3.data), [1, 400]),
      bias: biasTensor,
    };
  }

  self.postMessage({ event: 'resultsReady', results: outputs });
}

self.onmessage = function (e) {
  const payload = e.data || {};
  if (payload.type === 'abort') {
    abortFlag = true;
    return;
  }
  if (payload.type === 'generate') {
    const text = String(payload.text || '').trim();
    const bias = Number.isFinite(payload.bias) ? Number(payload.bias) : 1.35;
    if (!text) {
      self.postMessage({ event: 'error', message: 'Text cannot be empty.' });
      return;
    }
    runGeneration(text, bias, payload.primingSequence, payload.primingText).catch(
      (err) => {
        self.postMessage({
          event: 'error',
          message: err && err.message ? err.message : String(err),
        });
      }
    );
  }
};
