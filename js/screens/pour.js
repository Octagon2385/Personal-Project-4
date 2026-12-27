// Pouring: choose a glass, tap a dish, and its price runs into that glass.
import { t } from '../i18n.js';
import { app } from '../context.js';
import { canSeparate, separate, split } from '../bill.js';
import * as feel from '../feel.js';
import { toColour } from '../glass/world.js';
import { format, plain } from '../money.js';
import { edit } from './people.js';
import { $, announce, bead, drinkOf, h, icon, miniGlass, names } from '../ui/dom.js';
import { setAction, setTitle } from '../ui/head.js';
import { calm, enter as slide, leave as slideOut, release } from '../ui/move.js';
import { billHead, dishName, dishRow, sums } from '../ui/paper.js';
import { roll } from '../ui/roll.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';

const section = $('#bill');
const paper = $('#paper');
const scroll = $('#scroll');
const tray = $('#tray');
const mates = $('#mates');
const tube = $('#bill-tube');
const leftSay = $('#left-say');
const rest = $('#split-rest');
const settleUp = $('#settle-up');

let result = null;      // the latest split
let ends = new Map();   // where each person's colour ends in the tube, easing along
let finished = false;
let levelTimer = 0;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const personById = (id) => app.bill.people.find((person) => person.id === id);
const glassOf = (person) => app.world.tumblers.get(person.id);
const rowOf = (item) => paper.querySelector(`.dish[data-id="${item.id}"]`);
const part = (person) => result.people.find((entry) => entry.person === person);

/* ---------- Coming and going ---------- */

export function enter(from) {
  section.hidden = false;
  section.dataset.mode = 'pour';
  $('#check-tray').hidden = true;
  $('#pour-tray').hidden = false;
  settleUp.hidden = true;
  finished = false;
  [paper, tray].forEach(release);
  setAction('pencil', t('Correct the receipt'), () => app.go('check'));
  scroll.scrollTop = 0;
  // The tube starts as it was, then follows every change.
  ends = new Map();
  build();
  app.world.setPaper(paper);
  if (from !== 'check') { slide(paper, 'translateY(-100vh) rotate(-2deg)', { duration: 820 }); feel.rustle(); }
  slide(tray, 'translateY(130%)', { delay: 60 });
  app.world.onFrame.add(step);
}

// Draws the receipt and the glasses again, without any coming and going.
function build() {
  const { bill } = app;
  if (app.chosen !== 'all' && !personById(app.chosen)) app.chosen = bill.people[0].id;
  result = split(bill);
  paper.replaceChildren(
    billHead(bill), h('div', { class: 'paper__rule' }),
    h('ul', { class: 'dishes' }, bill.items.map((item) => dishRow(bill, item))),
    h('div', { class: 'paper__rule' }), h('div', { class: 'paper__tail' }, sums(bill)));
  bill.items.forEach(drawRow);
  renderMates();
  choose(app.chosen, { quiet: true });
  update({ first: true });
}

export async function leave(to) {
  const { world, bill } = app;
  world.onFrame.delete(step);
  window.clearTimeout(levelTimer);
  if (section.hidden) return;
  bill.people.forEach((person) => {
    const glass = glassOf(person);
    if (!glass) return;
    glass.fade = 1;
    glass.chosen.target = 0;
    // Glasses stay where they are while the tray goes, then fly to their next place.
    if (to === 'settle' || to === 'people') glass.seat = null;
    else world.remove(person.id);
  });
  if (!settleUp.hidden) slideOut(settleUp, 'translateY(200%)');
  const moves = [slideOut(tray, 'translateY(130%)')];
  if (to !== 'check') moves.push(slideOut(paper, 'translateY(-100vh) rotate(-2deg)', { duration: 330 }));
  await Promise.all(moves);
  section.classList.remove('pouring-done');
  if (to !== 'check') { section.hidden = true; world.setPaper(null); }
  settleUp.hidden = true;
  release(settleUp);
}

/* ---------- Glasses on the tray ---------- */

