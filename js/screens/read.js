// The photo lies in shadow while a blade of light runs down it. What it has read lights up,
// and every price drips into the tube.
import { t } from '../i18n.js';
import { app } from '../context.js';
import { billFromReceipt } from '../bill.js';
import * as feel from '../feel.js';
import { toColour } from '../glass/world.js';
import { cancel, onLoading, read } from '../scan/reader.js';
import { parseReceipt } from '../scan/receipt.js';
import { savePhoto, settings } from '../store.js';
import { choosePhoto, takePhoto, typeIn } from './home.js';
import { $, h, s } from '../ui/dom.js';
import { moveBeam } from '../ui/beam.js';
import { setAction, setTitle } from '../ui/head.js';
import { calm, enter as slide, leave as slideOut, release, wait } from '../ui/move.js';

const section = $('#reading');
const holder = $('#photo');
const beam = $('#beam');
const tray = $('.tray--reading');
const say = $('#read-say');
const tube = $('#read-tube');
const again = $('#read-again');
const DRINKS = ['#EE3F70', '#FFB000', '#76B41C', '#1599D6', '#4450E0'];

let turn = 0;
let stopWatching = null;
let marks = null;
let waiting = [];     // lines that were read but not yet passed by the light
let beamAt = 0;       // 0 is the top of the photo, 1 the bottom
let progress = 0;
let looking = false;  // true until the words are found
let glide = { at: 0, speed: 0 };
let linesRead = 0;    // share of the lines read so far
let veil = null;
let priced = 0;       // prices dripped so far, for their colours

// The beam only fades, because moving it would lose its place.
const dim = () => beam.animate({ opacity: [1, 0] }, { duration: 200, fill: 'forwards' }).finished.catch(() => {});

function progressTo(share) {
  progress = Math.max(progress, share);
  app.world.panel(tube).fill.target = progress;
  tube.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
}

const onItsSide = matchMedia('(orientation: landscape) and (max-height: 500px)');

// Makes the photo as large as the space above the tray allows, or beside it when the phone is on its side.
function fit({ width, height }) {
  const room = onItsSide.matches ? [window.innerWidth / 2 - 48, window.innerHeight - 84] : [Math.min(window.innerWidth, 480) - 56, window.innerHeight - tray.offsetHeight - 150];
  const scale = Math.min(room[0] / width, room[1] / height);
  const size = [Math.round(width * scale), Math.round(height * scale)];
  holder.style.setProperty('--photo-width', `${size[0]}px`);
  holder.style.setProperty('--photo-height', `${size[1]}px`);
  return size;
}

