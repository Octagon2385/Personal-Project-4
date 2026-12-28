// Turns loose lines of text into a bill: dishes, charges and a total.
// Money is in the smallest unit of the currency (sen, cents, or whole rupiah).
//
// Labels on a crumpled receipt are often misread, so words alone can't be trusted. The arithmetic can:
// this tries several ways to read the receipt and keeps the one where the dishes and charges
// really add up to the printed total.

import { add, complete, isDish, putBack, readDishes, repairs, unhide, waysToRead } from './dishes.js';
import { joinLabels, splitFacts, tidyName } from './facts.js';
import { priceStyle } from './numbers.js';
import { toRows } from './rows.js';
import { balance, chargeSums, readSums } from './sums.js';
import { CURRENCIES, GENERIC, PAYING, WHOLE, letterCount } from './words.js';

function guessMerchant(rows, firstDish) {
  const top = rows.slice(0, Math.max(1, Math.min(firstDish < 0 ? 6 : firstDish, 9))).filter((row) => row.kind !== 'ignore' && row.kind !== 'heading' && row.price === null
    && letterCount(row.text) > 3 && row.confidence > 0.75 && letterCount(row.text) > row.text.replace(/\s/g, '').length * 0.6
    && !/\b(jalan|jln|street|road|lot|no\.?\s*\d|www|http|co\.? ?reg|reg\.? ?no|gst|sst|roc|floor|level|date|time|salesperson|cashier)\b/i.test(row.text)
    && !row.text.split(/[\s:.,]+/).filter(Boolean).every((word) => GENERIC.test(word)));
  let best = null;
  top.forEach((row, index) => {
    const score = row.height * (1 - index * 0.07);
    if (!best || score > best.score * 1.12) best = { row, score };
  });
  return best ? tidyName(best.row.text.replace(/\(\s*[\dA-Z-]{6,}\s*\)?/g, ' ')).slice(0, 48) : '';
}

