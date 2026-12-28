// Tells the dishes on a receipt from everything else, in every way that might make sense.

import { isName } from './facts.js';
import { GROUP } from './words.js';

export const CHARGES = new Set(['service', 'tax', 'rounding', 'tip', 'discount']);
export const add = (list) => list.reduce((sum, entry) => sum + entry.price, 0);
export const isRounding = (price, places) => Math.abs(price) < (places ? 100 : 1000);
export const isDish = (row) => row.price > 0 && (row.kind === 'line' || row.kind === 'discount');

export function toCharge(row, kind = row.kind) {
  const price = kind === 'discount' ? -Math.abs(row.price) : row.price;
  return { kind, label: row.name, price, percent: row.percent, quads: row.quads, row };
}

const toItem = (row) => ({ name: row.name, quantity: row.quantity, price: row.price, units: row.units, quads: [...row.quads], confidence: row.confidence, y: row.y });

// "2 x 5.00" on a line of its own describes the dish above it or the one below. The one it multiplies up to wins.
function countLines(rows, from, to) {
  const found = [];
  const priced = (row) => Boolean(row) && row.kind === 'line' && row.letters > 1 && row.price > 0;
  const near = (a, b) => Math.abs(a - b) <= a * 0.002;
  for (let i = from; i < to; i += 1) {
    const { kind, letters, quantity, price, units } = rows[i];
    if (kind !== 'line' || letters > 1 || !(price > 0) || units.length) continue;
    const digits = String(price);
    // "1  31.000" can also be read as 131.000.
    const readings = quantity ? [[quantity, price]] : [1, 2].map((cut) => [Number(digits.slice(0, cut)), Number(digits.slice(cut))]).filter(([, unit]) => unit >= 100);
    // "2 The Drifter  28.00", then "@ 14.00".
    const fits = (at) => at >= from && at < to && priced(rows[at]) && (readings.find(([count, unit]) => near(rows[at].price, count * unit))
      || (!quantity && rows[at].quantity > 1 && near(rows[at].price, rows[at].quantity * price) && [rows[at].quantity, price]));
    const [up, down] = [fits(i - 1), fits(i + 1)];
    if (quantity || up || down) found.push({ i, up, down, reading: up || down || readings[0] });
  }
  const up = found.filter((line) => line.up && !line.down).length;
  const down = found.filter((line) => line.down && !line.up).length;
  const owners = new Map();
  if (!found.some((line) => line.up || line.down)) return owners;
  for (const line of found) {
    const above = line.up === line.down ? up >= down : line.up;
    const at = above ? line.i - 1 : line.i + 1;
    if (at >= from && at < to && priced(rows[at]) && !owners.has(at)) owners.set(at, { at: line.i, quantity: line.reading[0], units: [line.reading[1]] });
  }
  return owners;
}

// Reads rows[from..to) as dishes. `below` says the name sits under its price instead of above it.
export function readDishes(rows, from, to, below, skip, places) {
  const items = [];
  const charges = [];
  const used = new Set(skip);
  const counts = countLines(rows, from, to);
  counts.forEach(({ at }) => used.add(at));
  for (let i = from; i < to; i += 1) {
    const row = rows[i];
    if (used.has(i) || row.price === null || row.price === 0 || ['ignore', 'included', 'heading'].includes(row.kind)) continue;
    if (['total', 'subtotal', 'payment', 'change'].includes(row.kind) || (row.kind === 'rounding' && !isRounding(row.price, places))) continue;
    if (CHARGES.has(row.kind) && !(row.kind === 'discount' && (!items.length || (row.quantity && row.price > 0 && row.units.length)))) { charges.push(toCharge(row)); continue; }
    if (row.price < 0) { charges.push(toCharge(row, 'discount')); continue; }
    // "E110%  30,365" is a smudged tax line if it really is 10% of everything above it.
    if (row.percent && items.length && Math.abs(row.price - (add(items) * parseFloat(row.percent.replace(',', '.'))) / 100) <= Math.max(2, row.price * 0.01)) {
      charges.push(toCharge(row, 'tax'));
      continue;
    }
    const before = rows[i - 1];
    if (row.letters < 2 && before && i > from && items.length && before.price === row.price && before.letters > 1 && before.kind === 'line') {
      items[items.length - 1].quantity = Math.max(items[items.length - 1].quantity, row.quantity || 1);
      continue;
    }
    const item = toItem(row);
    if (row.letters < 2) {
      const near = below ? rows[i + 1] : rows[i - 1];
      const at = below ? i + 1 : i - 1;
      const named = isName(near) || (Boolean(near) && CHARGES.has(near.kind) && near.price === null && row.units.length > 0);
      if (named && !used.has(at) && at >= from - 2) {
        used.add(at);
        item.name = near.name;
        item.quantity = item.quantity || near.quantity;
        item.quads = below ? [...item.quads, ...near.quads] : [...near.quads, ...item.quads];
        // A name that ran onto a second line.
        const more = rows[i - 2];
        if (!below && i - 2 >= from - 2 && isName(more) && !used.has(i - 2) && /^[a-z]/.test(near.name)) {
          used.add(i - 2);
          item.name = `${more.name}${/\s[A-Za-z]$/.test(more.name) ? '' : ' '}${near.name}`;
          item.quads.unshift(...more.quads);
        }
      } else if (!item.name) item.name = '';
    } else {
      // Its quantity and unit price, on the line above or below.
      const above = rows[i - 1];
      const count = counts.get(i) || (!item.quantity && above && above.price === null && above.letters < 2 && above.quantity && { at: i - 1, quantity: above.quantity, units: above.units });
      if (count) {
        const { quads } = rows[count.at];
        Object.assign(item, { quantity: count.quantity, units: count.units, quads: count.at < i ? [...quads, ...item.quads] : [...item.quads, ...quads] });
      }
    }
    item.quantity = item.quantity || 1;
    items.push(item);
  }
  return { items, charges };
}

