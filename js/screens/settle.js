// Everyone's share. The glasses clink, then each stands on a slip that says what its owner had.
import { t } from '../i18n.js';
import { app } from '../context.js';
import { split } from '../bill.js';
import * as feel from '../feel.js';
import { format, plain } from '../money.js';
import { qr } from '../qr.js';
import { linkTo, message } from '../share.js';
import { saveSettings, settings } from '../store.js';
import { $, announce, drinkOf, h, icon, miniGlass, s } from '../ui/dom.js';
import { setAction, setTitle } from '../ui/head.js';
import { calm, enter as slide, leave as slideOut, release, wait } from '../ui/move.js';
import { dateOf, dishName } from '../ui/paper.js';
import { openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';

const section = $('#settle');
const slips = $('#slips');
const tray = $('#settle-tray');
const say = $('#settle-say');
let result = null;
let turn = 0;
let mine = null; // in a guest's link: the person they said they are

const payer = () => app.bill.people.find((person) => person.id === app.bill.payer);

export async function enter(from) {
  const { bill, world, guest } = app;
  turn += 1;
  const now = turn;
  section.hidden = false;
  result = split(bill);
  mine = null;
  release(tray);
  slips.replaceChildren();
  say.textContent = '';
  tray.style.visibility = 'hidden';
  setAction(null);
  $('#settle-scroll').scrollTop = 0;
  if (from === 'pour' && bill.people.length > 1 && !calm() && !world.flat) {
    setTitle(t('Cheers'));
    await cheers();
    if (now !== turn) return;
  }
  setTitle(guest ? bill.merchant || t('Our meal') : t("Everyone's share"));
  tray.style.visibility = '';
  render();
  renderTray();
  slide(tray, 'translateY(130%)');
  world.setPaper(slips, { shadow: 0 });
  if (guest && from === null) { feel.rustle(); }
  announce(result.people.map(({ person, total }) => `${person.name}: ${format(total, bill.currency)}`).join('. '));
}

export async function leave(to) {
  turn += 1;
  document.querySelectorAll('.ring-seat').forEach((seat) => seat.remove());
  if (section.hidden) return;
  app.bill?.people.forEach((person) => {
    const glass = app.world.tumblers.get(person.id);
    if (!glass) return;
    glass.low = false;
    if (to === 'pour' || to === 'people') glass.seat = null; else app.world.remove(person.id);
  });
  await Promise.all([slideOut(tray, 'translateY(130%)'), ...[...slips.children].map((slip, i) => slideOut(slip, 'translateY(60px)', { delay: Math.min(i, 6) * 20 }))]);
  section.hidden = true;
  app.world.setPaper(null);
}

/* ---------- Cheers ---------- */

async function cheers() {
  const { bill, world } = app;
  const count = bill.people.length;
  const wide = count > 8 ? 40 : count > 4 ? 50 : 62;
  const reach = Math.min(window.innerWidth * 0.33, 58 + count * 11);
  const [cx, cy] = [window.innerWidth / 2, window.innerHeight * 0.45];
  const seats = bill.people.map((person, i) => {
    const angle = count === 2 ? i * Math.PI + Math.PI : -Math.PI / 2 + (i / count) * Math.PI * 2;
    const x = Math.cos(angle) * reach;
    const y = Math.sin(angle) * reach * 0.62;
    const seat = h('span', { class: 'seat ring-seat', style: { position: 'fixed', left: `${cx + x - wide / 2}px`, top: `${cy + y - wide * 0.7}px`, width: `${wide}px`, height: `${wide * 1.4}px` } });
    document.body.append(seat);
    const glass = world.tumblers.get(person.id);
    if (glass) glass.sit(seat, { hop: 520 + Math.random() * 160 });
    return { seat, glass, x, y };
  });
  await wait(700);
  const near = 1 - (wide * 0.62) / reach;
  seats.forEach(({ glass, x, y }) => {
    if (!glass) return;
    glass.x.target = -x * near;
    glass.y.target = -y * near * 0.8 - 14;
    glass.lean.target = (-x / reach) * 0.3;
    [glass.x, glass.y].forEach((spring) => { spring.stiffness = 330; });
  });
  world.wake(2);
  await wait(165);
  seats.forEach(({ glass, x }, i) => {
    if (!glass) return;
    feel.clink(glass.level.value, 0.85, i * 0.028);
    glass.knock((x < 0 ? 1 : -1) * 2.4);
    world.splash(cx + x * 0.2, cy - wide * 0.55, glass.colour, { count: Math.max(3, Math.round(26 / count)), speed: 430, spread: 1.1 });
  });
  feel.buzz(true);
  await wait(230);
  seats.forEach(({ glass }) => {
    if (!glass) return;
    glass.x.target = 0;
    glass.y.target = 0;
    glass.lean.target = 0;
    [glass.x, glass.y].forEach((spring) => { spring.stiffness = 130; });
  });
  await wait(430);
  seats.forEach(({ glass }) => { if (glass) glass.seat = null; });
  window.setTimeout(() => seats.forEach(({ seat }) => seat.remove()), 50);
}

/* ---------- Slips ---------- */

function had(entry) {
  const { bill } = app;
  if (!entry.lines.length) return t('Nothing yet');
  const own = entry.lines.filter(({ sharers }) => sharers < 2).map(({ item }) => dishName(bill, item));
  const shared = entry.lines.filter(({ sharers }) => sharers > 1).map(({ item }) => dishName(bill, item));
  if (shared.length === 1) own.push(t('a share of {dish}', { dish: shared[0] }));
  if (shared.length > 1) own.push(t('a share of {n} dishes', { n: shared.length }));
  const text = own.join(', ');
  return text[0].toUpperCase() + text.slice(1);
}

function stateOf(person) {
  const { bill } = app;
  const boss = payer();
  if (person === boss) {
    const owed = result.people.filter(({ person: other }) => other !== boss && !other.paid).reduce((sum, { total }) => sum + total, 0);
    return owed > 0 ? t('Gets back {amount}', { amount: plain(owed, bill.currency) }) : t('All paid back');
  }
  return person.paid ? t('Paid') : '';
}

function render() {
  const { bill, world, guest } = app;
  const boss = payer();
  say.textContent = guest ? boss
    ? t('{date}. {name} paid {amount}.', { date: dateOf(bill), name: boss.name, amount: format(result.total, bill.currency) })
    : t('{date}. The bill came to {amount}.', { date: dateOf(bill), amount: format(result.total, bill.currency) }) : '';
  const most = Math.max(...result.people.map(({ total }) => total), 1);
  slips.replaceChildren(...result.people.map((entry) => slip(entry)));
  result.people.forEach(({ person, total }, i) => {
    const seat = slips.children[i].querySelector('.seat');
    const glass = world.glass(person.id, drinkOf(person));
    const known = glass.rect && !glass.leaving;
    glass.leaving = false;
    glass.low = true;
    glass.fade = 1;
    glass.alpha.target = 1;
    glass.straw.target = 1;
    glass.level.target = person.paid ? 0 : Math.min(0.92, (total / most) * 0.86);
    slide(slips.children[i], 'translateY(70vh) rotate(2deg)', { delay: i * 55, duration: 800 });
    if (known) window.setTimeout(() => { if (seat.isConnected) glass.sit(seat, { hop: 380 }); }, 90 + i * 60);
    else { glass.sit(seat, { instant: true }); glass.level.jump(glass.level.target); }
  });
  world.ink();
  window.setTimeout(() => world.ink(), 900 + result.people.length * 55);
}

function slip(entry) {
  const { bill, world } = app;
  const { person, total, lines, extras } = entry;
  const line = (label, amount, extra = '') => h('li', { class: extra }, h('span', { 'data-ink': true }, label), h('span', { 'data-ink': true }, plain(amount, bill.currency)));
  const state = h('span', { class: 'slip__state', 'data-ink': true }, stateOf(person));
  const open = h('button', { class: 'slip__open', type: 'button', 'aria-expanded': 'false', 'aria-label': `${person.name}, ${format(total, bill.currency)}. ${stateOf(person)}` },
    h('span', { class: 'seat' }, world.flat && miniGlass()),
    h('span', {}, h('span', { class: 'slip__name', 'data-ink': true }, person.name), h('span', { class: 'slip__had', 'data-ink': true }, had(entry))),
    h('span', { class: 'slip__part' }, h('span', { 'data-ink': true }, format(total, bill.currency)), state));
  const pay = h('button', { type: 'button', onclick: () => markPaid(person, element) }, person.paid ? t('Not paid yet') : t('Mark as paid'));
  const more = h('div', { class: 'slip__more', hidden: true },
    h('ul', { class: 'slip__lines' },
      lines.map(({ item, part, sharers, weight, outOf }) => line(sharers > 1 ? t('{dish}, {weight} of {total}', { dish: dishName(bill, item), weight, total: outOf }) : dishName(bill, item), part)),
      extras.map(({ charge, part }) => line(t(charge.label), part, 'extra'))),
    !app.guest && h('div', { class: 'slip__do' }, person.id !== bill.payer && pay));
  const element = h('li', { class: 'slip', 'data-paper': 'card', 'data-id': person.id }, open, more);
  open.addEventListener('click', () => { unfold(element, more, open); if (app.guest) pick(person); });
  return element;
}

function unfold(element, more, open) {
  const showing = more.hidden;
  const from = element.offsetHeight;
  more.hidden = false;
  const full = element.offsetHeight;
  if (!showing) more.hidden = true;
  const to = showing ? full : element.offsetHeight;
  if (!showing) more.hidden = false;
  open.setAttribute('aria-expanded', String(showing));
  element.style.overflow = 'hidden';
  feel.tick();
  // The glasses show the paper behind them from a copy, so the copy is remade every frame while slips move.
  // A copy even a few frames old makes the glasses flicker.
  const redraw = () => app.world.ink();
  app.world.onFrame.add(redraw);
  const settled = () => { app.world.onFrame.delete(redraw); app.world.ink(); };
  element.animate({ height: [`${from}px`, `${to}px`] }, { duration: calm() ? 0 : 380, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }).finished.then(() => {
    more.hidden = !showing;
    element.style.overflow = '';
    settled();
  }, settled);
  if (showing && !calm()) window.setTimeout(() => element.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 120);
}

// Paying empties the glass through the straw.
function markPaid(person, element) {
  const { bill, world } = app;
  person.paid = !person.paid;
  const glass = world.tumblers.get(person.id);
  const entry = result.people.find((one) => one.person === person);
  const most = Math.max(...result.people.map(({ total }) => total), 1);
  if (glass) {
    glass.level.target = person.paid ? 0 : Math.min(0.92, (entry.total / most) * 0.86);
    glass.knock(person.paid ? -1 : 1);
  }
  if (person.paid) feel.pour(0.1, 0.7); else feel.pour(0.5, 0.4);
  feel.buzz(true);
  refresh();
  const more = element.querySelector('.slip__more');
  if (person.paid && !more.hidden) unfold(element, more, element.querySelector('.slip__open'));
  const others = bill.people.filter(({ id }) => id !== bill.payer);
  if (person.paid && others.every((other) => other.paid)) {
    window.setTimeout(() => {
      feel.chime();
      feel.buzz(true);
      bill.people.forEach((one) => { const cup = world.tumblers.get(one.id); if (cup) { const [x, y, , height] = cup.place(); world.splash(x, y - height, cup.colour, { count: 9, speed: 420 }); cup.knock(2); } });
      toast(t('Everyone has paid'));
    }, 700);
  }
  app.save();
}

function refresh() {
  [...slips.children].forEach((element) => {
    const { person, total } = result.people.find((entry) => entry.person.id === element.dataset.id);
    element.querySelector('.slip__state').textContent = stateOf(person);
    element.querySelector('.slip__open').setAttribute('aria-label', `${person.name}, ${format(total, app.bill.currency)}. ${stateOf(person)}`);
    const pay = element.querySelector('.slip__do button');
    if (pay) pay.textContent = person.paid ? t('Not paid yet') : t('Mark as paid');
  });
  app.world.ink();
}

/* ---------- Back to the start ---------- */

function goHome() {
  const { guest } = app;
  app.guest = false;
  app.go('home', { replace: guest });
  if (guest) app.bill = null; // someone else's bill is not kept on this phone
}

const homeButton = () => h('button', { class: 'link', type: 'button', onclick: goHome }, t('Back to main screen'));

/* ---------- Who paid, and telling everyone ---------- */

function renderTray() {
  const { bill, guest } = app;
  if (guest) { renderGuestTray(); return; }
  const who = h('select', { class: 'field', id: 'who-paid' }, h('option', { value: '' }, t('Choose a person')), bill.people.map((person) => h('option', { value: person.id, selected: person.id === bill.payer }, person.name)));
  const note = h('input', { class: 'field', id: 'pay-note', type: 'text', maxlength: 120, autocomplete: 'off', placeholder: t('Bank or phone number'), value: bill.note || settings.note });
  const label = h('label', { for: 'pay-note' }, t('Pay by'));
  const noteRow = [label, note];
  const showNote = () => noteRow.forEach((part) => { part.hidden = !bill.payer; });
  if (!bill.note && settings.note) bill.note = settings.note;
  who.addEventListener('change', () => {
    bill.payer = who.value || null;
    const boss = payer();
    if (boss) { boss.paid = false; const glass = app.world.tumblers.get(boss.id); if (glass) { glass.knock(2.4); feel.clink(glass.level.value); } }
    feel.buzz();
    showNote();
    // Slips change shape when the payer changes, so they are made again.
    slips.replaceChildren(...result.people.map((entry) => slip(entry)));
    result.people.forEach(({ person }, i) => app.world.tumblers.get(person.id)?.sit(slips.children[i].querySelector('.seat')));
    app.world.ink();
    app.save();
  });
  note.addEventListener('input', () => { bill.note = note.value.trim(); app.save(); });
  note.addEventListener('change', () => saveSettings({ note: bill.note }));
  showNote();
  tray.replaceChildren(
    h('div', { class: 'payer' }, h('label', { for: 'who-paid' }, t('Who paid?')), who, ...noteRow),
    h('button', { class: 'cta', 'data-glass': 'button', type: 'button', onclick: share }, icon('share'), h('span', {}, t('Share with everyone'))),
    homeButton());
}

async function share() {
  const { bill } = app;
  const link = await linkTo(bill);
  const text = message(bill);
  const grid = link.length < 1300 ? qr(link) : null;
  let code = null;
  if (grid) {
    const cells = grid.flatMap((line, y) => {
      const runs = [];
      for (let x = 0; x < line.length; x += 1) {
        if (!line[x]) continue;
        let end = x;
        while (line[end + 1]) end += 1;
        runs.push(`M${x} ${y}h${end - x + 1}v1h-${end - x + 1}z`);
        x = end;
      }
      return runs;
    });
    code = h('div', { class: 'code' }, s('svg', { viewBox: `0 0 ${grid.length} ${grid.length}`, 'shape-rendering': 'crispEdges', role: 'img', 'aria-label': t('QR code with the link to this bill') }, s('path', { d: cells.join(''), fill: '#10183a' })));
  }
  const copy = h('button', { class: 'pill', type: 'button', onclick: async () => {
    try {
      await navigator.clipboard.writeText(`${text}\n\n${link}`);
      copy.replaceChildren(icon('check'), h('span', {}, t('Copied')));
      feel.buzz();
      window.setTimeout(() => copy.replaceChildren(icon('copy'), h('span', {}, t('Copy the message'))), 1800);
    } catch { toast(t('The phone did not allow copying. Hold the link in the address bar instead.')); }
  } }, icon('copy'), h('span', {}, t('Copy the message')));
  openSheet(t('Share with everyone'), [
    code,
    h('p', { class: 'sheet__quiet' }, code ? t('Anyone who scans this sees their own share. The bill travels inside the link, so nothing is uploaded.') : t('The bill travels inside the link, so nothing is uploaded.')),
    navigator.share && h('button', { class: 'cta', type: 'button', onclick: () => navigator.share({ title: bill.merchant || t('Our meal'), text, url: link }).catch(() => {}) }, icon('share'), h('span', {}, t('Send a message'))),
    copy,
  ].filter(Boolean));
}

/* ---------- Someone who opened the link ---------- */

function pick(person) {
  if (mine === person) return;
  mine = person;
  app.bill.people.forEach((other) => { const glass = app.world.tumblers.get(other.id); if (glass) glass.chosen.target = other === person ? 1 : 0; });
  const glass = app.world.tumblers.get(person.id);
  if (glass) { glass.knock(1.8); feel.clink(glass.level.value); }
  feel.buzz();
  renderGuestTray();
}

function renderGuestTray() {
  const { bill } = app;
  const boss = payer();
  const entry = mine && result.people.find(({ person }) => person === mine);
  if (!entry) { tray.replaceChildren(h('p', { class: 'say' }, t('Tap your glass to see what you had.')), homeButton()); return; }
  const amount = format(entry.total, bill.currency);
  const settled = mine === boss || mine.paid;
  const copy = bill.note && !settled && h('button', { class: 'pill', 'data-glass': 'button', type: 'button', onclick: async () => {
    try { await navigator.clipboard.writeText(bill.note); toast(t('Copied')); feel.buzz(); } catch { /* the note can still be selected by hand */ }
  } }, icon('copy'), h('span', {}, t('Copy payment details')));
  tray.replaceChildren(...[
    h('div', { class: 'owe', role: 'status' },
      h('b', {}, mine === boss ? t('You paid the bill') : mine.paid ? t('You have paid') : boss ? t('Pay {name} {amount}', { name: boss.name, amount }) : t('Your share is {amount}', { amount })),
      bill.note && !settled && h('p', {}, bill.note)),
    copy,
    homeButton()].filter(Boolean));
}
