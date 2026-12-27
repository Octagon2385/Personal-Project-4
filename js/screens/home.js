// The start: the name as a straw, three drinks to play with, and three ways to begin.
import { t } from '../i18n.js';
import { app } from '../context.js';
import { billTotal, newBill } from '../bill.js';
import * as feel from '../feel.js';
import { CURRENCIES, format } from '../money.js';
import { openPhoto, warm } from '../scan/reader.js';
import { bills, clearBills, loadPhoto, removeBill, settings } from '../store.js';
import { openCamera } from './camera.js';
import { $, h, icon } from '../ui/dom.js';
import { calm, enter as slide, wait } from '../ui/move.js';
import { dateOf } from '../ui/paper.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { Straw } from '../ui/straw.js';
import { toast } from '../ui/toast.js';

const TOYS = [['toy-lime', '#76B41C', 0.6], ['toy-tea', '#D9771A', 0.76], ['toy-rose', '#EE3F70', 0.52]];
const section = $('#home');
const toys = [...document.querySelectorAll('.toy')];
let straw = null;
let seen = false;

export function enter(from) {
  const { world } = app;
  section.hidden = false;
  world.setPaper(null);
  $('#past').hidden = !bills().length;
  const glasses = TOYS.map(([id, colour, level], i) => {
    const glass = world.glass(id, colour);
    glass.leaving = false;
    glass.sit(toys[i].firstElementChild, { instant: true });
    glass.alpha.target = 1;
    if (seen) glass.level.jump(level); else window.setTimeout(() => { glass.level.target = level; }, 350 + i * 520);
    return glass;
  });
  if (!world.flat) {
    straw ||= new Straw(world, $('.logo svg'), glasses[2]);
    straw.glass = glasses[2];
    straw.show(seen);
  }
  if (from) [...section.querySelectorAll('.promise, .start > *, .more')].forEach((part, i) => slide(part, 'translateY(40px)', { delay: i * 40, fade: true }));
  seen = true;
}

export async function leave() {
  if (section.hidden) return;
  if (straw) straw.hide();
  TOYS.forEach(([id]) => app.world.remove(id));
  const parts = [...section.querySelectorAll('.corner, .promise, .start > *, .more')];
  parts.forEach((part) => part.animate({ opacity: [1, 0], transform: ['none', 'translateY(18px)'] }, { duration: 200, fill: 'forwards', easing: 'ease-in' }));
  await wait(calm() ? 60 : 210);
  section.hidden = true;
  parts.forEach((part) => part.getAnimations().forEach((animation) => animation.cancel()));
}

/* ---------- Playing with the drinks ---------- */

toys.forEach((toy, i) => toy.addEventListener('click', () => {
  const { world } = app;
  const glass = world.tumblers.get(TOYS[i][0]);
  const other = world.tumblers.get(TOYS[i === 2 ? 1 : i + 1][0]);
  if (!glass || !other) return;
  world.clink(glass, other, 1);
  feel.clink(glass.level.value);
  feel.clink(other.level.value, 0.8, 0.045);
  feel.buzz(true);
}));

const strum = (event) => {
  if (straw && !section.hidden) straw.touch(event.clientX, event.clientY);
};
section.addEventListener('pointermove', strum, { passive: true });
section.addEventListener('pointerdown', (event) => { if (straw) straw.lastPluck = -99; strum(event); }, { passive: true });

/* ---------- Ways to begin ---------- */

export function takePhoto() {
  warm(); // the reader loads while the photo is being taken
  openCamera(readPhoto, () => $('#camera-file').click());
}

export function choosePhoto() {
  warm();
  $('#photo-file').click();
}

async function readPhoto(photo, options = {}) {
  app.go('read', { photo, ...options });
}

async function take(file) {
  try {
    await readPhoto(await openPhoto(file));
  } catch (error) {
    console.warn(error);
    toast(t('That file could not be opened as a photo. Try a JPEG, PNG or HEIC picture.'));
  }
}

['#camera-file', '#photo-file'].forEach((id) => $(id).addEventListener('change', (event) => {
  const [file] = event.target.files;
  event.target.value = ''; // so the same photo can be chosen twice
  if (file) take(file);
}));

export function typeIn() {
  app.bill = newBill(settings.currency);
  app.photo = null;
  app.chosen = null;
  app.go('check');
}

$('#take-photo').addEventListener('click', takePhoto);
$('#upload').addEventListener('click', choosePhoto);
$('#type-in').addEventListener('click', typeIn);
$('#sample').addEventListener('click', async () => {
  warm();
  try {
    await take(await (await fetch('img/sample-receipt.jpg')).blob());
  } catch {
    toast(t('The sample could not be loaded. Check your connection and try again.'));
  }
});

// On a computer, a photo can also be dropped on the page or pasted.
document.addEventListener('dragover', (event) => { if (!section.hidden) event.preventDefault(); });
document.addEventListener('drop', (event) => {
  if (section.hidden) return;
  event.preventDefault();
  const file = [...(event.dataTransfer?.files || [])].find(({ type }) => type.startsWith('image/'));
  if (file) { warm(); take(file); }
});
document.addEventListener('paste', (event) => {
  if (section.hidden) return;
  const file = [...(event.clipboardData?.files || [])].find(({ type }) => type.startsWith('image/'));
  if (file) { warm(); take(file); }
});

/* ---------- Past bills ---------- */

function row(bill) {
  const owed = bill.people.filter((person) => !person.paid && person.id !== bill.payer).length;
  const state = bill.step !== 'settle' ? t('not finished') : owed ? t('{n} still to pay', { n: owed }) : t('all paid');
  const element = h('div', { class: 'saved__row' },
    h('button', { class: 'saved__open', type: 'button', onclick: async () => {
      closeSheet();
      app.bill = bill;
      app.photo = null;
      app.chosen = null;
      app.guest = false;
      loadPhoto(bill.id).then(async (blob) => { if (blob && app.bill === bill) app.photo = await openPhoto(blob).catch(() => null); });
      app.go(bill.step === 'pour' && !bill.people.length ? 'people' : bill.step);
    } },
    h('span', { class: 'saved__name' }, bill.merchant || t('Our meal')),
    h('span', { class: 'saved__when' }, `${dateOf(bill)}, ${state}`),
    h('span', { class: 'saved__total' }, format(billTotal(bill), bill.currency))),
    h('button', { class: 'saved__remove', type: 'button', 'aria-label': t('Delete the bill from {name}', { name: bill.merchant || dateOf(bill) }), onclick: () => {
      removeBill(bill.id);
      element.remove();
      $('#past').hidden = !bills().length;
      if (!bills().length) closeSheet();
    } }, icon('trash')));
  return element;
}

// Takes two taps, because it cannot be undone.
function clearAll() {
  let armed = false;
  const button = h('button', { class: 'pill danger', type: 'button', onclick: () => {
    if (!armed) {
      armed = true;
      button.textContent = t('Tap again to delete every bill');
      return;
    }
    clearBills();
    $('#past').hidden = true;
    closeSheet();
  } }, t('Clear all past bills'));
  return button;
}

$('#past').addEventListener('click', () => {
  const list = bills().filter((bill) => CURRENCIES[bill.currency]);
  openSheet(t('Past bills'), [h('div', { class: 'saved' }, list.map(row)), clearAll(), h('p', { class: 'sheet__quiet' }, t('Bills are kept on this phone only.'))]);
});