// The ways to tell the dishes from what follows them, most natural first.
export function waysToRead(rows, first, end) {
  const ways = [{ end, skip: [], cost: 0 }];
  const dishes = [];
  for (let i = first; i < end; i += 1) if (isDish(rows[i])) dishes.push(i);
  const all = dishes.reduce((sum, i) => sum + rows[i].price, 0);

  // "FOOD 214,000" under the dishes it covers is a group total, not a dish.
  const groups = [];
  let sum = 0;
  let count = 0;
  for (const i of dishes) {
    const { price, name } = rows[i];
    if (price === sum && (count > 1 || GROUP.test(name))) { groups.push(i); sum = 0; count = 0; }
    else { sum += price; count += 1; }
  }
  if (groups.length && groups.every((i) => GROUP.test(rows[i].name))) { ways[0].cost = 1; ways.unshift({ end, skip: groups, cost: 0 }); }
  else if (groups.length) ways.push({ end, skip: groups, cost: 1 });

  // The dishes end where a price equals everything above it, or where the rest repeats their sum in groups.
  let above = 0;
  let read = 0;
  for (let i = first; i < end; i += 1) {
    if (above && rows[i].price === above) ways.push({ end: i, skip: [], cost: 2, total: read > 1 ? above : null });
    if (!isDish(rows[i])) continue;
    read += 1;
    if (above && above * 2 === all && i !== dishes[dishes.length - 1]) ways.push({ end: i, skip: [], cost: 1 });
    above += rows[i].price;
  }
  return ways;
}

// If one dish was misread, its own quantity and unit price often say what it should have been.
export function* repairs(items) {
  for (let i = 0; i < items.length; i += 1) {
    const { price, quantity, units } = items[i];
    const options = new Set(units.flatMap((unit) => [unit, unit * quantity]).concat(price * quantity));
    // A $ misread as a 5 or an 8 turns $25.90 into 525.90.
    if (/^[58]\d{3,}$/.test(price)) options.add(Number(String(price).slice(1)));
    // A comma misread as a 1 turns 25,000 into 251000.
    if (/^\d{2,3}1\d{3}$/.test(price)) options.add(Number(String(price).replace(/1(\d{3})$/, '$1')));
    options.delete(price);
    for (const option of options) if (option > 0) yield items.map((item, index) => (index === i ? { ...item, price: option } : item));
  }
}

// If a single price was only half read, the printed total says what the rest of it must be.
export function complete(rows, items, missing) {
  const halves = rows.filter((row) => row.kind === 'line' && row.half);
  if (halves.length !== 1 || missing <= 0 || !String(missing).endsWith(halves[0].half.ending)) return null;
  return [...items, { ...toItem(halves[0]), name: halves[0].half.name, quantity: halves[0].quantity || 1, price: missing }].sort((a, b) => a.y - b.y);
}

// "SERVICE  1 EARL GREY TEA  59,000" may be a dish after all, and so may a price with a dash in front of it.
export function* putBack(items, charges) {
  for (const charge of charges) {
    if (charge.row.letters < 2 || charge.kind === 'rounding') continue;
    const item = { ...toItem(charge.row), price: Math.abs(charge.price), quantity: charge.row.quantity || 1 };
    const dashed = charge.row.kind === 'line' && charge.price < 0;
    const likely = Boolean(charge.row.quantity) && charge.price > 0 && !/charge|chg|fee|caj|tax|%/i.test(charge.row.text);
    yield { items: [...items, item].sort((a, b) => a.y - b.y), charges: charges.filter((other) => other !== charge), extra: likely ? -0.5 : dashed ? 1 : 3, likely };
  }
}

// "Tel Aviv Hummus  52.00" looks like a phone number and "Points Burger" like a loyalty scheme, so they were left out.
// Offers them back, as few at a time as possible, for the printed total to judge.
export function* unhide(rows, items) {
  const hidden = rows.filter((row) => ['ignore', 'included'].includes(row.kind) && row.price > 0 && row.letters > 1).slice(0, 4);
  const mixes = Array.from({ length: (1 << hidden.length) - 1 }, (_, i) => hidden.filter((row, index) => (i + 1) & (1 << index)));
  for (const mix of mixes.sort((a, b) => a.length - b.length)) {
    yield [...items, ...mix.map((row) => ({ ...toItem(row), quantity: row.quantity || 1 }))].sort((a, b) => a.y - b.y);
  }
}
