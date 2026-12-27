// A camera with the receipt outlined as you aim. If the page may not use the camera,
// the phone's own camera app takes over.
import { t } from '../i18n.js';
import { findEdges } from '../scan/edges.js';
import { toCanvas } from '../scan/reader.js';
import * as feel from '../feel.js';
import { $ } from '../ui/dom.js';
import { calm } from '../ui/move.js';
import { toast } from '../ui/toast.js';

const dialog = $('#camera');
const video = $('#viewfinder');
const drawing = $('#edges');
const torch = $('#torch');
const say = $('#camera-say');
const small = document.createElement('canvas');
const smallContext = small.getContext('2d', { willReadFrequently: true });

let stream = null;
let handOver = null;
let corners = null;   // drawn corners, easing towards the found ones
let found = null;
let steady = 0;
let looking = 0;

export async function openCamera(onPhoto, fallback) {
  handOver = onPhoto;
  if (!navigator.mediaDevices?.getUserMedia) { fallback(); return; }
  dialog.showModal();
  say.textContent = t('Opening the camera');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
  } catch (error) {
    dialog.close();
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') { fallback(); return; }
    toast(t('Clink cannot use the camera here.'), { label: t('Use the camera app'), act: fallback, seconds: 9 });
    return;
  }
  if (!dialog.open) { stop(); return; } // closed while the phone was asking
  video.srcObject = stream;
  await video.play().catch(() => {});
  say.textContent = t('Fit the whole receipt in');
  const [track] = stream.getVideoTracks();
  torch.hidden = !track.getCapabilities?.().torch;
  torch.setAttribute('aria-pressed', 'false');
  corners = null;
  found = null;
  steady = 0;
  looking = performance.now();
  if (!calm()) dialog.animate({ opacity: [0, 1] }, { duration: 240 });
  requestAnimationFrame(follow);
}

function stop() {
  if (stream) stream.getTracks().forEach((track) => track.stop());
  stream = null;
  video.srcObject = null;
}

function close() {
  stop();
  if (dialog.open) dialog.close();
}

// The video fills the screen, so part of it is cut off. This maps video positions to the screen.
function cover() {
  const { videoWidth, videoHeight } = video;
  const scale = Math.max(dialog.clientWidth / videoWidth, dialog.clientHeight / videoHeight);
  return { scale, left: (dialog.clientWidth - videoWidth * scale) / 2, top: (dialog.clientHeight - videoHeight * scale) / 2 };
}

function follow(now) {
  if (!stream || !dialog.open) return;
  requestAnimationFrame(follow);
  const { videoWidth, videoHeight } = video;
  if (!videoWidth) return;
  if (now - looking > 110) {
    looking = now;
    small.width = Math.round(112 * Math.min(1, videoWidth / videoHeight));
    small.height = Math.round(small.width * (videoHeight / videoWidth));
    smallContext.drawImage(video, 0, 0, small.width, small.height);
    const next = findEdges(smallContext.getImageData(0, 0, small.width, small.height));
    if (next && found) {
      const moved = Math.max(...next.map(([x, y], i) => Math.hypot(x - found[i][0], y - found[i][1])));
      steady = moved < 0.05 ? steady + 1 : 0;
    } else steady = 0;
    found = next;
    say.textContent = steady > 4 ? t('Got it, take the photo') : t('Fit the whole receipt in');
  }
  if (found) corners = corners ? corners.map(([x, y], i) => [x + (found[i][0] - x) * 0.22, y + (found[i][1] - y) * 0.22]) : found;
  const path = drawing.firstElementChild;
  path.style.opacity = found && corners ? 1 : 0;
  if (!found) { corners = null; return; }
  const { scale, left, top } = cover();
  const at = corners.map(([x, y]) => [left + x * videoWidth * scale, top + y * videoHeight * scale]);
  path.setAttribute('d', rounded(at, 16));
}

// A shape with soft corners.
function rounded(points, radius) {
  return `${points.map((point, i) => {
    const before = points[(i + points.length - 1) % points.length];
    const after = points[(i + 1) % points.length];
    const towards = (other) => { const far = Math.hypot(other[0] - point[0], other[1] - point[1]) || 1; const part = Math.min(radius, far / 2) / far; return [point[0] + (other[0] - point[0]) * part, point[1] + (other[1] - point[1]) * part].map((n) => n.toFixed(1)); };
    return `${i ? 'L' : 'M'}${towards(before)} Q${point.map((n) => n.toFixed(1))} ${towards(after)}`;
  }).join(' ')}Z`;
}

$('#shutter').addEventListener('click', () => {
  const { videoWidth, videoHeight } = video;
  if (!videoWidth) return;
  feel.tick(0, 2);
  feel.buzz(true);
  // Keep the receipt and a margin around it, so small print stays large.
  let [x, y, w, h] = [0, 0, videoWidth, videoHeight];
  if (found && steady > 2) {
    const xs = found.map((corner) => corner[0] * videoWidth);
    const ys = found.map((corner) => corner[1] * videoHeight);
    const margin = Math.max(videoWidth, videoHeight) * 0.035;
    x = Math.max(0, Math.min(...xs) - margin);
    y = Math.max(0, Math.min(...ys) - margin);
    w = Math.min(videoWidth, Math.max(...xs) + margin) - x;
    h = Math.min(videoHeight, Math.max(...ys) + margin) - y;
  }
  const whole = document.createElement('canvas');
  whole.width = Math.round(w);
  whole.height = Math.round(h);
  whole.getContext('2d').drawImage(video, x, y, w, h, 0, 0, whole.width, whole.height);
  const { scale, left, top } = cover();
  const place = { left: left + x * scale, top: top + y * scale, width: w * scale, height: h * scale };
  const photo = toCanvas(whole, whole.width, whole.height);
  close();
  handOver(photo, { place });
});

torch.addEventListener('click', async () => {
  const on = torch.getAttribute('aria-pressed') !== 'true';
  try {
    await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] });
    torch.setAttribute('aria-pressed', String(on));
  } catch { torch.hidden = true; }
});
$('#camera-close').addEventListener('click', close);
$('#camera-library').addEventListener('click', () => { close(); $('#photo-file').click(); });
dialog.addEventListener('close', stop);
document.addEventListener('visibilitychange', () => { if (document.hidden && dialog.open) close(); });