function renderMates() {
  const { bill, world } = app;
  const everyone = h('button', { class: 'mate mate--all', type: 'button', 'data-id': 'all' },
    h('span', { class: 'seat' }, h('span', { class: 'cluster' }, bill.people.slice(0, 3).map((person) => { const drop = bead(person); drop.textContent = ''; return drop; }))),
    h('span', { class: 'mate__name' }, t('Everyone')), h('span', { class: 'mate__part' }, '\u00a0'));
  const add = h('button', { class: 'mate mate--add', type: 'button', 'aria-label': t('Add or change people'), onclick: () => app.go('people') },
    h('span', { class: 'seat' }, icon('plus')), h('span', { class: 'mate__name' }, t('People')), h('span', { class: 'mate__part' }, '\u00a0'));
  mates.replaceChildren(everyone, ...bill.people.map((person) => {
    const seat = h('span', { class: 'seat' }, world.flat && miniGlass());
    const element = h('button', { class: 'mate', type: 'button', 'data-id': person.id }, seat, h('span', { class: 'mate__name' }, person.name), h('span', { class: 'mate__part' }));
    const glass = world.glass(person.id, drinkOf(person));
    const known = !glass.leaving && glass.rect;
    glass.leaving = false;
    glass.low = false;
    glass.alpha.target = 1;
    glass.straw.target = 1;
    window.queueMicrotask(() => glass.sit(seat, known ? { hop: 420 } : { instant: true }));
    return element;
  }), add);
}

function choose(id, { quiet = false } = {}) {
  const { bill } = app;
  app.chosen = id;
  mates.querySelectorAll('.mate:not(.mate--add)').forEach((mate) => mate.setAttribute('aria-pressed', String(mate.dataset.id === id)));
  bill.people.forEach((person) => { const glass = glassOf(person); if (glass) glass.chosen.target = person.id === id ? 1 : 0; });
  if (id === 'all') setTitle(t('Tap what everyone shared'));
  else {
    const [before, after] = t('Tap what {name} had').split('{name}');
    setTitle(before, h('b', {}, personById(id).name), after);
  }
  if (quiet) return;
  const mate = mates.querySelector(`[data-id="${id}"]`);
  mate?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
  const glass = id !== 'all' && glassOf(personById(id));
  if (glass) { glass.knock(1.1); feel.clink(glass.level.value, 0.45); } else feel.drop();
  feel.buzz();
}

// The fullest glass reaches near the rim. Before that, a glass that holds a fair share is about two thirds full.
function levels() {
  const { bill } = app;
  const fair = result.total / Math.max(2, bill.people.length);
  const room = Math.max(fair * 1.5, ...result.people.map(({ total }) => total * 1.1), 1);
  result.people.forEach(({ person, total }) => { const glass = glassOf(person); if (glass) glass.level.target = clamp(total / room, 0, 1); });
}

function step(elapsed) {
  const { bill, world } = app;
  if (!result || !bill) return;
  const state = world.panel(tube);
  const total = Math.max(1, result.total);
  let along = 0;
  const bands = [];
  result.people.forEach(({ person, total: owed }) => {
    along += Math.max(0, owed) / total;
    const now = ends.get(person.id) ?? along;
    const next = calm() ? along : now + (along - now) * Math.min(1, elapsed * 7);
    ends.set(person.id, next);
    if (owed > 0 || next - (bands[bands.length - 1]?.end ?? 0) > 0.004) bands.push({ colour: toColour(drinkOf(person)), end: next });
  });
  state.bands = bands;
  state.fill.target = clamp(along, 0, 1);
  // Glasses fade as they slide under the edge of the tray.
  const box = tray.getBoundingClientRect();
  bill.people.forEach((person) => {
    const glass = glassOf(person);
    if (!glass?.rect) return;
    const away = Math.abs(glass.y.value) > 26 || glass.carried;
    const middle = glass.rect.left + glass.rect.width / 2;
    glass.fade = away ? 1 : clamp((Math.min(middle - box.left, box.right - middle) - 14) / 22, 0, 1);
  });
}

/* ---------- The receipt ---------- */

