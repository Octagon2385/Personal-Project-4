// The typed receipt, in two forms: one to correct, one to tap.
import { language, t } from '../i18n.js';
import { CHARGE_KINDS, billTotal, chargePrices } from '../bill.js';
import { CURRENCIES, format, parseAmount, plain } from '../money.js';
import { h, icon } from './dom.js';

export const dateOf = (bill) => new Intl.DateTimeFormat(language === 'ms' ? 'ms-MY' : undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(bill.at));

export const dishName = (bill, item) => `${item.quantity > 1 ? `${item.quantity} × ` : ''}${item.name || t('Dish {n}', { n: bill.items.indexOf(item) + 1 })}`;

export function sums(bill) {
  const prices = chargePrices(bill);
  const line = (label, amount, extra = '') => h('div', { class: `sum ${extra}` }, h('span', { 'data-ink': true }, label), h('span', { 'data-ink': true }, amount));
  return [
    ...bill.charges.map((charge, i) => line(t(charge.label), plain(prices[i], bill.currency))),
    line(t('Total'), format(billTotal(bill), bill.currency), 'sum--total'),
  ];
}

/* ---------- Tapping ---------- */

export function dishRow(bill, item) {
  return h('li', { class: 'dish', 'data-id': item.id },
    h('button', { class: 'dish__pour', type: 'button' },
      h('span', { class: 'dish__ring', 'aria-hidden': 'true' }),
      h('span', { class: 'dish__name', 'data-ink': true }, dishName(bill, item)),
      h('span', { class: 'dish__price', 'data-ink': true }, plain(item.price, bill.currency))),
    h('button', { class: 'dish__who', type: 'button', hidden: true }));
}

export function billHead(bill) {
  return h('header', { class: 'paper__head' },
    h('p', { class: 'paper__name', 'data-ink': true }, bill.merchant || t('Our meal')),
    h('p', { class: 'paper__date', 'data-ink': true }, dateOf(bill)));
}

/* ---------- Correcting ---------- */

const amountText = (amount, currency) => plain(amount, currency).replace(/\s/g, '');

// One dish as three boxes to type in. `changed` runs after every change, `removed` when it is thrown away.
export function editRow(bill, item, { changed, removed, blank = false, unsure = false }) {
  const quantity = h('input', { class: 'edit__quantity', type: 'text', inputmode: 'numeric', 'aria-label': t('How many'), maxlength: 3, autocomplete: 'off', 'data-ink': true, value: blank ? '' : String(item.quantity), placeholder: '1' });
  const name = h('input', { class: 'edit__name', type: 'text', 'aria-label': t('Dish'), maxlength: 80, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'next', 'data-ink': true, value: item.name, placeholder: blank ? t('Add a dish') : t('Name') });
  const price = h('input', { class: 'edit__price', type: 'text', inputmode: 'decimal', 'aria-label': t('Price'), maxlength: 14, autocomplete: 'off', enterkeyhint: 'done', 'data-ink': true, value: blank ? '' : amountText(item.price, bill.currency), placeholder: amountText(0, bill.currency) });
  const remove = h('button', { class: 'edit__remove', type: 'button', 'aria-label': t('Remove {name}', { name: item.name || t('this dish') }) }, icon('close'));
  const row = h('li', { class: `edit${blank ? ' edit--blank' : ''}${unsure ? ' edit--unsure' : ''}`, 'data-id': item.id }, h('div', { class: 'edit__row' }, quantity, name, price, remove));
  quantity.addEventListener('input', () => { item.quantity = Math.min(999, Math.max(1, parseInt(quantity.value.replace(/\D/g, ''), 10) || 1)); changed(row); });
  name.addEventListener('input', () => { item.name = name.value.trim(); changed(row); });
  price.addEventListener('input', () => { item.price = parseAmount(price.value, bill.currency) ?? 0; row.classList.remove('edit--unsure'); changed(row); });
  price.addEventListener('blur', () => { if (price.value.trim()) price.value = amountText(item.price, bill.currency); changed(row); });
  quantity.addEventListener('blur', () => { if (!row.classList.contains('edit--blank')) quantity.value = String(item.quantity); });
  // Return goes across, then on to the next dish.
  name.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); price.focus(); } });
  price.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); row.nextElementSibling?.querySelector('.edit__name')?.focus(); } });
  remove.addEventListener('click', () => removed(row));
  return row;
}

