// The photo lies on the table while a glass rod rolls down it, reading as it goes.
import { t } from '../i18n.js';
import { app } from '../context.js';
import { billFromReceipt } from '../bill.js';
import * as feel from '../feel.js';
import { toColour } from '../glass/world.js';
import { cancel, onLoading, read } from '../scan/reader.js';
import { parseReceipt } from '../scan/receipt.js';
import { savePhoto, settings } from '../store.js';
import { choosePhoto, takePhoto, typeIn } from './home.js';
import { $, s } from '../ui/dom.js';
import { setAction, setTitle } from '../ui/head.js';
import { calm, enter as slide, leave as slideOut, release, wait } from '../ui/move.js';

const section = $('#reading');
const holder = $('#photo');
const rod = $('#rod');
const tray = $('.tray--reading');
const say = $('#read-say');
const tube = $('#read-tube');
const again = $('#read-again');
const DRINKS = ['#EE3F70', '#FFB000', '#76B41C', '#1599D6', '#4450E0'];

let turn = 0;
let stopWatching = null;
let marks = null;
let waiting = [];     // lines that were read but not yet passed by the rod
let rodAt = 0;        // 0 is the top of the photo, 1 the bottom
let progress = 0;
let looking = false;  // true until the words are found, when the rod only searches
let clock = 0;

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
  // A copy at screen size keeps small print crisp, on the page and through the rod.
  const view = document.createElement('canvas');
  view.width = width * 2;
  view.height = height * 2;
  const context = view.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(photo, 0, 0, view.width, view.height);
  marks = s('svg', { viewBox: `0 0 ${photo.width} ${photo.height}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  holder.replaceChildren(view, marks);
  return view;
}

function step(elapsed) {
  clock += elapsed;
  const box = holder.getBoundingClientRect();
  if (looking) rodAt = 0.5 - 0.5 * Math.cos(clock * 2.1);
  else rodAt = Math.min(progress >= 1 ? 1.08 : progress, rodAt + elapsed * 0.75);
  rod.style.transform = `translateY(${box.top + box.height * rodAt - rod.offsetHeight / 2}px)`;
  if (looking) return;
  waiting = waiting.filter((line) => {
    if (line.y > rodAt) return true;
    mark(line);
    return false;
  });
}

function mark(line) {
  line.shape = s('polygon', { points: line.quad.map((point) => point.map((n) => n.toFixed(1)).join(',')).join(' ') });
  marks.append(line.shape);
  if (/\d/.test(line.text)) feel.tick(0, 0.5);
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
  [holder, rod, tray].forEach(release);
  progress = 0;
  rodAt = 0;
  clock = 0;
  looking = true;
  waiting = [];
  const state = world.panel(tube);
  state.bands = DRINKS.map((colour, i) => ({ colour: toColour(colour), end: (i + 1) / DRINKS.length }));
  state.fill.jump(0);
  slide(tray, 'translateY(130%)');
  const view = place(photo);
  world.setPaper(holder, { picture: view });
  rod.style.transform = 'translateY(-120px)';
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
        rodAt = 0;
        say.textContent = t('Reading {n} lines', { n: count });
        progressTo(0.3);
      },
      onLines: (done, share) => {
        if (mine !== turn) return;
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
  const receipt = parseReceipt(lines, settings.currency);
  // Let the rod finish its way down.
  while (!calm() && rodAt < 1.05 && mine === turn) await wait(40);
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
  slideOut(rod, `${rod.style.transform} scale(0.9)`, { duration: 200 });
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
    await Promise.all([slideOut(tray, 'translateY(130%)'), slideOut(rod, `${rod.style.transform} translateY(120px)`)]);
    [tray, rod].forEach((part) => { part.style.visibility = 'hidden'; release(part); });
    return;
  }
  await Promise.all([slideOut(tray, 'translateY(130%)'), slideOut(rod, `${rod.style.transform} scaleX(0.6)`), slideOut(holder, 'translateY(40vh) scale(0.9)')]);
  putAway();
}

export function putAway() {
  section.hidden = true;
  [tray, rod].forEach((part) => { part.style.visibility = ''; });
  [tray, rod, holder].forEach(release);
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
