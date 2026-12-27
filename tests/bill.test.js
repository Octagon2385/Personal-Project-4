import test from 'node:test';
import assert from 'node:assert/strict';
import { billTotal, chargePrices, mismatch, newBill, newCharge, newItem, newPerson, removePerson, separate, separateAll, shareEvenly, split } from '../js/bill.js';

function dinner() {
  const bill = newBill('MYR');
  ['Aina', 'Ben', 'Chitra'].forEach((name) => bill.people.push(newPerson(name, bill.people)));
  const [a, b, c] = bill.people.map((person) => person.id);
  bill.items = [
    newItem({ name: 'Nasi lemak', price: 1290, shares: { [a]: 1 } }),
    newItem({ name: 'Laksa', price: 1450, shares: { [b]: 1 } }),
    newItem({ name: 'Satay', price: 1800, shares: { [a]: 1, [b]: 1, [c]: 1 } }),
  ];
  bill.charges = [newCharge('service', { percent: 10 }), newCharge('tax', { percent: 6 }), newCharge('rounding', { price: -2 })];
  return { bill, a, b, c };
}
const totalOf = (result) => result.people.reduce((sum, { total }) => sum + total, 0) + result.open;

test('each percentage covers everything above it', () => {
  const { bill } = dinner();
  assert.deepEqual(chargePrices(bill), [454, 300, -2]);
  assert.equal(billTotal(bill), 4540 + 454 + 300 - 2);
});

test('shares add up to the bill, to the sen', () => {
  const { bill } = dinner();
  const result = split(bill);
  assert.equal(result.open, 0);
  assert.equal(totalOf(result), billTotal(bill));
  assert.equal(result.people[2].food, 600);
  assert.ok(result.people[1].total > result.people[0].total && result.people[0].total > result.people[2].total);
});

test('unclaimed dishes keep their own part of the tax', () => {
  const { bill } = dinner();
  bill.items[1].shares = {};
  const result = split(bill);
  assert.equal(result.openItems, 1);
  assert.ok(result.open > 1450);
  assert.equal(result.people[1].total, split(bill).people[1].total);
  assert.equal(totalOf(result), billTotal(bill));
});

test('random bills always add up', () => {
  for (let round = 0; round < 800; round += 1) {
    const bill = newBill('MYR');
    const count = Math.floor(Math.random() * 7);
    for (let i = 0; i < count; i += 1) bill.people.push(newPerson(`P${i}`, bill.people));
    for (let i = 0; i < Math.random() * 14; i += 1) {
      const shares = {};
      bill.people.forEach((person) => { if (Math.random() < 0.4) shares[person.id] = Math.ceil(Math.random() * 3); });
      bill.items.push(newItem({ price: Math.round(Math.random() * 9000), shares }));
    }
    ['discount', 'service', 'tax', 'rounding'].forEach((kind) => {
      if (Math.random() < 0.6) bill.charges.push(newCharge(kind, Math.random() < 0.5 ? { percent: Math.round(Math.random() * 20) } : { price: Math.round((Math.random() - 0.3) * 900) }));
    });
    assert.equal(totalOf(split(bill)), billTotal(bill));
  }
});

test('uneven shares: three slices against one', () => {
  const { bill, a, b } = dinner();
  bill.items = [newItem({ price: 4000, shares: { [a]: 3, [b]: 1 } })];
  bill.charges = [];
  assert.deepEqual(split(bill).people.map(({ total }) => total), [3000, 1000, 0]);
});

test('sharing evenly gives everyone the same, give or take a sen', () => {
  const { bill } = dinner();
  shareEvenly(bill);
  const totals = split(bill).people.map(({ total }) => total);
  assert.ok(Math.max(...totals) - Math.min(...totals) <= bill.items.length + bill.charges.length);
});

test('someone leaving puts their dishes back', () => {
  const { bill, a } = dinner();
  bill.payer = a;
  removePerson(bill, a);
  assert.equal(bill.payer, null);
  assert.equal(split(bill).openItems, 1);
  assert.equal(totalOf(split(bill)), billTotal(bill));
});

test('separating a line keeps its price', () => {
  const { bill } = dinner();
  bill.items = [newItem({ name: 'Teh tarik', quantity: 3, price: 1000, shares: {} })];
  const id = bill.items[0].id;
  assert.equal(separate(bill, id).length, 3);
  assert.deepEqual(bill.items.map((item) => item.price), [334, 333, 333]);
  assert.equal(separate(bill, bill.items[0].id).length, 0);
});

test('every dish with several becomes single lines, and shares stay', () => {
  const { bill, a, b } = dinner();
  bill.items = [
    newItem({ name: 'Teh tarik', quantity: 3, price: 1000, shares: { [a]: 2, [b]: 1 } }),
    newItem({ name: 'Satay', price: 1800 }),
    newItem({ name: 'Misread', quantity: 500, price: 500 }),
  ];
  assert.equal(separateAll(bill), 1);
  assert.deepEqual(bill.items.map((item) => [item.name, item.quantity, item.price]), [['Teh tarik', 1, 334], ['Teh tarik', 1, 333], ['Teh tarik', 1, 333], ['Satay', 1, 1800], ['Misread', 500, 500]]);
  assert.deepEqual(bill.items[2].shares, { [a]: 2, [b]: 1 });
  assert.notEqual(bill.items[0].shares, bill.items[1].shares);
});

test('the check against the printed total', () => {
  const { bill } = dinner();
  assert.equal(mismatch(bill), 0);
  bill.printed = 5292;
  assert.equal(mismatch(bill), 0);
  bill.printed = 5392;
  assert.equal(mismatch(bill), 100);
});

test('drinks are handed out without repeats', () => {
  const people = [];
  for (let i = 0; i < 12; i += 1) people.push(newPerson(`P${i}`, people));
  assert.equal(new Set(people.map((person) => person.drink)).size, 12);
  assert.ok(newPerson('One more', people).drink < 12);
});

test('an even split of a long receipt differs by one sen at most', () => {
  const { bill } = dinner();
  bill.items = [1690, 1450, 1390, 500, 1800, 1200, 700, 450, 380, 890].map((price) => newItem({ price }));
  bill.charges = [newCharge('service', { price: 1045 }), newCharge('tax', { price: 690 })];
  shareEvenly(bill);
  const result = split(bill);
  assert.deepEqual(result.people.map(({ total }) => total), [4062, 4062, 4061]);
  result.people.forEach(({ total, lines, extras }) => assert.equal(total, [...lines, ...extras].reduce((all, { part }) => all + part, 0)));
});

test('even splits of random bills never differ by more than one sen', () => {
  for (let round = 0; round < 3000; round += 1) {
    const bill = newBill('MYR');
    const count = 2 + Math.floor(Math.random() * 8);
    for (let i = 0; i < count; i += 1) bill.people.push(newPerson(`P${i}`, bill.people));
    for (let i = 0; i <= Math.random() * 20; i += 1) bill.items.push(newItem({ price: Math.round(Math.random() * 9000) }));
    bill.charges = [newCharge('discount', { percent: Math.round(Math.random() * 20) }), newCharge('service', { percent: 10 }), newCharge('rounding', { price: -2 })];
    shareEvenly(bill);
    const totals = split(bill).people.map(({ total }) => total);
    assert.ok(Math.max(...totals) - Math.min(...totals) <= 1, `${totals}`);
    assert.equal(totals.reduce((all, total) => all + total, 0), billTotal(bill));
  }
});
