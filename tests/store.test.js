import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of the phone's storage for the store to run here.
const local = new Map();
const photos = new Map();
let persistAsked = 0;

globalThis.localStorage = {
  getItem: (key) => local.get(key) ?? null,
  setItem: (key, value) => { local.set(key, String(value)); },
};
globalThis.indexedDB = {
  open() {
    const request = {};
    queueMicrotask(() => {
      request.result = {
        close() {},
        transaction() {
          const change = { objectStore: () => ({ delete: (id) => { photos.delete(id); }, clear: () => { photos.clear(); } }) };
          queueMicrotask(() => change.oncomplete());
          return change;
        },
      };
      request.onsuccess();
    });
    return request;
  },
};
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { language: 'en-MY', storage: { persist: async () => { persistAsked += 1; return true; } } },
});

const { saveBill, bills } = await import('../js/store.js');

const bill = (id, items = [{ name: 'Teh', price: 250 }]) => ({ id, currency: 'MYR', items, people: [] });
const settled = () => new Promise((resolve) => { setImmediate(resolve); });

test('an empty bill does not ask the phone to keep anything', () => {
  saveBill(bill('empty', []));
  assert.equal(persistAsked, 0);
});

test('saving bills asks the phone, once, to keep them', () => {
  saveBill(bill('a'));
  saveBill(bill('b'));
  assert.equal(persistAsked, 1);
});

test('the photo of a bill that drops off the list is deleted', async () => {
  local.clear();
  for (let i = 1; i <= 30; i += 1) {
    photos.set(`bill-${i}`, 'photo');
    saveBill(bill(`bill-${i}`));
  }
  await settled();
  assert.equal(photos.size, 30);

  photos.set('bill-31', 'photo');
  saveBill(bill('bill-31'));
  await settled();

  assert.equal(bills().length, 30);
  assert.equal(photos.has('bill-1'), false);
  assert.equal(photos.size, 30);
});

test('no photo is deleted when the new list cannot be saved', async () => {
  const { setItem } = globalThis.localStorage;
  globalThis.localStorage.setItem = () => { throw new Error('full'); };
  saveBill(bill('bill-32'));
  globalThis.localStorage.setItem = setItem;
  await settled();
  assert.equal(photos.has('bill-2'), true);
});