function drawRow(item) {
  const row = rowOf(item);
  if (!row) return;
  const { bill } = app;
  const sharers = bill.people.filter((person) => item.shares[person.id]);
  const who = row.querySelector('.dish__who');
  const button = row.querySelector('.dish__pour');
  row.classList.toggle('taken', sharers.length > 0);
  who.hidden = !sharers.length;
  const old = new Map([...who.children].map((drop) => [drop.dataset.id, drop]));
  const shown = sharers.length > 3 ? sharers.slice(0, 2) : sharers;
  const drops = shown.map((person) => {
    const key = `${person.id}-${person.drink}`;
    const drop = old.get(key) || bead(person);
    drop.dataset.id = key;
    return drop;
  });
  if (sharers.length > 3) {
    const key = `more-${sharers.length}`;
    drops.push(old.get(key) || h('span', { class: 'bead bead--more', 'data-id': key }, `+${sharers.length - 2}`));
  }
  if (drops.length !== who.children.length || drops.some((drop, i) => who.children[i] !== drop)) who.replaceChildren(...drops);
  who.setAttribute('aria-label', t('{dish}, shared by {names}. Change the shares', { dish: dishName(bill, item), names: names(sharers) }));
  button.setAttribute('aria-label', sharers.length
    ? t('{dish}, {price}. Had by {names}', { dish: dishName(bill, item), price: format(item.price, bill.currency), names: names(sharers) })
    : t('{dish}, {price}. Not taken yet', { dish: dishName(bill, item), price: format(item.price, bill.currency) }));
  const colours = sharers.map(drinkOf);
  if (colours.length) button.style.setProperty('--wash', colours.length > 1 ? colours.join(', ') : `${colours[0]}, ${colours[0]}`);
}

// Where drink leaves a dish. It follows the row while the receipt scrolls.
function spout(row, event) {
  const box = row.getBoundingClientRect();
  const byFinger = event && event.detail > 0;
  const x = byFinger ? clamp(event.clientX - box.left, 24, box.width - 24) : 33;
  const y = byFinger ? clamp(event.clientY - box.top, 8, box.height - 8) : box.height / 2;
  // A dish that is out of sight pours from the edge it is hidden behind.
  return () => {
    const now = row.getBoundingClientRect();
    return [now.left + x, clamp(now.top + y, $('#head').getBoundingClientRect().bottom, tray.getBoundingClientRect().top + 3)];
  };
}

// Shows a change: who joined gets a stream, who left gives theirs back.
function flow(item, before, from, { delay = 0, quiet = false } = {}) {
  const { bill, world } = app;
  const joined = bill.people.filter((person) => item.shares[person.id] && !before[person.id]);
  const left = bill.people.filter((person) => !item.shares[person.id] && before[person.id]);
  const width = clamp(3.2 + Math.sqrt(Math.max(0, item.price) / Math.max(1, result.total)) * 6, 3.5, 7.5);
  joined.forEach((person, i) => { const glass = glassOf(person); if (glass) world.pour(from, glass, { width, delay: delay + i * 0.05 }); });
  left.forEach((person, i) => { const glass = glassOf(person); if (glass) world.pour(from, glass, { width: width * 0.8, back: true, delay: delay + i * 0.05 }); });
  if (quiet) return;
  if (joined.length) feel.pour(glassOf(joined[0])?.level.value ?? 0.3, 0.42, 0.12);
  else if (left.length) feel.drop();
  feel.buzz();
}

function toggle(item, row, event) {
  const { bill, chosen } = app;
  const before = { ...item.shares };
  if (chosen === 'all') {
    const all = bill.people.every((person) => item.shares[person.id]);
    item.shares = all ? {} : Object.fromEntries(bill.people.map((person) => [person.id, item.shares[person.id] || 1]));
  } else if (item.shares[chosen]) delete item.shares[chosen];
  else item.shares[chosen] = 1;
  flow(item, before, spout(row, event));
  drawRow(item);
  update();
  const sharers = bill.people.filter((person) => item.shares[person.id]);
  announce(sharers.length ? `${dishName(bill, item)}: ${names(sharers)}` : t('{dish}: nobody yet', { dish: dishName(bill, item) }));
}

