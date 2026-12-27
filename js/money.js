// Money is always a whole number of the smallest unit (sen, cents, yen), so nothing is lost to rounding.

export const CURRENCIES = {
  MYR: { sign: 'RM', gap: true, places: 2, locale: 'en-MY', name: 'Malaysian ringgit' },
  SGD: { sign: 'S$', places: 2, locale: 'en-SG', name: 'Singapore dollar' },
  IDR: { sign: 'Rp', gap: true, places: 0, locale: 'id-ID', name: 'Indonesian rupiah' },
  THB: { sign: '฿', places: 2, locale: 'en-US', name: 'Thai baht' },
  PHP: { sign: '₱', places: 2, locale: 'en-PH', name: 'Philippine peso' },
  VND: { sign: '₫', places: 0, locale: 'vi-VN', name: 'Vietnamese dong' },
  JPY: { sign: '¥', places: 0, locale: 'en-US', name: 'Japanese yen' },
  KRW: { sign: '₩', places: 0, locale: 'en-US', name: 'South Korean won' },
  TWD: { sign: 'NT$', places: 0, locale: 'en-US', name: 'New Taiwan dollar' },
  HKD: { sign: 'HK$', places: 2, locale: 'en-HK', name: 'Hong Kong dollar' },
  INR: { sign: '₹', places: 2, locale: 'en-IN', name: 'Indian rupee' },
  AUD: { sign: 'A$', places: 2, locale: 'en-AU', name: 'Australian dollar' },
  USD: { sign: '$', places: 2, locale: 'en-US', name: 'US dollar' },
  EUR: { sign: '€', places: 2, locale: 'en-IE', name: 'Euro' },
  GBP: { sign: '£', places: 2, locale: 'en-GB', name: 'British pound' },
};

const ZONES = [
  [/Kuala_Lumpur|Kuching/, 'MYR'], [/Singapore/, 'SGD'], [/Jakarta|Makassar|Pontianak|Jayapura/, 'IDR'], [/Bangkok/, 'THB'], [/Manila/, 'PHP'],
  [/Ho_Chi_Minh|Saigon/, 'VND'], [/Tokyo/, 'JPY'], [/Seoul/, 'KRW'], [/Taipei/, 'TWD'], [/Hong_Kong/, 'HKD'], [/Kolkata|Calcutta/, 'INR'],
  [/^Australia\//, 'AUD'], [/London/, 'GBP'], [/^America\//, 'USD'], [/^Europe\//, 'EUR'],
];
const REGIONS = { MY: 'MYR', SG: 'SGD', ID: 'IDR', TH: 'THB', PH: 'PHP', VN: 'VND', JP: 'JPY', KR: 'KRW', TW: 'TWD', HK: 'HKD', IN: 'INR', AU: 'AUD', GB: 'GBP', US: 'USD' };

// Where the phone is says more about the bill than the language it is set to.
export function homeCurrency(zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '', language = globalThis.navigator?.language || '') {
  const place = ZONES.find(([pattern]) => pattern.test(zone));
  return place ? place[1] : REGIONS[language.split('-').pop().toUpperCase()] || 'USD';
}

const formatters = new Map();
export function plain(amount, currency) {
  const { places, locale } = CURRENCIES[currency];
  if (!formatters.has(currency)) formatters.set(currency, new Intl.NumberFormat(locale, { minimumFractionDigits: places, maximumFractionDigits: places }));
  return formatters.get(currency).format(amount / 10 ** places);
}

export function format(amount, currency) {
  const { sign, gap } = CURRENCIES[currency];
  return `${amount < 0 ? '-' : ''}${sign}${gap ? '\u00a0' : ''}${plain(Math.abs(amount), currency)}`;
}

// Reads what someone typed: "12.5", "1,234.50", "12,50" or "45.000". Returns null if it is not a number.
export function parseAmount(text, currency) {
  const { places } = CURRENCIES[currency];
  const negative = /^\s*[-−]/.test(text);
  const digits = String(text).replace(/[^\d.,]/g, '');
  if (!/\d/.test(digits)) return null;
  const last = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
  const tail = last < 0 ? '' : digits.slice(last + 1);
  const bothMarks = digits.includes('.') && digits.includes(',');
  // Three digits after the only mark is a thousands separator, unless the mark is clearly a decimal point.
  const isDecimal = last >= 0 && places > 0 && (tail.length < 3 || bothMarks && digits.split(digits[last]).length === 2 && tail.length !== 3);
  const whole = Number((isDecimal ? digits.slice(0, last) : digits).replace(/[.,]/g, '') || 0);
  const part = isDecimal ? Number(tail.slice(0, places).padEnd(places, '0')) : 0;
  const amount = whole * 10 ** places + part;
  if (!Number.isSafeInteger(amount)) return null;
  return negative ? -amount : amount;
}

// Shares an amount out by weight. The parts always add up to exactly the amount:
// each part is rounded down, and the units left over go to the parts that lost the most.
// When several amounts are shared in turn, pass the same `owed` list to each. It remembers what
// rounding has cost every part so far, so the same one is not favoured again and again.
export function allocate(amount, weights, owed = []) {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (!total) return weights.map(() => 0);
  const sign = amount < 0 ? -1 : 1;
  const size = Math.abs(amount);
  const exact = weights.map((weight) => (size * weight) / total);
  const parts = exact.map((part) => Math.floor(part + 1e-9));
  let left = size - parts.reduce((sum, part) => sum + part, 0);
  const order = exact.map((part, i) => ({ i, lost: part - parts[i] + sign * (owed[i] || 0) })).filter(({ i }) => weights[i] > 0).sort((a, b) => (Math.abs(b.lost - a.lost) > 1e-6 ? b.lost - a.lost : a.i - b.i));
  for (let k = 0; left > 0; k = (k + 1) % order.length, left -= 1) parts[order[k].i] += 1;
  parts.forEach((part, i) => { owed[i] = (owed[i] || 0) + sign * (exact[i] - part); });
  return parts.map((part) => (part ? part * sign : 0));
}
