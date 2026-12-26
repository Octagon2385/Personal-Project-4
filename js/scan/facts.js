// Turns one printed row into a fact: what it is, its name, how many, and its price.

import { CASH_MARK, findNumbers, mend } from './numbers.js';
import { kindOf, letterCount } from './words.js';

const TAX_CODE = /^\s*[*(=~-]*\s*([A-Z]{1,2}|[a-z]|SRS|ZRL|ZR1|TAX|[szt*≤]|(?<=\s)[527])?[\s.*)]*$/;
const NOT_NAME = new RegExp(`\\b(${CASH_MARK})\\b\\.?`, 'g');

export const tidyName = (text) => text
  .replace(/\s{2,}/g, ' ')
  .replace(/^[\s.,:;*#@\-+|/\\)\]=~_'"`>·•]+/, '')
  .replace(/[\s.,:;*#@\-+|/\\(\[=~_'"`<$·•]+$/, '')
  .trim();

function readRow(boxes, row, places) {
  const parts = boxes.map((box) => {
    const text = mend(box.text);
    // A box of digits that was half read as letters gets its digits-only reading instead.
    const bare = text.replace(new RegExp(CASH_MARK, 'gi'), '').replace(/[xX]/g, '');
    const priceLike = /[.,]\d{2}(?!\d)|[.,]\d{3}(?!\d)/;
    const rescue = /\d/.test(bare) && !/[/:]/.test(text) && letterCount(bare) <= 1 && box.digits && !priceLike.test(text) && priceLike.test(box.digits) && box.digits.replace(/\D/g, '').length >= bare.replace(/\D/g, '').length;
    return { text: rescue ? box.digits : text, box };
  });
  const numbers = [];
  let offset = 0;
  // "91  000" is one number the reader saw as two.
  const touch = (i) => parts[i].box.left[0] - parts[i - 1].box.right[0] < parts[i].box.height * 1.2;
  if (!places) {
    for (let i = parts.length - 1; i > 0; i -= 1) {
      if (touch(i) && /^[.,]?\d{3}$/.test(parts[i].text.trim()) && /^\d{1,3}[.,]?$/.test(parts[i - 1].text.trim())) parts.splice(i - 1, 2, { text: `${parseInt(parts[i - 1].text, 10)},${parts[i].text.trim().slice(-3)}`, box: { ...parts[i - 1].box, right: parts[i].box.right } });
    }
    parts.forEach((part) => { part.text = part.text.replace(/(^|\s)(-\s?\d{1,3}) (\d{3})(?![\d.,])/, '$1$2,$3'); });
  }
  // "10." and "00" as well.
  for (let i = parts.length - 1; places && i > 0; i -= 1) {
    if (touch(i) && /^\d{2}$/.test(parts[i].text.trim()) && /(^|\s|\D)\d{1,4}[.,]$/.test(parts[i - 1].text.trim())) parts.splice(i - 1, 2, { text: parts[i - 1].text.trim() + parts[i].text.trim(), box: { ...parts[i - 1].box, right: parts[i].box.right } });
  }
  const kind = kindOf(parts.map((part) => part.text).join(' ').replace(/\s+/g, ' '));
  // Marks beside the price: a tax code, an empty column, or whatever the receipt was lying on.
  const strays = new Set();
  while (parts.length > 1) {
    const mark = parts[parts.length - 1];
    const rest = parts.slice(0, -1).map((part) => part.text).join(' ').trimEnd();
    if (!/^\s*([^\d\s%-]{1,5}|\d)\s*$/.test(mark.text) || !(places ? /\d[.,]\d{2}\D{0,3}$/ : /\d[.,]\d{3}\D{0,3}$/).test(rest) || letterCount(rest.replace(new RegExp(CASH_MARK, 'gi'), '')) < 3) break;
    strays.add(mark.box);
    parts.pop();
  }
  const text = parts.map((part) => part.text).join('  ');
  parts.forEach((part, index) => {
    const alone = letterCount(part.text.replace(new RegExp(CASH_MARK, 'gi'), '').replace(/\b(ZRL|SRS|[A-Z]{1,2})\b|(?<=\d)(SR|ZRL?|TX|[SZTs])\b|[xX]/g, '')) === 0;
    for (const number of findNumbers(part.text, places)) {
      const ends = index === parts.length - 1 && number.end >= part.text.trimEnd().length;
      // Where prices have no cents, "1.00" is a count unless it ends the line of a dish.
      if (!places && /^[1-9][.,]00$/.test(number.digits) && !(ends && letterCount(text) > 2)) Object.assign(number, { isPrice: false, whole: Number(number.digits[0]) });
      if (number.plainPrice && ends && (alone ? index > 0 || kind !== 'line' : number.digits.length > 3 && !number.attached && letterCount(part.text.slice(0, number.start)) > 2)) number.isPrice = true;
      numbers.push({ ...number, start: number.start + offset, end: number.end + offset, box: part.box, alone });
    }
    offset += part.text.length + 2;
  });

  // The price that counts is the last one, with nothing but a tax code after it.
  let price = null;
  const prices = numbers.filter((number) => number.isPrice && !(number.attached && !number.alone));
  const last = prices[prices.length - 1];
  if (last && !last.unit && !(kind === 'line' && /\d{1,4}\s*[/-]\s*\d{1,2}\s*[/-]\s*\d{2,4}|\b\d{1,2}:\d{2}\b/.test(text))) {
    if (kind !== 'line' || TAX_CODE.test(text.slice(last.end))) price = last;
  }

  // "Total 104", with no cents, on a receipt that has them everywhere else.
  const final = numbers[numbers.length - 1];
  const bare = !price && places && final && final.alone && final.whole > 0 && final.digits.length < 6 && ['subtotal', 'total', 'service', 'tax', 'payment', 'change'].includes(kind) && !text.slice(final.end).trim();
  if (bare) price = { ...final, value: final.whole * 100 };

  if (!price && kind === 'rounding' && numbers.length && numbers[numbers.length - 1].whole) price = { ...numbers[numbers.length - 1], value: numbers[numbers.length - 1].whole };

  // What is left after the numbers come out is the name.
  let name = '';
  let cursor = 0;
  let quantity = null;
  for (const number of numbers) {
    const lead = text.slice(cursor, number.start);
    const rest = text.slice(number.end);
    const atStart = !letterCount((name + lead).replace(/[xX]/g, ''));
    const isCount = number.whole > 0 && number.whole < 100 && !/^0/.test(number.digits) && !number.isPrice && !number.attached;
    const isLead = isCount && atStart && /^\s*([xX*]\s*(?=[^a-z]|[A-Z])|\s|$)/.test(rest) && !/^\s*[.)]/.test(rest);
    if (isLead || (isCount && (number.times || number.alone))) {
      if (quantity === null || number.times) quantity = number.whole;
      const mark = rest.match(/^\s*[xX*](?![a-z])/);
      name += `${lead.replace(/[xX*@]\s*$/, ' ')} `;
      cursor = number.end + (mark ? mark[0].length : 0);
    } else if (number === price) {
      name += lead;
      cursor = number.end;
    } else if (number.isPrice && (number.alone || number.unit || number.times)) {
      if (places && quantity === null && price && number.alone && number.value > 0 && /^\d{1,2}[.,]00$/.test(number.digits) && prices.length > 2) quantity = number.value / 100;
      name += lead.replace(/[xX*@]\s*$/, ' ');
      cursor = number.end;
    }
  }
  const tail = text.slice(cursor);
  name = tidyName((name + (TAX_CODE.test(tail) ? '' : ` ${tail}`)).replace(NOT_NAME, ' ').replace(/(^|\s)\d{5,}(?=\s|$)/g, ' ').replace(/\(\s*[)]?\s*$/, ''));
  const units = prices.filter((number) => number !== price).map((number) => number.value);
  // "i2,000" is the end of a price whose first digit could not be read, "500" one that lost its dot.
  const smeared = !price && parts.length > 1 && parts[parts.length - 1].text.trim().match(places ? /^(?:\S*[^\s\d.,])?(\d[\d.,]*\d)$/ : /^\S*[^\s\d.,](\d[\d.,]*\d)$/);
  const ending = smeared ? smeared[1].replace(/\D/g, '') : '';
  return {
    kind, text, name, quantity, units,
    half: ending.length > 2 ? { ending, name: tidyName(name.replace(parts[parts.length - 1].text, '')) } : null,
    price: price ? price.value : null,
    bare: Boolean(bare),
    percent: (text.match(/(\d{1,2}(?:[.,]\d+)?)\s?%/) || [])[1] || null,
    letters: letterCount(name),
    confidence: Math.min(...boxes.map((box) => box.confidence)),
    quads: boxes.filter((box) => !strays.has(box)).map((box) => box.quad),
    height: Math.max(...boxes.map((box) => box.height)),
    y: row.y,
  };
}

const SUMMING = new Set(['subtotal', 'total', 'service', 'tax', 'rounding', 'discount']);

// "Total saving 0.00   Total 66.15" is two facts on one line, so split it into two.
export function splitFacts(row, places) {
  const whole = readRow(row.boxes, row, places);
  if (whole.kind === 'line' || row.boxes.length < 2) return [whole];
  const groups = [[]];
  let closed = false;
  for (const box of row.boxes) {
    const numeric = letterCount(box.text.replace(/RM|RP/gi, '')) < 2 && /\d/.test(box.text);
    const counted = groups[groups.length - 1].some((other) => /\d/.test(other.text)) && SUMMING.has(kindOf(mend(box.text)));
    if (!numeric && (closed || counted)) { groups.push([]); closed = false; }
    groups[groups.length - 1].push(box);
    if (findNumbers(mend(box.text), places).some((number) => number.isPrice)) closed = true;
  }
  if (groups.length < 2) return [whole];
  const facts = groups.map((boxes) => readRow(boxes, row, places));
  return facts.every((fact) => fact.kind !== 'line') ? facts : [whole];
}

export const isName = (row) => Boolean(row) && row.kind === 'line' && row.price === null && row.letters > 1 && !row.units.length;

// On a skewed photo an amount can land on a row of its own, just above or below its label.
export function joinLabels(rows) {
  const taken = new Set();
  const joined = rows.map((row, i) => {
    if (row.price !== null || !['subtotal', 'total', 'service', 'tax', 'payment', 'change'].includes(row.kind)) return row;
    const near = [i - 1, i + 1]
      .filter((at) => rows[at] && !taken.has(at) && rows[at].kind === 'line' && rows[at].price !== null && rows[at].letters < 2 && !rows[at].quantity && !rows[at].units.length && Math.abs(rows[at].y - row.y) < row.height * 1.8)
      .filter((at) => at > i || !isName(rows[at - 1]))
      .sort((a, b) => Math.abs(rows[a].y - row.y) - Math.abs(rows[b].y - row.y))[0];
    if (near === undefined) return row;
    taken.add(near);
    return { ...row, price: rows[near].price, quads: [...row.quads, ...rows[near].quads] };
  });
  return joined.filter((row, i) => !taken.has(i));
}
