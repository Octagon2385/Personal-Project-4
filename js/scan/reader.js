// The page's side of the receipt reader: gets a photo ready, hands it to the worker and reports back.

const LONGEST = 2000; // enough to read small print, small enough for a phone's memory

let worker = null;
let job = null;
let nextId = 1;
const watchers = new Set();

function start() {
  if (worker) return worker;
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type === 'loading') watchers.forEach((watch) => watch(data.share));
    if (data.type === 'ready') watchers.forEach((watch) => watch(1));
    if (!job || data.id !== job.id) {
      if (data.type === 'failed' && job && data.id === undefined) return;
      return;
    }
    if (data.type === 'found') job.onFound(data.count);
    if (data.type === 'lines') job.onLines(data.lines, data.share);
    if (data.type === 'done') { job.resolve(data.lines); job = null; }
    if (data.type === 'failed') { job.reject(new Error(data.message)); job = null; }
  };
  worker.onerror = (event) => {
    event.preventDefault();
    if (job) job.reject(new Error(event.message || 'The reader could not start'));
    job = null;
    worker.terminate();
    worker = null;
  };
  return worker;
}

// Starts the download early, while the person is still taking the photo.
export function warm() {
  start().postMessage({ type: 'warm' });
}

export function onLoading(watch) {
  watchers.add(watch);
  return () => watchers.delete(watch);
}

export function read(canvas, { onFound = () => {}, onLines = () => {} } = {}) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
  if (job) job.reject(new DOMException('Replaced by a newer photo', 'AbortError'));
  return new Promise((resolve, reject) => {
    job = { id: nextId, resolve, reject, onFound, onLines };
    nextId += 1;
    start().postMessage({ type: 'read', id: job.id, picture: { data: data.buffer, width, height } }, [data.buffer]);
  });
}

export function cancel() {
  if (job) job.reject(new DOMException('Cancelled', 'AbortError'));
  job = null;
}

// Turns a file into a canvas the right way up. Going through an image element lets Safari open HEIC photos.
export async function openPhoto(file) {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    return toCanvas(image, image.naturalWidth, image.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function toCanvas(source, width, height) {
  const scale = Math.min(1, LONGEST / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
