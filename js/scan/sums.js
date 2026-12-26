// Reads the lower half of a receipt, and finds out which charges make the dishes add up to the total.

import { CHARGES, add, isRounding, toCharge } from './dishes.js';
import { CARD } from './words.js';

const ROUNDING_SLACK = { 2: 5, 0: 0 };

const USUAL = [5, 6, 7, 7.5, 8, 9, 10, 11, 12, 12.5, 15];

// How hard it is to believe that a printed charge does not count.
const dropping = ({ kind, late }) => (kind === 'rounding' ? 0.4 : late ? 0.5 : kind === 'tax' ? 1 : 2.5);

// Every sum the charges could come to, each with its most believable mix. Lower cost is a better reading.
export function chargeSums(known, unknown) {
  const pool = [...known.slice(0, 7).map((charge) => ({ charge, keep: 0, drop: dropping(charge) })), ...unknown.slice(0, 3).map((charge) => ({ charge, keep: charge.fits ? 1 : 3, drop: 0 }))];
  const rounding = pool.find(({ charge }) => charge.kind === 'rounding' && charge.price > 0);
  if (rounding) pool.push({ charge: { ...rounding.charge, price: -rounding.charge.price }, keep: 0.5, drop: 0, instead: pool.indexOf(rounding) });
  const sums = new Map();
  for (let mask = 0; mask < 1 << pool.length; mask += 1) {
    if (pool.some(({ instead }, index) => instead !== undefined && !(mask & (1 << index)) && !(mask & (1 << instead)))) continue;
    let sum = 0;
    let cost = 0;
    pool.forEach(({ charge, keep, drop }, index) => {
      if (mask & (1 << index)) cost += drop;
      else { sum += charge.price; cost += keep; }
    });
    if (!sums.has(sum) || cost < sums.get(sum).cost) sums.set(sum, { cost, mask });
  }
  return { pool, sums };
}

// Finds which charges must be counted to cover the gap between the dishes and a printed total.
export function balance({ pool, sums }, gap, places, to = 1) {
  let best = null;
  // A receipt that prints its own rounding needs none from us.
  const most = pool.some(({ charge }) => charge.kind === 'rounding') ? 0 : ROUNDING_SLACK[places];
  for (let slack = -most; slack <= most; slack += 1) {
    const found = sums.get(gap - slack);
    const cost = found && found.cost + (slack ? (to % 5 ? 1.5 : 0.8) : 0);
    if (found && (!best || cost < best.cost)) best = { cost, mask: found.mask, slack };
  }
  if (!best) return null;
  const kept = pool.filter((entry, index) => !(best.mask & (1 << index))).map(({ charge }) => charge);
  return { cost: best.cost, charges: best.slack ? [...kept, { kind: 'rounding', label: 'Rounding', price: best.slack, percent: null, quads: [] }] : kept };
}

export function readSums(rows, from, places, sum = Infinity) {
  const known = [];
  const unknown = [];
  const totals = [];
  let subtotal = null;
  let paid = null;
  let change = null;
  let closed = false;
  let last = null;
  let lastAt = Infinity;
  let between = [];
  // Total 194, something 19.40, total 174.60: whatever its label says, that is a discount.
  const bridge = (price) => {
    const gap = last === null ? 0 : price - last;
    const row = gap && between.find((other) => other.kind === 'line' && Math.abs(other.price) === Math.abs(gap));
    if (row) known.push({ ...toCharge(row, gap < 0 ? 'discount' : 'tax'), price: gap });
    last = price;
    between = [];
  };
  for (let i = from; i < rows.length; i += 1) {
    const row = rows[i];
    const { price } = row;
    if (/\b(gst|sst|tax)\s*(summary|analysis)|\btax\s*code/i.test(row.text)) { if (totals.length) break; else continue; }
    if (price === null) continue;
    // "Total includes 6% tax of 0.68", which the prices of the dishes may not.
    if (row.kind === 'included') { if (price > 0 && price < sum * 0.4) unknown.unshift({ ...toCharge(row, 'tax'), fits: true }); continue; }
    // "AMOUNT 3.636" under "PB1 10%" is the tax, not the total.
    if (row.kind === 'total' && price > 0 && Number.isFinite(sum) && price < sum * 0.4 && /^\W*(amount|amt)\b/i.test(row.text)) { unknown.push(toCharge(row, 'tax')); continue; }
    if (row.kind === 'total') lastAt = i;
    if (row.kind === 'total' || row.kind === 'subtotal') bridge(price);
    else between.push(row);
    if (row.kind === 'subtotal') { if (subtotal === null) subtotal = price; else totals.push({ price, weight: 0.5 }); }
    else if (row.kind === 'total') totals.push({ price: Math.abs(price), weight: row.bare ? 0.4 : /\bgrand|\bdue|\bpayable|\bnett?\b|\bround|\bafter|\bbayar|\bto\s*(be\s*)?pa/i.test(row.text) ? 2 : 1 });
    else if (row.kind === 'rounding' && !isRounding(price, places)) totals.push({ price: Math.abs(price), weight: 1 });
    else if (row.kind === 'payment') { paid = paid ?? { price: Math.abs(price), weight: CARD.test(row.text) ? 0.6 : 0.2 }; if (totals.length) closed = true; }
    else if (row.kind === 'change') {
      change = change ?? Math.abs(price);
      // The row just above the change is what was handed over.
      if (!paid && i > from && rows[i - 1].kind === 'line' && rows[i - 1].price > change) paid = { price: rows[i - 1].price, weight: 0.2 };
      closed = true;
    }
    else if (closed) continue;
    else if (['tax', 'service'].includes(row.kind) && price >= sum * 0.6) { if (!row.bare) totals.push({ price, weight: 0.5 }); }
    else if (CHARGES.has(row.kind)) {
      if (price) known.push({ ...toCharge(row), at: i });
      // "Total 87.08, rounding 0.02": what is paid is 87.10, even if that line cannot be read.
      const total = rows[lastAt]?.price;
      if (row.kind === 'rounding' && places && total % 5 && !((total + price) % 5)) totals.push({ price: total + price, weight: 2 });
    }
    else if (row.kind !== 'line' || price <= 0 || totals.length) continue;
    // A row nobody can read: the total if it covers the subtotal, a charge if it is small enough.
    else if (subtotal !== null && price > subtotal && price < subtotal * 1.6) totals.push({ price, weight: 0.8 });
    else if (price < sum * 0.4) {
      const base = (subtotal ?? sum) + add(known);
      unknown.push({ ...toCharge(row, 'tax'), fits: USUAL.some((percent) => Math.abs(price - (base * percent) / 100) <= 1) });
    }
  }
  if (paid && change !== null && paid.price > change) {
    const due = paid.price - change;
    const printed = between.some((row) => row.kind === 'line' && row.price === due);
    if (printed) bridge(due);
    totals.push({ price: due, weight: printed ? 1.5 : 0.5 });
  }
  if (paid) totals.push(paid);
  // A coupon under the last total is often just another way to pay.
  known.forEach((charge) => { charge.late = charge.at > lastAt; });
  // The same amount printed more than once is more likely to be right.
  const agreed = new Map();
  totals.forEach(({ price, weight }) => {
    const seen = agreed.get(price);
    agreed.set(price, seen ? { price, weight: Math.max(seen.weight, weight) + 0.5, times: seen.times + 1 } : { price, weight, times: 1 });
  });
  return { known, unknown, totals: [...agreed.values()], subtotal };
}