function update({ first = false } = {}) {
  const { bill } = app;
  result = split(bill);
  result.people.forEach(({ person, total }) => {
    const mate = mates.querySelector(`[data-id="${person.id}"]`);
    if (!mate) return;
    roll(mate.querySelector('.mate__part'), plain(total, bill.currency));
    mate.setAttribute('aria-label', `${person.name}, ${format(total, bill.currency)}`);
  });
  window.clearTimeout(levelTimer);
  if (first) levels(); else levelTimer = window.setTimeout(levels, calm() ? 0 : 250);
  const untouched = result.openItems > 0 && !bill.items.some((item) => Object.keys(item.shares).length);
  const done = result.openItems === 0 && bill.items.some((item) => Object.keys(item.shares).length);
  leftSay.textContent = done ? t('All poured') : t('{amount} left', { amount: format(result.open, bill.currency) });
  rest.hidden = done;
  rest.textContent = untouched ? t('Split it all evenly') : t('Split the rest evenly');
  if (done !== finished) {
    finished = done;
    section.classList.toggle('pouring-done', done);
    if (done) {
      settleUp.hidden = false;
      release(settleUp);
      slide(settleUp, 'translateY(130%) scale(0.7)', { delay: first ? 500 : 380, duration: 900 });
      if (!first) { window.setTimeout(() => { if (finished) { feel.chime(); feel.buzz(true); app.world.panel(tube).slosh.speed += 16; } }, 460); announce(t('Everything is poured. You can settle up.')); }
    } else slideOut(settleUp, 'translateY(160%) scale(0.8)').then(() => { if (!finished) { settleUp.hidden = true; } release(settleUp); });
  }
  app.world.ink();
  if (!first) app.save();
}

/* ---------- Taps, long presses and carried glasses ---------- */

let hold = 0;
let held = false;
paper.addEventListener('pointerdown', (event) => {
  const row = event.target.closest('.dish');
  if (section.dataset.mode !== 'pour' || !row) return;
  held = false;
  const [x, y] = [event.clientX, event.clientY];
  const cancel = () => { window.clearTimeout(hold); ['pointermove', 'pointerup', 'pointercancel'].forEach((type) => document.removeEventListener(type, watch)); };
  const watch = (move) => { if (move.type !== 'pointermove' || Math.hypot(move.clientX - x, move.clientY - y) > 9) cancel(); };
  window.clearTimeout(hold);
  hold = window.setTimeout(() => { cancel(); held = true; feel.buzz(true); openDish(app.bill.items.find(({ id }) => id === row.dataset.id)); }, 480);
  ['pointermove', 'pointerup', 'pointercancel'].forEach((type) => document.addEventListener(type, watch));
});
paper.addEventListener('contextmenu', (event) => { if (section.dataset.mode === 'pour') event.preventDefault(); });
paper.addEventListener('click', (event) => {
  if (section.dataset.mode !== 'pour') return;
  if (held) { held = false; return; }
  const row = event.target.closest('.dish');
  const item = row && app.bill.items.find(({ id }) => id === row.dataset.id);
  if (!item) return;
  if (event.target.closest('.dish__who')) openDish(item);
  else toggle(item, row, event);
});

let carry = null;
let justCarried = false;
mates.addEventListener('pointerdown', (event) => {
  justCarried = false;
  const mate = event.target.closest('.mate');
  const person = mate && personById(mate.dataset.id);
  if (!person || !event.isPrimary) return;
  carry = { person, mate, x: event.clientX, y: event.clientY, id: event.pointerId, on: false, row: null };
});
mates.addEventListener('pointermove', (event) => {
  if (!carry || event.pointerId !== carry.id) return;
  const glass = glassOf(carry.person);
  if (!glass) return;
  if (!carry.on) {
    // Up and away picks the glass up. Sideways scrolls the tray.
    if (carry.y - event.clientY < 12) return;
    carry.on = true;
    carry.mate.setPointerCapture(event.pointerId);
    choose(carry.person.id, { quiet: true });
    glass.carried = true;
    glass.clear.target = 1;
    glass.size.target = 1.55;
    [glass.x, glass.y].forEach((spring) => { spring.stiffness = 480; spring.damping = 36; });
    feel.buzz();
  }
  const seat = carry.mate.querySelector('.seat').getBoundingClientRect();
  carry.at = [event.clientX, event.clientY - 34];
  glass.x.target = carry.at[0] - (seat.left + seat.width / 2);
  glass.y.target = carry.at[1] - seat.bottom;
  aim();
});