function place(photo) {
  holder.classList.remove('settling');
  const [width, height] = fit(photo);
  // A copy at screen size keeps small print crisp.
  const view = document.createElement('canvas');
  view.width = width * 2;
  view.height = height * 2;
  const context = view.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(photo, 0, 0, view.width, view.height);
  marks = s('svg', { viewBox: `0 0 ${photo.width} ${photo.height}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  veil = h('div', { class: 'photo__veil' });
  holder.replaceChildren(view, veil, marks);
  return view;
}

function step(elapsed) {
  const box = holder.getBoundingClientRect();
  glide = moveBeam(glide, { elapsed, found: !looking, read: linesRead });
  beamAt = glide.at;
  beam.style.width = `${box.width + 40}px`;
  beam.style.transform = `translate3d(${box.left - 20}px, ${box.top + box.height * beamAt - beam.offsetHeight / 2}px, 0)`;
  // Scaling, unlike clipping, does not make the phone repaint the photo every frame.
  veil.style.transform = `scaleY(${Math.max(0, 1 - beamAt)})`;
  waiting = waiting.filter((line) => {
    if (line.y > beamAt) return true;
    mark(line, box);
    return false;
  });
}

// A bead of drink falls from a price into the tube, where the liquid has got to.
function drip(line, box, colour) {
  const scale = box.width / Number(marks.viewBox.baseVal.width);
  const [x, y] = [box.left + line.quad[1][0] * scale, box.top + line.y * box.height];
  const end = tube.getBoundingClientRect();
  const [toX, toY] = [end.left + end.width * progress, end.top + end.height / 2];
  const bead = h('i', { class: 'drip', 'aria-hidden': 'true', style: { '--drink': colour } });
  document.body.append(bead);
  bead.animate([
    { transform: `translate(${x}px, ${y}px) scale(0.4)` },
    { transform: `translate(${(x + toX) / 2 + 36}px, ${Math.min(y, (y + toY) / 2) - 40}px) scale(1.25)`, offset: 0.4 },
    { transform: `translate(${toX}px, ${toY}px) scale(0.6)` },
  ], { duration: 640, easing: 'cubic-bezier(0.45, 0, 0.75, 0.6)' }).finished.then(() => {
    bead.remove();
    if (!section.hidden) app.world.splash(toX, toY, toColour(colour), { count: 4, speed: 150 });
  });
}

function mark(line, box) {
  const price = /\d[.,]\d{2}/.test(line.text);
  const colour = DRINKS[priced % DRINKS.length];
  line.shape = s('polygon', { style: `--mark: ${colour}`, points: line.quad.map((point) => point.map((n) => n.toFixed(1)).join(',')).join(' ') });
  marks.append(line.shape);
  if (/\d/.test(line.text)) feel.tick(0, 0.5);
  if (price) { priced += 1; drip(line, box, colour); }
}

export async function enter(from, { photo, place: origin }) {
  const { world } = app;
  const mine = (turn += 1);
  section.hidden = false;
  again.hidden = true;
  tube.hidden = false;
  setTitle(t('Reading the receipt'));
  setAction(null);
  say.textContent = t('Looking for the words');
  [holder, beam, tray].forEach(release);
  progress = 0;
  priced = 0;
  beamAt = 0;
  glide = { at: 0, speed: 0 };
  linesRead = 0;
  looking = true;
  waiting = [];
  const state = world.panel(tube);
  state.bands = DRINKS.map((colour, i) => ({ colour: toColour(colour), end: (i + 1) / DRINKS.length }));
  state.fill.jump(0);
  slide(tray, 'translateY(130%)');
  const view = place(photo);
  world.setPaper(holder, { picture: view });
  beam.style.transform = 'translateY(-200px)';
  const box = holder.getBoundingClientRect();
  feel.rustle();
  if (origin) {
    const scale = origin.width / box.width;
    slide(holder, `translate(${origin.left + origin.width / 2 - box.left - box.width / 2}px, ${origin.top + origin.height / 2 - box.top - box.height / 2}px) scale(${scale})`, { duration: 700 });
  } else slide(holder, 'translateY(80vh) scale(1.15)', { duration: 800 });

  stopWatching = onLoading((share) => {
    if (mine !== turn || !looking) return;
    say.textContent = share < 1 ? t('Getting the reader ready. This happens once.') : t('Looking for the words');
    progressTo(share * 0.3);
  });
  veil.hidden = calm(); // without the moving light, the photo is simply shown
  if (!calm()) {
    await wait(420);
    if (mine !== turn) return;
    world.onFrame.add(step);
  }

  let lines;
  try {
    lines = await read(photo, {
      onFound: (count) => {
        if (mine !== turn) return;
        looking = false;
        say.textContent = t('Reading {n} lines', { n: count });
        progressTo(0.3);
      },
      onLines: (done, share) => {
        if (mine !== turn) return;
        linesRead = share;
        done.filter((line) => line.text.trim()).forEach((line) => waiting.push({ ...line, y: (line.quad[0][1] + line.quad[2][1]) / 2 / photo.height }));
        progressTo(0.3 + share * 0.7);
      },
    });
  } catch (error) {
    if (mine !== turn || error.name === 'AbortError') return;
    console.warn(error);
    fail(photo, navigator.onLine === false ? t('The reader needs a connection the first time. Go online and try again, or type the bill in.') : t('The reader could not start on this phone. Try again, or type the bill in.'));
    return;
  }
  if (mine !== turn) return;
  progressTo(1);
  linesRead = 1;
  looking = false;
  const receipt = parseReceipt(lines, settings.currency);
  // Let the light finish its way down.
  while (!calm() && beamAt < 1.05 && mine === turn) await wait(40);
  if (mine !== turn) return;
  if (!receipt.items.length) {
    fail(photo, lines.length < 4 ? t('No words could be read. Try a sharper photo in better light.') : t('No dishes with prices were found. Try again with the whole receipt in view.'));
    return;
  }
  app.bill = billFromReceipt(receipt);
  // Whole pixels are plenty for cutting lines out of the photo, and take less room.
  app.bill.items.forEach((item) => { item.quads = item.quads.map((quad) => quad.map((point) => point.map(Math.round))); });
  app.bill.unsure = receipt.exact ? [] : app.bill.items.filter((item, i) => receipt.items[i].confidence < 0.9).map((item) => item.id);
  app.photo = photo;
  app.chosen = null;
  savePhoto(app.bill.id, photo).catch(() => {});
  highlight(receipt);
  say.textContent = receipt.items.length === 1 ? t('Found 1 dish') : t('Found {n} dishes', { n: receipt.items.length });
  feel.chime();
  await wait(calm() ? 200 : 620);
  if (mine === turn) app.go('check', { replace: true });
}

// The dishes light up and everything else steps back.
function highlight(receipt) {
  const wanted = new Set(receipt.items.flatMap((item) => item.quads.map((quad) => quad.flat().join())));
  marks.querySelectorAll('polygon').forEach((shape) => shape.classList.add('other'));
  receipt.items.flatMap((item) => item.quads).forEach((quad) => {
    if (!wanted.has(quad.flat().join())) return;
    const shape = s('polygon', { class: 'dish', points: quad.map((point) => point.map((n) => n.toFixed(1)).join(',')).join(' ') });
    marks.append(shape);
  });
}

function fail(photo, text) {
  looking = false;
  app.world.onFrame.delete(step);
  dim();
  veil.style.opacity = '0';
  setTitle(t('That did not work'));
  say.textContent = text;
  tube.hidden = true;
  again.hidden = false;
  // The tray has grown, so the photo makes room.
  holder.classList.add('settling');
  fit(photo);
}

export async function leave(next) {
  turn += 1;
  cancel();
  if (stopWatching) stopWatching();
  app.world.onFrame.delete(step);
  if (section.hidden) return;
  if (next === 'check') {
    // The photo stays until its dishes have moved to the typed receipt.
    await Promise.all([slideOut(tray, 'translateY(130%)'), dim()]);
    [tray, beam].forEach((part) => { part.style.visibility = 'hidden'; release(part); });
    return;
  }
  await Promise.all([slideOut(tray, 'translateY(130%)'), dim(), slideOut(holder, 'translateY(40vh) scale(0.9)')]);
  putAway();
}

export function putAway() {
  section.hidden = true;
  [tray, beam].forEach((part) => { part.style.visibility = ''; });
  [tray, beam, holder].forEach(release);
  holder.replaceChildren();
}

// Where a point of the photo is on the screen.
export function photoOnScreen(photo) {
  const box = holder.getBoundingClientRect();
  return { scale: box.width / photo.width, left: box.left, top: box.top };
}
export const fadePhoto = () => slideOut(holder, 'translateY(-30px) scale(0.94)', { duration: 420, delay: 260 }).then(putAway);

$('#read-retake').addEventListener('click', () => takePhoto());
$('#read-upload').addEventListener('click', () => choosePhoto());
$('#read-type').addEventListener('click', () => typeIn());
