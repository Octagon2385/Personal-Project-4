// The bill: what it holds, and who owes what. No DOM here, so the tests can run it.
import { allocate } from './money.js';

export const DRINKS = [
  { name: 'Lemon tea', colour: '#D9771A' },
  { name: 'Rose syrup', colour: '#EE3F70' },
  { name: 'Lime', colour: '#76B41C' },
  { name: 'Blue pea', colour: '#4450E0' },
  { name: 'Mango', colour: '#FFB000' },
  { name: 'Mint', colour: '#10A78C' },
  { name: 'Grape', colour: '#8A2A86' },
  { name: 'Lychee', colour: '#F59AB5' },
  { name: 'Blue lagoon', colour: '#1599D6' },
  { name: 'Cola', colour: '#5E2A18' },
  { name: 'Watermelon', colour: '#E8402F' },
  { name: 'Taro', colour: '#A07FE0' },
];

export const CHARGE_KINDS = {
  service: 'Service charge',
  tax: 'Tax',
  tip: 'Tip',
  discount: 'Discount',
  rounding: 'Rounding',
};

let counter = 0;
export const newId = () => `${Date.now().toString(36)}${(counter += 1).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function newBill(currency) {
  return { id: newId(), at: Date.now(), merchant: '', currency, items: [], charges: [], people: [], payer: null, note: '', printed: null, step: 'check' };
}

export const newItem = (fields = {}) => ({ id: newId(), name: '', quantity: 1, price: 0, shares: {}, ...fields });
export const newCharge = (kind, fields = {}) => ({ id: newId(), kind, label: CHARGE_KINDS[kind], price: 0, percent: null, ...fields });

// Gives a new person the first drink nobody else has.
export function newPerson(name, people) {
  const taken = new Set(people.map((person) => person.drink));
  const free = DRINKS.findIndex((drink, i) => !taken.has(i));
  return { id: newId(), name, drink: free < 0 ? people.length % DRINKS.length : free, paid: false };
}

const sum = (list) => list.reduce((total, value) => total + value, 0);
const portion = (amount, percent) => Math.sign(amount) * Math.round(Math.abs(amount) * percent / 100);

// A charge given as a percentage covers everything printed above it: the dishes, then any charges before it.
export function chargePrices(bill) {
  let running = sum(bill.items.map((item) => item.price));
  return bill.charges.map((charge) => {
    const price = charge.percent === null ? charge.price : portion(running, charge.percent) * (charge.kind === 'discount' ? -1 : 1);
    running += price;
    return price;
  });
}

export function billTotal(bill) {
  return sum(bill.items.map((item) => item.price)) + sum(chargePrices(bill));
}

// Works out everyone's share. Whatever has not been claimed yet is kept apart in `open`,
// along with its own part of the tax and service, so each person's figure is right at every moment.
export function split(bill) {
  const { people, items } = bill;
  const lines = people.map(() => []);
  const food = people.map(() => 0);
  const exactFood = people.map(() => 0);
  const owed = []; // what rounding has cost each person so far, so it evens out over the bill
  let openFood = 0;
  let openItems = 0;
  items.forEach((item) => {
    const weights = people.map((person) => item.shares[person.id] || 0);
    const sharers = weights.filter(Boolean).length;
    if (!sharers) {
      openFood += item.price;
      if (item.price) openItems += 1;
      return;
    }
    const outOf = sum(weights);
    allocate(item.price, weights, owed).forEach((part, i) => {
      if (!weights[i]) return;
      exactFood[i] += (item.price * weights[i]) / outOf;
      food[i] += part;
      lines[i].push({ item, part, sharers, weight: weights[i], outOf });
    });
  });
  const prices = chargePrices(bill);
  const extras = people.map(() => []);
  let openExtras = 0;
  // With no dishes at all, charges are shared evenly.
  const weights = [...exactFood, openFood];
  const base = sum(weights) ? weights : [...people.map(() => 1), people.length ? 0 : 1];
  bill.charges.forEach((charge, c) => {
    const parts = allocate(prices[c], base, owed);
    parts.forEach((part, i) => {
      if (i === people.length) openExtras += part;
      else if (part) extras[i].push({ charge, part });
    });
  });
  const totals = people.map((person, i) => food[i] + sum(extras[i].map((extra) => extra.part)));
  return {
    people: people.map((person, i) => ({ person, total: totals[i], food: food[i], lines: lines[i], extras: extras[i] })),
    open: openFood + openExtras,
    openItems,
    total: billTotal(bill),
  };
}

// What the receipt says, less what the lines add up to. Zero means every price was read correctly.
export const mismatch = (bill) => (bill.printed === null ? 0 : bill.printed - billTotal(bill));

export function shareEvenly(bill) {
  bill.items.forEach((item) => { item.shares = Object.fromEntries(bill.people.map((person) => [person.id, 1])); });
}

export function removePerson(bill, id) {
  bill.people = bill.people.filter((person) => person.id !== id);
  bill.items.forEach((item) => { delete item.shares[id]; });
  if (bill.payer === id) bill.payer = null;
}

// "3 x satay" becomes three lines, so each can go to someone different.
export function separate(bill, id) {
  const at = bill.items.findIndex((item) => item.id === id);
  const item = bill.items[at];
  if (!item || item.quantity < 2) return [];
  const parts = allocate(item.price, Array(item.quantity).fill(1)).map((price) => newItem({ name: item.name, price, quads: item.quads, shares: { ...item.shares } }));
  bill.items.splice(at, 1, ...parts);
  return parts;
}

// A dish ordered several times can go on a line each. Far more than a table orders is a misreading.
export const canSeparate = (item) => item.quantity > 1 && item.quantity <= 20;

export function separateAll(bill) {
  const many = bill.items.filter(canSeparate);
  many.forEach((item) => separate(bill, item.id));
  return many.length;
}

// Turns what the scanner read into a bill.
export function billFromReceipt(receipt) {
  const bill = newBill(receipt.currency);
  bill.merchant = receipt.merchant;
  bill.printed = receipt.total;
  bill.items = receipt.items.map(({ name, quantity, price, quads }) => newItem({ name, quantity, price, quads }));
  bill.charges = receipt.charges.map(({ kind, label, price, percent, quads }) => newCharge(kind, {
    price,
    // The printed label is often smudged, so use a clean one and keep the printed percentage.
    label: `${/\btake.?a?way|\bpack|\bcorkage/i.test(label) ? label : CHARGE_KINDS[kind]}${percent ? ` ${percent.replace(',', '.')}%` : ''}`,
    quads,
  }));
  return bill;
}