function aim() {
  if (!carry?.on || !carry.at) return;
  const [x, y] = carry.at;
  const over = document.elementsFromPoint(x, y - 18).find((element) => element.closest?.('.dish'))?.closest('.dish') || null;
  if (over !== carry.row) {
    carry.row?.classList.remove('target');
    carry.row = over;
    if (over) { over.classList.add('target'); over.style.setProperty('--drink', drinkOf(carry.person)); feel.tick(); feel.buzz(); }
  }
  // Near the top or bottom of the receipt, it scrolls along.
  const top = 130;
  const bottom = tray.getBoundingClientRect().top - 30;
  carry.pull = y < top ? (y - top) * 0.12 : y > bottom - 40 && y < bottom + 60 ? (y - bottom + 40) * 0.1 : 0;
  if (carry.pull && !carry.scrolling) { carry.scrolling = true; requestAnimationFrame(pullAlong); }
}
function pullAlong() {
  if (!carry?.on || !carry.pull) { if (carry) carry.scrolling = false; return; }
  scroll.scrollTop += carry.pull;
  carry.scrolling = false;
  aim();
}

function putDown(event) {
  if (!carry || event.pointerId !== carry.id) return;
  const { person, on, row } = carry;
  carry = null;
  if (!on) return;
  justCarried = true;
  const glass = glassOf(person);
  row?.classList.remove('target');
  const item = row && event.type === 'pointerup' && app.bill.items.find(({ id }) => id === row.dataset.id);
  const back = () => {
    glass.carried = false;
    glass.lean.target = 0;
    glass.clear.target = 0;
    glass.size.target = 1;
    glass.x.target = 0;
    glass.y.target = 0;
    [glass.x, glass.y].forEach((spring) => { spring.stiffness = 130; spring.damping = 18; });
  };
  if (item && !item.shares[person.id]) {
    // The glass stands on the dish and soaks it up, then goes home.
    item.shares[person.id] = 1;
    drawRow(item);
    glass.disturb(0, 3);
    feel.pour(glass.level.value, 0.4);
    feel.buzz(true);
    update();
    app.world.splash(glass.place()[0], glass.surface()[1], glass.colour, { count: 7, speed: 260, spread: 0.8, floor: glass.place()[1] });
    window.setTimeout(back, calm() ? 0 : 330);
  } else back();
}
['pointerup', 'pointercancel'].forEach((type) => mates.addEventListener(type, putDown));

mates.addEventListener('click', (event) => {
  if (justCarried) { justCarried = false; return; }
  const mate = event.target.closest('.mate:not(.mate--add)');
  if (!mate) return;
  if (mate.dataset.id === app.chosen && app.chosen !== 'all') openPerson(personById(app.chosen));
  else choose(mate.dataset.id);
});

/* ---------- Sharing out the rest ---------- */

rest.addEventListener('click', () => {
  const { bill } = app;
  const open = bill.items.filter((item) => !Object.keys(item.shares).length);
  const before = JSON.stringify(bill.items.map((item) => item.shares));
  const seen = open.map((item) => [item, rowOf(item)]).filter(([, row]) => row).slice(0, Math.max(2, Math.floor(26 / bill.people.length)));
  open.forEach((item) => { item.shares = Object.fromEntries(bill.people.map((person) => [person.id, 1])); });
  seen.forEach(([item, row], i) => flow(item, {}, spout(row), { delay: i * 0.075, quiet: i > 0 }));
  open.forEach((item, i) => window.setTimeout(() => { if (app.bill === bill) drawRow(item); }, calm() ? 0 : Math.min(i, 12) * 60));
  update();
  toast(open.length === 1 ? t('1 dish split evenly') : t('{n} dishes split evenly', { n: open.length }), { label: t('Undo'), act: () => {
    if (app.bill !== bill) return;
    JSON.parse(before).forEach((shares, i) => { if (bill.items[i]) bill.items[i].shares = shares; });
    bill.items.forEach(drawRow);
    update();
  } });
});

