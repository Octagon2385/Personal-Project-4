// The typed receipt, ready to correct. After a scan, each dish flies here from its place in the photo.
import { t } from '../i18n.js';
import { app } from '../context.js';
import { billTotal, canSeparate, mismatch, newCharge, newItem, separateAll } from '../bill.js';
import * as feel from '../feel.js';
import { CURRENCIES, format } from '../money.js';
import { saveSettings } from '../store.js';
import { fadePhoto, photoOnScreen, putAway } from './read.js';
import { $, announce, h, icon } from '../ui/dom.js';
import { setAction, setTitle } from '../ui/head.js';
import { calm, enter as slide, leave as slideOut, release } from '../ui/move.js';
import { chargeRow, cropOf, editRow, sums } from '../ui/paper.js';
import { openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';

const section = $('#bill');
const paper = $('#paper');
const tray = $('#tray');
const say = $('#check-say');
const next = $('#looks-right');
let list = null;
let tail = null;
let crop = null;

export async function enter(from) {
  const { bill, world } = app;
  section.hidden = false;
  section.dataset.mode = 'check';
  $('#check-tray').hidden = false;
  $('#pour-tray').hidden = true;
  $('#settle-up').hidden = true;
  setTitle(bill.items.length ? t('Check the receipt') : t('Type in the bill'));
  setAction(app.photo ? 'photo' : null, t('Look at the photo'), showPhoto);
  $('#scroll').scrollTop = 0;
  [paper, tray].forEach(release);
  render();
  world.setPaper(paper);
  slide(tray, 'translateY(130%)', { delay: 60 });
  if (from === 'read' && app.photo && !calm()) { await fly(); return; }
  if (from === 'read') putAway();
  if (from !== 'pour') { feel.rustle(); slide(paper, 'translateY(90vh) rotate(3deg)', { duration: 860 }); }
}

export async function leave(to) {
  closeCrop();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  if (section.hidden) return;
  if (to === 'pour') { await slideOut(tray, 'translateY(130%)'); return; }
  await Promise.all([slideOut(tray, 'translateY(130%)'), slideOut(paper, to === 'home' ? 'translateY(80vh) rotate(2deg)' : 'translateY(-90vh) rotate(-2deg)', { duration: 330 })]);
  section.hidden = true;
  app.world.setPaper(null);
}

/* ---------- The paper ---------- */

const show = (parts, good) => { say.replaceChildren(...parts); say.classList.toggle('good', good); };

function status() {
  const { bill } = app;
  const total = billTotal(bill);
  const gap = mismatch(bill);
  const priced = bill.items.some((item) => item.price);
  next.disabled = !priced;
  if (!priced) show([t('Add each dish and its price.')], false);
  else if (bill.printed === null) show([t('The total is {amount}.', { amount: format(total, bill.currency) })], false);
  else if (gap === 0) show([icon('check'), t('Matches the receipt: {amount}', { amount: format(total, bill.currency) })], true);
  else show([gap > 0 ? t('{amount} less than the receipt says. Check the prices.', { amount: format(gap, bill.currency) }) : t('{amount} more than the receipt says. Check the prices.', { amount: format(-gap, bill.currency) })], false);
}

function render() {
  const { bill } = app;
  const name = h('input', { type: 'text', 'aria-label': t('Where you ate'), placeholder: t('Where did you eat?'), maxlength: 60, autocomplete: 'off', autocapitalize: 'words', 'data-ink': true, value: bill.merchant });
  name.addEventListener('input', () => { bill.merchant = name.value.trim(); changed(); });
  const currency = h('select', { 'aria-label': t('Currency'), 'data-ink': true }, Object.entries(CURRENCIES).map(([code, { name: label }]) => h('option', { value: code, selected: code === bill.currency }, `${t(label)} (${code})`)));
  currency.addEventListener('change', () => changeCurrency(currency.value));
  list = h('ul', { class: 'dishes' });
  tail = h('div', { class: 'paper__tail' });
  paper.replaceChildren(
    h('header', { class: 'paper__head' }, name, currency),
    h('div', { class: 'paper__rule' }), list, h('div', { class: 'paper__rule' }), tail);
  bill.items.forEach((item) => list.append(row(item)));
  addBlank();
  renderTail();
  status();
}

function row(item) {
  return editRow(app.bill, item, { changed: () => changed(), removed: remove, unsure: mismatch(app.bill) !== 0 && (app.bill.unsure || []).includes(item.id) });
}

// There is always one empty line at the end. Typing in it makes it a dish.
function addBlank() {
  const item = newItem();
  const element = editRow(app.bill, item, {
    blank: true,
    removed: remove,
    changed: (element2) => {
      if (element2.classList.contains('edit--blank') && (item.name || item.price)) {
        element2.classList.remove('edit--blank');
        element2.querySelector('.edit__quantity').value = String(item.quantity);
        element2.querySelector('.edit__name').placeholder = t('Name');
        app.bill.items.push(item);
        addBlank();
      }
      changed();
    },
  });
  list.append(element);
}

function remove(element) {
  const { bill } = app;
  const at = bill.items.findIndex((item) => item.id === element.dataset.id);
  if (at < 0) return;
  const [item] = bill.items.splice(at, 1);
  closeCrop();
  const height = element.offsetHeight;
  element.animate({ height: [`${height}px`, '0px'], opacity: [1, 0], transform: ['none', 'translateX(-60px)'] }, { duration: calm() ? 0 : 240, easing: 'ease-out' }).finished.then(() => { element.remove(); app.world.ink(); });
  element.style.overflow = 'hidden';
  feel.rustle();
  changed();
  toast(t('Removed {name}', { name: item.name || t('a dish') }), { label: t('Undo'), act: () => {
    bill.items.splice(at, 0, item);
    if (app.bill === bill && section.dataset.mode === 'check' && !section.hidden) { render(); app.world.ink(); }
    app.save();
  } });
}

function renderTail() {
  const { bill } = app;
  const rows = bill.charges.map((charge) => chargeRow(bill, charge, { changed: () => changed(), removed: (gone) => { bill.charges.splice(bill.charges.indexOf(gone), 1); renderTail(); changed(); } }));
  const add = (kind, fields) => () => {
    bill.charges.push(newCharge(kind, fields));
    // Charges are worked out in the order receipts print them.
    const order = ['discount', 'service', 'tax', 'tip', 'rounding'];
    bill.charges.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    renderTail();
    changed();
  };
  const has = (kind) => bill.charges.some((charge) => charge.kind === kind);
  tail.replaceChildren(...rows,
    h('div', { class: 'adders' },
      h('button', { type: 'button', class: 'adders__each', hidden: !bill.items.some(canSeparate), onclick: oneEach }, t('Separate into single lines')),
      !has('service') && h('button', { type: 'button', onclick: add('service', { percent: 10 }) }, t('Add service charge')),
      !has('tax') && h('button', { type: 'button', onclick: add('tax', { percent: bill.currency === 'SGD' ? 9 : 6 }) }, t('Add tax')),
      !has('tip') && h('button', { type: 'button', onclick: add('tip', { percent: 10 }) }, t('Add tip')),
      !has('discount') && h('button', { type: 'button', onclick: add('discount', { price: 0 }) }, t('Add discount'))),
    h('div', { class: 'total' }, sums({ ...bill, charges: [] })));
  showTotal();
}

function oneEach() {
  const { bill } = app;
  const before = [...bill.items];
  if (!separateAll(bill)) return;
  const redraw = () => { render(); changed(); };
  redraw();
  feel.rustle();
  toast(t('Each one now has its own line'), { label: t('Undo'), act: () => {
    bill.items = before;
    if (app.bill === bill && section.dataset.mode === 'check' && !section.hidden) redraw();
    app.save();
  } });
}

function showTotal() {
  const { bill } = app;
  tail.querySelector('.adders__each').hidden = !bill.items.some(canSeparate);
  tail.querySelector('.sum--total span:last-child').textContent = format(billTotal(bill), bill.currency);
}

function changed() {
  showTotal();
  status();
  app.world.ink();
  app.save();
}

function changeCurrency(code) {
  const { bill } = app;
  const factor = 10 ** (CURRENCIES[code].places - CURRENCIES[bill.currency].places);
  const scale = (amount) => (amount === null ? null : Math.round(amount * factor));
  bill.items.forEach((item) => { item.price = scale(item.price); });
  bill.charges.forEach((charge) => { charge.price = scale(charge.price); });
  bill.printed = scale(bill.printed);
  bill.currency = code;
  saveSettings({ currency: code });
  render();
  changed();
}

/* ---------- The photo, for comparing ---------- */

function closeCrop() {
  if (crop) crop.remove();
  crop = null;
}

paper.addEventListener('focusin', (event) => {
  const element = event.target.closest('.edit');
  if (section.dataset.mode !== 'check') return;
  if (crop && element && crop.parentElement === element) return;
  closeCrop();
  const item = element && app.bill.items.find(({ id }) => id === element.dataset.id);
  if (!item?.quads?.length || !app.photo) return;
  crop = cropOf(app.photo, item.quads, 30).canvas;
  crop.className = 'edit__crop';
  crop.setAttribute('role', 'img');
  crop.setAttribute('aria-label', t('This line in the photo'));
  element.append(crop);
  app.world.ink();
});
paper.addEventListener('focusout', (event) => {
  if (event.relatedTarget && event.relatedTarget.closest('.edit') === event.target.closest('.edit')) return;
  if (!crop) return;
  closeCrop();
  app.world.ink();
});

function showPhoto() {
  const view = document.createElement('canvas');
  view.width = app.photo.width;
  view.height = app.photo.height;
  view.getContext('2d').drawImage(app.photo, 0, 0);
  view.className = 'sheet__photo';
  view.setAttribute('role', 'img');
  view.setAttribute('aria-label', t('Photo of the receipt'));
  openSheet(t('Your photo'), view);
}

/* ---------- From photo to paper ---------- */

async function fly() {
  const { bill, photo, world } = app;
  const { scale, left, top } = photoOnScreen(photo);
  const rows = [...list.children];
  const arriving = [];
  const settled = slide(paper, 'translateY(100vh)', { duration: 820 });
  // Row positions are measured where the paper will come to rest.
  paper.getAnimations().forEach((animation) => animation.pause());
  const shift = new DOMMatrix(getComputedStyle(paper).transform).m42;
  const limit = window.innerHeight;
  bill.items.forEach((item, i) => {
    const inputs = rows[i].querySelector('.edit__row');
    const box = inputs.getBoundingClientRect();
    if (!item.quads?.length || box.top - shift > limit || arriving.length > 22) return;
    const piece = cropOf(photo, item.quads, 26);
    const ratio = piece.width / piece.height;
    const width = Math.min(box.width - 66, 26 * ratio);
    const height = width / ratio;
    const to = [box.left + 54, box.top - shift + (box.height - height) / 2];
    const from2 = [left + piece.centre[0] * scale, top + piece.centre[1] * scale];
    Object.assign(piece.canvas.style, { position: 'fixed', zIndex: 15, left: `${to[0]}px`, top: `${to[1]}px`, width: `${width}px`, height: `${height}px`, borderRadius: '4px', boxShadow: '0 4px 14px rgb(16 32 92 / 0.28)', pointerEvents: 'none' });
    inputs.style.opacity = 0;
    arriving.push({ piece, inputs, move: `translate(${from2[0] - to[0] - width / 2}px, ${from2[1] - to[1] - height / 2}px) rotate(${piece.angle}rad) scale(${(piece.width * scale) / width})` });
  });
  paper.getAnimations().forEach((animation) => animation.play());
  fadePhoto();
  await Promise.all(arriving.map(async ({ piece, inputs, move }, i) => {
    const { canvas } = piece;
    document.body.append(canvas);
    const delay = 120 + i * 62;
    // Lifts off first, then arcs over to its row.
    await canvas.animate({
      transform: [move, `${move} scale(1.18)`, 'none'],
      offset: [0, 0.22, 1],
      easing: ['ease-out', 'cubic-bezier(0.3, 0.1, 0.2, 1)', 'linear'],
    }, { duration: 760, delay, fill: 'both' }).finished.catch(() => {});
    feel.tick(0, 0.8);
    if (i % 3 === 0) feel.buzz();
    canvas.animate({ opacity: [1, 0], transform: ['none', 'scale(1.05)'] }, { duration: 260, fill: 'forwards' }).finished.then(() => canvas.remove(), () => canvas.remove());
    inputs.style.opacity = '';
    inputs.animate({ opacity: [0, 1] }, { duration: 240 });
    world.ink();
  }));
  await settled;
  if (section.hidden || app.bill !== bill) return;
  if (mismatch(bill) === 0) { feel.clink(0.4, 0.7); announce(t('Every price was read, and they add up to {amount}', { amount: format(billTotal(bill), bill.currency) })); }
  world.ink();
}

// After a correction halfway through, go straight back to pouring.
next.addEventListener('click', () => app.go(app.bill.people.length > 1 ? 'pour' : 'people'));