export function chargeRow(bill, charge, { changed, removed }) {
  const off = charge.kind === 'discount';
  const shown = () => (charge.percent !== null ? String(charge.percent) : amountText(off ? Math.abs(charge.price) : charge.price, bill.currency));
  const label = h('input', { type: 'text', 'aria-label': t('What this is for'), maxlength: 60, autocomplete: 'off', 'data-ink': true, value: t(charge.label) });
  const value = h('input', { class: 'charge__value', type: 'text', inputmode: 'decimal', 'aria-label': t('{kind} amount', { kind: t(CHARGE_KINDS[charge.kind]) }), maxlength: 14, autocomplete: 'off', 'data-ink': true, value: shown() });
  const unit = h('button', { class: 'charge__unit', type: 'button' });
  const remove = h('button', { class: 'edit__remove', type: 'button', 'aria-label': t('Remove {name}', { name: t(charge.label) }) }, icon('close'));
  const setUnit = () => {
    const percent = charge.percent !== null;
    unit.textContent = percent ? '%' : CURRENCIES[bill.currency].sign;
    unit.setAttribute('aria-label', percent ? t('Percent. Switch to an amount') : t('Amount. Switch to a percentage'));
  };
  const take = () => {
    if (charge.percent !== null) charge.percent = Math.min(100, Math.max(0, parseFloat(value.value.replace(',', '.')) || 0));
    else charge.price = (parseAmount(value.value, bill.currency) ?? 0) * (off && !/^\s*[-−]/.test(value.value) ? -1 : 1);
  };
  label.addEventListener('input', () => { charge.label = label.value.trim() || CHARGE_KINDS[charge.kind]; changed(); });
  value.addEventListener('input', () => { take(); changed(); });
  value.addEventListener('blur', () => { value.value = shown(); });
  unit.addEventListener('click', () => {
    if (charge.percent !== null) { charge.price = chargePrices(bill)[bill.charges.indexOf(charge)]; charge.percent = null; } else {
      charge.percent = 0;
      charge.price = 0;
    }
    value.value = charge.percent === 0 ? '' : shown();
    setUnit();
    value.focus();
    changed();
  });
  setUnit();
  const row = h('div', { class: 'charge' }, label, value, unit, remove);
  remove.addEventListener('click', () => removed(charge, row));
  return row;
}

/* ---------- Pieces of the photo ---------- */

const centre = (quad) => [0, 1].map((axis) => quad.reduce((sum, point) => sum + point[axis], 0) / 4);

// How far a line slopes. The first and last words tell it best, because one short word is easily misjudged.
function slopeOf(quads) {
  const sorted = [...quads].sort((a, b) => centre(a)[0] - centre(b)[0]);
  const [first, last] = [centre(sorted[0]), centre(sorted[sorted.length - 1])];
  const wide = quads.map((quad) => ({ quad, width: Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]), height: Math.hypot(quad[3][0] - quad[0][0], quad[3][1] - quad[0][1]) })).sort((a, b) => b.width - a.width)[0];
  if (last[0] - first[0] > wide.height * 5) return Math.atan2(last[1] - first[1], last[0] - first[0]);
  return Math.atan2(wide.quad[1][1] - wide.quad[0][1], wide.quad[1][0] - wide.quad[0][0]);
}

// Cuts the lines that belong together out of the photo, turned level.
export function cropOf(photo, quads, height) {
  const angle = slopeOf(quads);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const turned = quads.flat().map(([x, y]) => [x * cos + y * sin, y * cos - x * sin]);
  const pad = 5;
  const left = Math.min(...turned.map(([x]) => x)) - pad;
  const right = Math.max(...turned.map(([x]) => x)) + pad;
  const top = Math.min(...turned.map(([, y]) => y)) - pad * 0.6;
  const bottom = Math.max(...turned.map(([, y]) => y)) + pad * 0.6;
  const scale = (height * Math.min(3, window.devicePixelRatio || 1)) / (bottom - top);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round((right - left) * scale));
  canvas.height = Math.max(1, Math.round((bottom - top) * scale));
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.setTransform(scale * cos, -scale * sin, scale * sin, scale * cos, -left * scale, -top * scale);
  context.drawImage(photo, 0, 0);
  const middle = [(left + right) / 2, (top + bottom) / 2];
  return { canvas, angle, width: right - left, height: bottom - top, centre: [middle[0] * cos - middle[1] * sin, middle[0] * sin + middle[1] * cos] };
}
