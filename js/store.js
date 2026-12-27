// Keeps bills and settings on this phone. Everything still works if storage is full or blocked.
import { CURRENCIES, homeCurrency } from './money.js';

const PREFIX = 'clink:';
const KEPT = 30;

function get(key, fallback) {
  try {
    const text = localStorage.getItem(PREFIX + key);
    return text === null ? fallback : JSON.parse(text);
  } catch {
    return fallback;
  }
}

function set(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/* ---------- Settings ---------- */

const DEFAULTS = { sound: true, light: 'auto', tilt: false, currency: null, note: '', language: null };

export const settings = { ...DEFAULTS, ...get('settings', {}) };
if (!CURRENCIES[settings.currency]) settings.currency = homeCurrency();

export function saveSettings(changes) {
  Object.assign(settings, changes);
  set('settings', settings);
}

/* ---------- Bills ---------- */

export const bills = () => get('bills', []).filter((bill) => bill && CURRENCIES[bill.currency] && Array.isArray(bill.items) && Array.isArray(bill.people));

export function saveBill(bill) {
  if (!bill.items.some((item) => item.price || item.name)) return;
  const list = [bill, ...bills().filter(({ id }) => id !== bill.id)];
  if (!set('bills', list.slice(0, KEPT))) return;
  list.slice(KEPT).forEach(({ id }) => deletePhoto(id));
  keepStorage();
}

export function removeBill(id) {
  set('bills', bills().filter((bill) => bill.id !== id));
  deletePhoto(id);
}

export function clearBills() {
  set('bills', []);
  photos('readwrite', (store) => store.clear());
}

let asked = false;

// Asks the phone not to clear what is saved here when it runs low on space.
function keepStorage() {
  if (asked) return;
  asked = true;
  globalThis.navigator?.storage?.persist?.().catch(() => {});
}

/* ---------- People you eat with ---------- */

export const regulars = () => get('people', []);

// The names used most, and most recently, come first.
export function rememberPeople(people) {
  const known = regulars();
  people.forEach(({ name, drink }) => {
    if (/^(guest|person|tetamu) \d+$/i.test(name)) return;
    const found = known.find((person) => person.name.toLowerCase() === name.toLowerCase());
    if (found) Object.assign(found, { drink, times: found.times + 1, at: Date.now() });
    else known.push({ name, drink, times: 1, at: Date.now() });
  });
  known.sort((a, b) => b.times - a.times || b.at - a.at);
  set('people', known.slice(0, 24));
}

/* ---------- Photos, which are too big for the place above ---------- */

function photos(mode, use) {
  return new Promise((resolve) => {
    let request;
    try { request = indexedDB.open('clink', 1); } catch { resolve(null); return; }
    request.onupgradeneeded = () => request.result.createObjectStore('photos');
    request.onerror = () => resolve(null);
    request.onsuccess = () => {
      const database = request.result;
      const change = database.transaction('photos', mode);
      const answer = use(change.objectStore('photos'));
      change.oncomplete = () => { database.close(); resolve(answer?.result ?? null); };
      change.onerror = () => { database.close(); resolve(null); };
    };
  });
}

const deletePhoto = (id) => photos('readwrite', (store) => store.delete(id));

export async function savePhoto(id, canvas) {
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.72); });
  if (!blob) return;
  // Safari cannot always store a Blob, so the bytes go in instead.
  const bytes = await blob.arrayBuffer();
  await photos('readwrite', (store) => store.put(bytes, id));
}

export async function loadPhoto(id) {
  const bytes = await photos('readonly', (store) => store.get(id));
  return bytes ? new Blob([bytes], { type: 'image/jpeg' }) : null;
}
