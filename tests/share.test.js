import test from 'node:test';
import assert from 'node:assert/strict';
import { newBill, newCharge, newItem, newPerson, split } from '../js/bill.js';
import { message, pack, unpack } from '../js/share.js';

function dinner() {
  const bill = newBill('MYR');
  ['Aina', '李明'].forEach((name) => bill.people.push(newPerson(name, bill.people)));
  const [a, b] = bill.people.map((person) => person.id);
  bill.merchant = 'Kedai Kopi';
  bill.items = [newItem({ name: 'Laksa', price: 1450, shares: { [a]: 1 } }), newItem({ name: 'Teh tarik', quantity: 3, price: 1050, shares: { [a]: 2, [b]: 1 } })];
  bill.charges = [newCharge('service', { percent: 10 }), newCharge('rounding', { price: -1 })];
  bill.payer = b;
  bill.note = 'DuitNow 012';
  return bill;
}
const plainLink = (value) => `j${Buffer.from(JSON.stringify(value)).toString('base64url')}`;

test('a link carries the whole bill', async () => {
  const bill = dinner();
  const code = await pack(bill);
  assert.match(code, /^[zj][\w-]+$/);
  const opened = await unpack(code);
  assert.equal(opened.people[1].name, '李明');
  assert.equal(opened.payer, 'p1');
  assert.deepEqual(split(opened).people.map(({ total }) => total), split(bill).people.map(({ total }) => total));
  assert.equal(message(opened), message(bill));
});

test('broken links are refused', async () => {
  const code = await pack(dinner());
  for (const bad of ['', 'z', 'j', 'z!!!', 'zAAAA', code.slice(0, code.length / 2), plainLink(null), plainLink({}), plainLink([99]), plainLink([1, 0, '', 'XYZ', [], [], [], 0, ''])]) {
    await assert.rejects(() => unpack(bad), undefined, `opened ${bad.slice(0, 20)}`);
  }
});

test('odd values in a link are made safe', async () => {
  const opened = await unpack(plainLink([1, 'soon', { a: 1 }, 'MYR', [[7, -4, 1e300, [1, 'x', -5, 1]], null, ['Tea', 1, 100, [1]]], [[99, null, 1.5, 900], null], [['x'.repeat(500), 999, 1], null], 57, []]));
  assert.equal(opened.merchant, '');
  assert.equal(opened.people.length, 2);
  assert.equal(opened.people[0].name.length, 60);
  assert.equal(opened.payer, null);
  const { people, total } = split(opened);
  assert.ok(Number.isSafeInteger(total));
  people.forEach((entry) => assert.ok(Number.isSafeInteger(entry.total)));
});

test('a currency named after a built-in is refused', async () => {
  for (const name of ['constructor', '__proto__', 'toString']) await assert.rejects(() => unpack(plainLink([1, 0, '', name, [], [], [], 0, ''])));
});

test('a link that unpacks to something huge is refused', async () => {
  const squeezed = await new Response(new Blob([new Uint8Array(5e6)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
  await assert.rejects(() => unpack(`z${Buffer.from(squeezed).toString('base64url')}`), /too long/);
});
