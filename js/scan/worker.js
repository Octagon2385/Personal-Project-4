// Reads receipts away from the page, so the page keeps moving. Nothing leaves the phone.
import * as ort from '../../vendor/ort/ort.wasm.min.mjs';
import { createReader } from './ocr.js';

const VENDOR = new URL('../../vendor/', import.meta.url).href;
// Sizes are only for the progress bar, because a compressed download does not say how big it will be.
const FILES = {
  runtime: ['ort/ort-wasm-simd-threaded.wasm', 14.8e6],
  find: ['models/find.onnx', 1.8e6],
  read: ['models/read.onnx', 4.5e6],
  letters: ['models/letters.json', 0.05e6],
};
const TOTAL = Object.values(FILES).reduce((sum, [, size]) => sum + size, 0);

let reader = null;
let loading = null;

async function download(path, count) {
  const response = await fetch(VENDOR + path);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  const stream = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await stream.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    count(value.length);
  }
  const whole = new Uint8Array(size);
  let at = 0;
  chunks.forEach((chunk) => { whole.set(chunk, at); at += chunk.length; });
  return whole;
}

async function load() {
  let loaded = 0;
  let told = 0;
  const count = (bytes) => {
    loaded += bytes;
    if (loaded - told < 2e5) return;
    told = loaded;
    self.postMessage({ type: 'loading', share: Math.min(1, loaded / TOTAL) });
  };
  const [runtime, find, read, letters] = await Promise.all(Object.values(FILES).map(([path]) => download(path, count)));
  ort.env.wasm.numThreads = 1; // more would need headers that GitHub Pages cannot send
  ort.env.wasm.wasmPaths = { mjs: `${VENDOR}ort/ort-wasm-simd-threaded.mjs` };
  ort.env.wasm.wasmBinary = runtime.buffer;
  const options = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const sessions = {
    detect: await ort.InferenceSession.create(find, options),
    read: await ort.InferenceSession.create(read, options),
  };
  const run = async (name, planes, shape) => {
    const session = sessions[name];
    const input = new ort.Tensor('float32', planes, shape);
    const result = (await session.run({ [session.inputNames[0]]: input }))[session.outputNames[0]];
    return { data: result.data, dims: result.dims };
  };
  reader = createReader({ run, letters: JSON.parse(new TextDecoder().decode(letters)) });
}

const ready = () => {
  loading ||= load().catch((error) => { loading = null; throw error; });
  return loading;
};

self.onmessage = async ({ data: { type, id, picture } }) => {
  try {
    await ready();
    self.postMessage({ type: 'ready' });
    if (type !== 'read') return;
    const photo = { data: new Uint8ClampedArray(picture.data), width: picture.width, height: picture.height };
    const quads = await reader.find(photo);
    self.postMessage({ type: 'found', id, count: quads.length });
    const lines = await reader.read(photo, quads, (done, share) => self.postMessage({ type: 'lines', id, lines: done, share }));
    self.postMessage({ type: 'done', id, lines });
  } catch (error) {
    self.postMessage({ type: 'failed', id, message: error.message });
  }
};