settleUp.addEventListener('click', () => app.go('settle'));

/* ---------- One dish, in detail ---------- */

function openDish(item) {
  const { bill } = app;
  const list = h('div', { class: 'sharers' });
  const parts = new Map();
  const refresh = () => {
    drawRow(item);
    update();
    const weights = bill.people.map((person) => item.shares[person.id] || 0);
    bill.people.forEach((person, i) => {
      const { count, share, less } = parts.get(person.id);
      const line = part(person).lines.find((entry) => entry.item === item);
      count.textContent = String(weights[i]);
      share.textContent = line ? format(line.part, bill.currency) : '';
      less.disabled = !weights[i];
    });
  };
  bill.people.forEach((person) => {
    const change = (by) => () => {
      const before = { ...item.shares };
      const weight = clamp((item.shares[person.id] || 0) + by, 0, 99);
      if (weight) item.shares[person.id] = weight; else delete item.shares[person.id];
      feel.tick();
      feel.buzz();
      refresh();
      flow(item, before, spout(rowOf(item)), { quiet: true });
    };
    const count = h('b', { 'aria-live': 'polite' });
    const share = h('span', { class: 'sharer__part' });
    const less = h('button', { type: 'button', 'aria-label': t('Less for {name}', { name: person.name }), onclick: change(-1) }, icon('minus'));
    const more = h('button', { type: 'button', 'aria-label': t('More for {name}', { name: person.name }), onclick: change(1) }, icon('plus'));
    parts.set(person.id, { count, share, less });
    list.append(h('div', { class: 'sharer' }, bead(person), h('span', { class: 'sharer__name' }, person.name), share, h('div', { class: 'stepper' }, less, count, more)));
  });
  const set = (shares) => () => {
    const before = { ...item.shares };
    item.shares = shares();
    feel.buzz();
    refresh();
    flow(item, before, spout(rowOf(item)), { quiet: true });
  };
  openSheet(`${dishName(bill, item)}, ${format(item.price, bill.currency)}`, [
    h('p', { class: 'sheet__quiet' }, t('Give someone 2 if they had twice as much.')),
    list,
    h('div', { class: 'sheet__row' },
      h('button', { class: 'pill', type: 'button', onclick: set(() => Object.fromEntries(bill.people.map((person) => [person.id, 1]))) }, t('Split evenly')),
      h('button', { class: 'pill', type: 'button', onclick: set(() => ({})) }, t('Nobody'))),
    canSeparate(item) && h('button', { class: 'pill', type: 'button', onclick: () => {
      const { quantity } = item;
      separate(bill, item.id);
      closeSheet();
      build();
      app.save();
      toast(t('Now {n} separate lines', { n: quantity }));
    } }, t('Separate into {n} lines', { n: item.quantity })),
  ].filter(Boolean));
  refresh();
}

/* ---------- One person, in detail ---------- */

function openPerson(person) {
  const { bill } = app;
  const { lines, extras, total } = part(person);
  const line = (label, amount) => h('div', { class: 'sharer', style: { 'grid-template-columns': '1fr auto', 'min-height': '40px' } }, h('span', { style: { 'font-weight': 560 } }, label), h('span', { class: 'sharer__part' }, plain(amount, bill.currency)));
  openSheet(`${person.name}, ${format(total, bill.currency)}`, [
    lines.length ? h('div', {}, lines.map((entry) => line(entry.sharers > 1 ? t('{dish}, {weight} of {total} shares', { dish: dishName(bill, entry.item), weight: entry.weight, total: entry.outOf }) : dishName(bill, entry.item), entry.part)), extras.map((entry) => line(t(entry.charge.label), entry.part)))
      : h('p', {}, t('Nothing in this glass yet. Tap a dish to pour it for {name}.', { name: person.name })),
    h('button', { class: 'pill', type: 'button', onclick: () => edit(person, (gone) => {
      if (section.hidden) return;
      if (gone && bill.people.length < 2) app.go('people'); else build();
    }) }, t('Change name or drink')),
  ]);
}
