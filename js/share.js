// Packs a bill into a link, and opens one again. The link holds everything, so no server ever sees the bill:
// browsers do not send the part after the # anywhere.
import { t } from './i18n.js';
import { CHARGE_KINDS, DRINKS, newCharge, newItem, split } from './bill.js';
import { CURRENCIES, format } from './money.js';

const VERSION = 1;
const KINDS = Object.keys(CHARGE_KINDS);

const toText = (bytes) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const toBytes = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));

async function squeeze(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

export async function pack(bill) {
  const place = new Map(bill.people.map((person, i) => [person.id, i]));
  const plain = [
    VERSION, Math.round(bill.at / 1000), bill.merchant, bill.currency,
    bill.items.map((item) => [item.name, item.quantity, item.price, bill.people.map((person) => item.shares[person.id] || 0)]),
    bill.charges.map((charge) => [KINDS.indexOf(charge.kind), charge.label, charge.price, charge.percent]),
    bill.people.map((person) => [person.name, person.drink, person.paid ? 1 : 0]),
    place.has(bill.payer) ? place.get(bill.payer) : -1, bill.note,
  ];
  const bytes = new TextEncoder().encode(JSON.stringify(plain));
  if (typeof CompressionStream === 'undefined') return `j${toText(bytes)}`;
  return `z${toText(await squeeze(bytes, new CompressionStream('deflate-raw')))}`;
}

// A link can come from anyone, so every value is checked before it is used.
const text = (value, longest) => (typeof value === 'string' ? value.slice(0, longest) : '');
const whole = (value, low, high) => (Number.isSafeInteger(value) ? Math.min(high, Math.max(low, value)) : 0);
const list = (value, longest) => (Array.isArray(value) ? value.slice(0, longest) : []);
const MOST = 1e12;

export async function unpack(code) {
  const packed = toBytes(code.slice(1));
  if (packed.length > 60000) throw new Error('This link is too long to be a bill');
  const bytes = code[0] === 'z' ? await squeeze(packed, new DecompressionStream('deflate-raw')) : packed;
  if (bytes.length > 400000) throw new Error('This link is too long to be a bill');
  const plain = JSON.parse(new TextDecoder().decode(bytes));
  if (!Array.isArray(plain) || plain[0] !== VERSION) throw new Error('This link was made by a different version of Clink');
  const [, at, merchant, currency, items, charges, people, payer, note] = plain;
  if (!Object.hasOwn(CURRENCIES, currency)) throw new Error('This link uses an unknown currency');
  const guests = list(people, 60).map((entry, i) => ({ id: `p${i}`, name: text(entry?.[0], 60) || t('Guest {n}', { n: i + 1 }), drink: whole(entry?.[1], 0, DRINKS.length - 1), paid: entry?.[2] === 1 }));
  return {
    id: 'link', at: whole(at, 0, 1e11) * 1000, merchant: text(merchant, 80), currency,
    items: list(items, 300).map((entry) => newItem({
      name: text(entry?.[0], 120), quantity: whole(entry?.[1], 1, 999) || 1, price: whole(entry?.[2], -MOST, MOST),
      shares: Object.fromEntries(list(entry?.[3], 60).map((weight, i) => [`p${i}`, whole(weight, 0, 99)]).filter(([id, weight]) => weight && guests.some((guest) => guest.id === id))),
    })),
    charges: list(charges, 20).map((entry) => newCharge(KINDS[whole(entry?.[0], 0, KINDS.length - 1)], {
      label: text(entry?.[1], 60), price: whole(entry?.[2], -MOST, MOST),
      percent: typeof entry?.[3] === 'number' && entry[3] >= 0 && entry[3] <= 100 ? entry[3] : null,
    })),
    people: guests, payer: guests[payer]?.id ?? null, note: text(note, 200), printed: null, step: 'settle',
  };
}

export async function linkTo(bill) {
  return `${location.origin}${location.pathname}#${await pack(bill)}`;
}

// The message that goes to the group chat.
export function message(bill) {
  const { people, total } = split(bill);
  const payer = bill.people.find((person) => person.id === bill.payer);
  const lines = [`${bill.merchant || t('Our meal')}: ${format(total, bill.currency)}`, ''];
  people.forEach(({ person, total: owed }) => lines.push(`${person.name}: ${format(owed, bill.currency)}${person === payer ? t(' (paid the bill)') : person.paid ? t(' (paid)') : ''}`));
  if (payer) lines.push('', `${t('Please pay {name}.', { name: payer.name })}${bill.note ? ` ${bill.note}` : ''}`);
  return lines.join('\n');
}
