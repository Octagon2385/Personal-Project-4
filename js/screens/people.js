// Who's at the table. Every name drops a glass on the cloth.
import { t } from '../i18n.js';
import { app } from '../context.js';
import { DRINKS, newPerson, removePerson } from '../bill.js';
import * as feel from '../feel.js';
import { regulars, rememberPeople } from '../store.js';
import { $, announce, drinkOf, h, miniGlass } from '../ui/dom.js';
import { setAction, setTitle } from '../ui/head.js';
import { enter as slide, leave as slideOut, release } from '../ui/move.js';
import { closeSheet, openSheet, setSheetTitle } from '../ui/sheet.js';

const section = $('#people');
const places = $('#places');
const tray = $('.tray--names');
const input = $('#name-input');
const start = $('#start-pouring');
const chips = $('#regulars');

export function enter() {
  section.hidden = false;
  setTitle(t("Who's at the table?"));
  setAction(null);
  release(tray);
  slide(tray, 'translateY(130%)', { delay: 40 });
  places.replaceChildren();
  render();
}

export async function leave(to) {
  input.blur();
  if (section.hidden) return;
  if (to !== 'pour') app.bill?.people.forEach((person) => app.world.remove(person.id));
  await slideOut(tray, 'translateY(130%)');
  section.hidden = true;
}

function glassFor(person) {
  const glass = app.world.glass(person.id, drinkOf(person));
  glass.leaving = false;
  glass.low = true;
  glass.alpha.target = 1;
  glass.straw.target = 1;
  return glass;
}

function render() {
  const { bill, world } = app;
  const { people } = bill;
  places.classList.toggle('many', people.length > 8);
  const old = new Map([...places.children].map((place) => [place.dataset.id, place]));
  const fresh = [];
  people.forEach((person) => {
    let place = old.get(person.id);
    old.delete(person.id);
    if (!place) {
      const seat = h('span', { class: 'seat' }, world.flat && miniGlass());
      place = h('li', { class: 'place', 'data-id': person.id }, h('button', { type: 'button', onclick: () => edit(person) }, seat, h('span', { class: 'place__name' }, person.name)));
      fresh.push([person, place, seat]);
    }
    place.querySelector('.place__name').textContent = person.name;
    place.firstElementChild.setAttribute('aria-label', t('{name}, {drink}. Change', { name: person.name, drink: t(DRINKS[person.drink].name) }));
    places.append(place);
  });
  old.forEach((place) => place.remove());
  fresh.forEach(([person, place, seat], i) => {
    const known = world.tumblers.has(person.id) && !world.tumblers.get(person.id).leaving;
    const glass = glassFor(person);
    glass.level.target = 0.3;
    if (known) { glass.sit(seat, { hop: 500 }); return; }
    glass.sit(seat, { instant: true });
    glass.alpha.jump(1);
    glass.level.jump(0.3);
    glass.straw.jump(1);
    glass.drop(i * 0.09, landed);
    slide(place.querySelector('.place__name'), 'translateY(12px)', { delay: 260 + i * 90, fade: true });
  });
  $('#people-hint').hidden = people.length > 0;
  start.disabled = people.length < 2;
  suggest();
}

// Everything on the table feels a glass land.
function landed(glass) {
  const { world } = app;
  const [x, y] = glass.place();
  feel.clink(glass.level.value, 0.75);
  feel.buzz();
  world.splash(x, glass.surface()[1], glass.colour, { count: 4, speed: 230, spread: 0.6, floor: y });
  world.tumblers.forEach((other) => {
    if (other === glass) return;
    const [ox, oy] = other.place();
    const far = Math.hypot(ox - x, oy - y);
    if (far < 260) other.knock((Math.sign(ox - x) || 1) * (1 - far / 260) * 1.1);
  });
}

function suggest() {
  const { bill } = app;
  const here = new Set(bill.people.map(({ name }) => name.toLowerCase()));
  const known = regulars().filter(({ name }) => !here.has(name.toLowerCase()));
  const list = [];
  const me = ['me', 'saya']; // either language
  if (!me.some((one) => here.has(one)) && !known.some(({ name }) => me.includes(name.toLowerCase()))) list.push({ name: t('Me') });
  list.push(...known.slice(0, 12), { name: t('Guest {n}', { n: bill.people.filter(({ name }) => /^(guest|tetamu) \d+$/i.test(name)).length + 1 }) });
  chips.replaceChildren(...list.map((person) => h('button', { class: 'chip', type: 'button', 'aria-label': t('Add {name}', { name: person.name }), onclick: () => add(person.name, person.drink) }, person.name)));
}

function add(name, drink) {
  const { bill } = app;
  const person = newPerson(name, bill.people);
  if (Number.isInteger(drink) && !bill.people.some((other) => other.drink === drink)) person.drink = drink;
  bill.people.push(person);
  feel.unlock();
  render();
  announce(t('{name} is at the table', { name }));
  app.save();
}

$('#add-name').addEventListener('submit', (event) => {
  event.preventDefault();
  const name = input.value.trim().replace(/\s+/g, ' ');
  if (!name) {
    // Return on an empty line means "that's everyone": the keyboard goes away and the main button comes back.
    if (app.bill.people.length > 1) input.blur(); else input.focus();
    return;
  }
  // "Aina, Ben, Chitra" adds all three.
  name.split(/\s*[,;]\s*/).filter(Boolean).forEach((one) => add(one));
  input.value = '';
  input.focus();
});

start.addEventListener('click', () => {
  rememberPeople(app.bill.people);
  app.chosen = app.bill.people[0].id;
  app.go('pour');
});

/* ---------- Changing one person ---------- */

export function edit(person, done = () => {}) {
  const { bill, world } = app;
  const refresh = () => {
    if (!section.hidden) render();
    const glass = world.tumblers.get(person.id);
    if (glass) { glass.wanted = glassFor(person).wanted; glass.knock(1.6); }
    app.save();
    done();
  };
  const name = h('input', { class: 'field', type: 'text', 'aria-label': t('Name'), maxlength: 40, autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'done', value: person.name });
  name.addEventListener('input', () => { person.name = name.value.trim().replace(/\s+/g, ' ') || person.name; setSheetTitle(person.name); refresh(); });
  name.addEventListener('keydown', (event) => { if (event.key === 'Enter') closeSheet(); });
  const drinks = h('fieldset', { class: 'drinks' }, h('legend', { class: 'unseen' }, t('Drink')), DRINKS.map((drink, i) => {
    const choice = h('input', { type: 'radio', name: 'drink', value: String(i), checked: i === person.drink });
    choice.addEventListener('change', () => { person.drink = i; feel.pour(0.4, 0.3); feel.buzz(); refresh(); });
    const taken = bill.people.some((other) => other !== person && other.drink === i);
    return h('label', { class: 'drink' }, choice, miniGlass(drink.colour, taken ? '0.15' : '0.72'), h('span', {}, t(drink.name)));
  }));
  const gone = h('button', { class: 'pill danger', type: 'button', onclick: () => {
    removePerson(bill, person.id);
    world.remove(person.id);
    closeSheet();
    feel.rustle();
    if (!section.hidden) render();
    app.save();
    done(true);
  } }, t('Remove from this bill'));
  openSheet(person.name, [name, drinks, gone]);
}