function readBill(rows, places, currency) {
  const isEnd = (row) => ['subtotal', 'total', 'payment', 'change'].includes(row.kind) && row.price !== null;
  // "CARD THANKS CLASSIC" above the first total is something bought, not a payment.
  const summing = rows.findIndex((row) => ['subtotal', 'total'].includes(row.kind) && row.price !== null);
  rows.slice(0, Math.max(0, summing)).forEach((row) => {
    if (row.kind !== 'payment' || row.price === null || letterCount(row.name.replace(PAYING, '')) < 5) return;
    row.kind = 'line';
    if (row.bare) row.price = null;
  });
  // Anything priced above the column headings is an address or a phone number, not a dish.
  const stop = rows.findIndex(isEnd);
  let headings = -1;
  rows.forEach((row, index) => { if (row.kind === 'heading' && (stop < 0 || index < stop)) headings = index; });
  let first = rows.findIndex((row, index) => index > headings && isDish(row));
  if (first < 0 || (stop >= 0 && first > stop)) first = rows.findIndex(isDish);
  // A total above every dish: a card slip, most likely, unless they add up to it.
  const late = stop >= 0 && first > stop;
  const result = { merchant: guessMerchant(rows, first), currency, items: [], charges: [], subtotal: null, total: null, exact: false };
  const undished = () => ({ ...result, total: readSums(rows, 0, places).totals.reduce((top, target) => (!top || target.weight >= top.weight ? target : top), null)?.price ?? null });
  if (first < 0) return undished();

  const labelled = rows.findIndex((row, index) => index > first && isEnd(row));
  const start = Math.max(0, first - 2);
  let best = null;
  let fallback = null;
  for (const way of waysToRead(rows, first, labelled < 0 ? rows.length : labelled)) {
    // Names above their prices or below them: whichever leaves the fewest dishes without a name.
    const [above, under] = [false, true].map((below) => readDishes(rows, first, way.end, below, way.skip, places));
    const nameless = (layout) => layout.items.filter((item) => !item.name).length;
    const leading = rows[first - 1];
    const headed = !leading || leading.kind !== 'line' || first - 1 < start;
    const { items, charges } = nameless(under) < nameless(above) || (nameless(under) === nameless(above) && headed && rows[first].letters < 2) ? under : above;
    const sums = readSums(rows, way.end, places, add(items));
    const known = [...charges, ...sums.known];
    const targets = [...sums.totals].reverse();
    if (way.total && !targets.some((target) => target.weight >= 0.5)) targets.push({ price: way.total, weight: 0.8, times: 1, alone: true });
    // No total to be read: the subtotal and its charges give it, unless one of those was unreadable too.
    const unread = rows.slice(way.end).some((row) => ['total', 'service', 'tax'].includes(row.kind) && (row.price === null || row.bare));
    if (!targets.some((target) => target.weight >= 1) && sums.subtotal) targets.push({ price: sums.subtotal + add(sums.known), weight: 0.8, times: 1, made: unread });
    // A guess about a dish needs a printed total to agree with, and no guesses about the charges.
    const tryWith = (list, table, extra, guess = false) => {
      for (const target of targets) {
        const settled = (!guess || target.weight >= 0.5) && balance(table, target.price - add(list), places, target.price);
        // Cash handed over is only the total when nothing has to be assumed.
        if (!settled || target.made || ((guess || target.weight < 0.4) && settled.cost > 1.5)) continue;
        // A price with no label is the total only if it is the sum of the dishes and nothing else.
        if (target.alone && settled.charges.length) continue;
        const cost = settled.cost + extra + way.cost + Math.max(0, 3 - target.weight) + list.filter((item) => !item.name).length;
        if (!best || cost < best.cost) best = { cost, items: list, charges: settled.charges, total: target.price, subtotal: sums.subtotal, exact: true };
      }
    };
    const table = chargeSums(known, sums.unknown);
    tryWith(items, table, 0);
    for (const other of putBack(items, charges)) if (!best || other.likely) tryWith(other.items, chargeSums([...other.charges, ...sums.known], sums.unknown), other.extra, true);
    if (!best) for (const fuller of unhide(rows.slice(headings + 1, way.end), items)) tryWith(fuller, table, 1, true);
    if (!best) for (const fixed of repairs(items)) tryWith(fixed, table, 4, true);
    if (!best) {
      for (const { price } of targets.filter((target) => target.weight >= 1)) {
        const whole = complete(rows.slice(first, way.end), items, price - add(items) - add(known));
        if (whole) tryWith(whole, table, 4, true);
      }
    }
    if (!fallback) {
      const sum = add(items);
      // A total far above the dishes is believed when it is printed twice, or when the subtotal leads to it.
      const sure = ({ price, times }) => times > 1 || (sums.subtotal !== null && balance(table, price - sums.subtotal, places));
      const strongest = targets.filter((target) => target.weight >= 0.5 && target.price > sum * 0.4 && (target.price < sum * (target.weight >= 1 ? 20 : 3) || sure(target))).reduce((top, target) => (!top || target.weight > top.weight ? target : top), null);
      // A discount is often printed beside the dish and again in the summary.
      const once = strongest ? known : known.filter((charge, index) => !known.slice(0, index).some((other) => other.kind === charge.kind && other.price === charge.price));
      fallback = { items, charges: once, total: strongest ? strongest.price : null, subtotal: sums.subtotal, exact: false };
    }
  }

  if (late && !best) return undished();
  const { items, charges, total, subtotal, exact, cost } = best || fallback;
  return {
    ...result,
    cost,
    subtotal,
    total,
    exact,
    items: items.map(({ name, quantity, price, quads, confidence }) => ({ name: name || 'Item', quantity, price, quads, confidence })),
    charges: charges.map(({ kind, label, price, percent, quads }) => ({ kind, label, price, percent, quads })),
  };
}

export function parseReceipt(lines, homeCurrency = 'MYR') {
  const texts = lines.map((line) => line.text);
  const places = priceStyle(texts);
  const everything = texts.join('\n');
  const fits = (code) => WHOLE.has(code) === !places;
  const spotted = CURRENCIES.find(([code, test]) => fits(code) && test.test(everything));
  const currency = spotted ? spotted[0] : fits(homeCurrency) ? homeCurrency : places ? 'USD' : 'IDR';

  const look = (view) => readBill(joinLabels(toRows(lines, view).flatMap((row) => splitFacts(row, places))), places, currency);
  let best = look({});
  if (!best.exact || best.cost > 2.5) {
    const flat = look({ flat: true });
    if (flat.exact && (!best.exact || flat.cost < best.cost)) best = flat;
  }
  // Bent paper can carry every price a line away from its dish. If the bill does not add up
  // the way it lies, lean the rows a little either way until it does.
  for (const lean of best.exact && best.cost < 2.5 ? [] : [-0.02, 0.02, -0.04, 0.04, -0.06, 0.06]) {
    const bill = look({ lean });
    if (bill.exact && bill.cost <= 3 && (!best.exact || bill.cost + 1.5 < best.cost)) best = bill;
  }
  const { cost, ...bill } = best;
  return bill;
}
