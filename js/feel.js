// What you hear and feel. All sounds are made from scratch, so there is nothing to download.

let context = null;
let out = null;
let noise = null;
let asked = 0;

export const sound = { on: true };

// Browsers only allow sound after a touch, so this runs on every one until it works.
export function unlock() {
  if (!sound.on) return;
  if (!context) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    // On iPhone this lets music keep playing, and follows the silent switch.
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* not important */ }
    context = new Audio();
    const squeeze = context.createDynamicsCompressor();
    out = context.createGain();
    out.gain.value = 0.5;
    out.connect(squeeze).connect(context.destination);
    // A short, bright echo, as in a tiled café.
    const echo = context.createConvolver();
    const tail = context.createBuffer(2, context.sampleRate * 0.7, context.sampleRate);
    for (let side = 0; side < 2; side += 1) {
      const data = tail.getChannelData(side);
      for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 4;
    }
    echo.buffer = tail;
    const wet = context.createGain();
    wet.gain.value = 0.14;
    out.connect(echo).connect(wet).connect(squeeze);
    noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  }
  if (context.state !== 'running') { asked = performance.now(); context.resume().catch(() => {}); }
}

// Right after the first touch the sound is still waking up. What is played then comes out as soon as it is awake.
const ready = () => sound.on && context && (context.state === 'running' || performance.now() - asked < 500);

function tone(from, to, at, length, loud, type = 'sine') {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, at);
  if (to !== from) oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(loud, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  oscillator.connect(gain).connect(out);
  oscillator.start(at);
  oscillator.stop(at + length + 0.02);
}

function hiss(at, length, loud, from, to, sharpness, kind = 'bandpass') {
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  source.buffer = noise;
  source.loop = true;
  filter.type = kind;
  filter.Q.value = sharpness;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(loud, at + Math.min(0.05, length / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(gain).connect(out);
  source.start(at, Math.random() * 0.5);
  source.stop(at + length + 0.02);
}

// A glass rings lower the fuller it is.
export function clink(level = 0.5, loud = 1, delay = 0) {
  if (!ready()) return;
  const at = context.currentTime + delay;
  const pitch = 2500 - level * 950 + Math.random() * 70;
  [[1, 0.30, 0.95], [1.503, 0.08, 0.5], [2.32, 0.15, 0.55], [3.74, 0.07, 0.3], [5.12, 0.04, 0.18]].forEach(([ratio, share, length]) => tone(pitch * ratio, pitch * ratio, at, length, share * loud));
  hiss(at, 0.025, 0.25 * loud, 6000, 5000, 0.7, 'highpass');
}

// Drink running into a glass: a rush that rises as the glass fills, with bubbles.
export function pour(level = 0.4, seconds = 0.5, delay = 0) {
  if (!ready()) return;
  const at = context.currentTime + delay;
  const pitch = 420 + level * 520;
  hiss(at, seconds, 0.16, pitch, pitch * 1.7, 4);
  for (let i = 0; i < 9; i += 1) {
    const start = at + 0.05 + (i / 9) * seconds * 0.9 + Math.random() * 0.03;
    const from = pitch * (0.85 + Math.random() * 0.9);
    tone(from, from * 1.7, start, 0.05 + Math.random() * 0.03, 0.09);
  }
}

export function drop(delay = 0) {
  if (!ready()) return;
  tone(700, 1500, context.currentTime + delay, 0.07, 0.14);
}

export function tick(delay = 0, loud = 1) {
  if (!ready()) return;
  hiss(context.currentTime + delay, 0.03, 0.14 * loud, 3200, 2600, 1.4);
}

export function rustle() {
  if (!ready()) return;
  const at = context.currentTime;
  for (let i = 0; i < 5; i += 1) hiss(at + i * 0.04 + Math.random() * 0.03, 0.06 + Math.random() * 0.06, 0.05, 2400 + Math.random() * 2400, 1500, 0.8);
}

// A note of a cheerful scale, for strumming the straw.
export function pluck(step) {
  if (!ready()) return;
  const scale = [0, 2, 4, 7, 9];
  const pitch = 523.25 * 2 ** ((scale[step % 5] + 12 * Math.floor(step / 5)) / 12);
  const at = context.currentTime;
  tone(pitch, pitch, at, 0.7, 0.16);
  tone(pitch * 2.76, pitch * 2.76, at, 0.22, 0.05);
  tone(pitch * 5.4, pitch * 5.4, at, 0.09, 0.03);
}

export function chime() {
  [0, 2, 4, 7].forEach((step, i) => window.setTimeout(() => pluck(step), i * 85));
}

// A small tap under the finger. Phones that cannot vibrate from a web page simply do nothing.
export function buzz(strong = false) {
  if (navigator.vibrate) {
    navigator.vibrate(strong ? 18 : 8);
    return;
  }
  // iPhones have no vibration for web pages, but give a tap when a switch flips.
  if (!('ontouchstart' in window)) return;
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.display = 'none';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  label.append(input);
  document.head.append(label);
  label.click();
  label.remove();
}
