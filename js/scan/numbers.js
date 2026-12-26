// Finds the amounts in a piece of text. Money is in the smallest unit of the currency.

export const CASH_MARK = 'RM|RH|RN|FM|MYR|S\\$|SGD|R[prs]\\.?|IDR|INR|AED|THB|PHP|AUD|HKD|EUR|USD|(?:US|A|HK|NT)?\\$|[€£¥฿₱₹₩₫]';
const NUMBER = new RegExp(`(?<![\\d.,])(-\\s?)?\\(?(?:(?:(?<![A-WYZa-wyz])(?:${CASH_MARK})|(?<=^|\\s)M(?=\\d))\\s*)?(-\\s?)?(\\d{1,3}(?:[.,]\\s?\\d{3})+(?:[.,]\\d{1,2})?(?!\\d)|\\d+[.,]\\d{3,4}|\\d+[.,]\\s?\\d{1,2}|\\d+)(?!\\d)\\)?(\\s?-(?=\\s|$))?`, 'gi');

// Fixes look-alike letters, but only inside things that are clearly numbers.
export function mend(text) {
  return text
    .replace(/℃/g, 'C').replace(/[：]/g, ':').replace(/[，]/g, ',').replace(/[。]/g, '.').replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[－–—−]/g, '-').replace(/[×]/g, 'x')
    .replace(/(\d)\s+([.,])\s*(\d{2,3})(?![\d.,])/g, '$1$2$3')
    .replace(/([A-Za-z]{2})(RM|Rp\.?|S?\$|[€£])(?=-?\d[\d.,]*[.,]\d{2,3}(?!\d))/g, '$1 $2')
    .replace(/(tota?l|tax|[gs]st|cash|change|rounding)(?=-?\d[\d.,]*[.,]\d{2,3}(?!\d))/gi, '$1 ')
    .replace(/(^|\s)[.,](?=\d{2}(?![\d.,]))/g, '$10.')
    .replace(/(^|\s)[.•·*,'!=~±]+(?=\d)/g, '$1')
    .replace(/(^|\s)E(?=\d+[.,]\d{2}(?!\d))/g, '$1')
    .replace(/([$£€]|RM)\s?(\d+)-(\d{2})(?!\d)/g, '$1$2.$3')
    .replace(/([$£€]|RM)\s?(\d+[.,]\d{2})\d{3,}(?!\d)/g, '$1$2')
    .replace(/(^|\s)B(?=[.,]?\d)/g, '$18')
    .replace(/^([$£€]|RM)?\s?(\d{1,4}) (\d{2})$/, '$1$2.$3')
    .replace(/\d[\d.,oOQDCcUu]+(?!(?!(SR|ZRL?|TX|[STZ])\b)[A-Za-z])/g, (run) => run.replace(/([.,])([\doOQDCcUu]{1,3})$/, (all, dot, tail) => dot + tail.replace(/[oOQDCcUu]/g, '0')).replace(/[oOQD](?=[\d.,])/g, '0'))
    .replace(/(^|\s)[S§](?=\d+[.,]\d{2}\b)/g, '$1$')
    .replace(/(?<=^|[\s$M])[oOQD](?=[.,]\d)/g, '0')
    .replace(/(?<=\d[.,]?)[lI|](?=[\d.,]|\b)/g, '1')
    .replace(/(?<=\d[.,])[sS](?=\d)/g, '5')
    .replace(/(?<=\d[.,]?)B(?=[\d.,])/g, '8')
    .replace(/(\d)([.,])\s+(\d{2,3})\b(?!\s*[.,\d])/g, '$1$2$3');
}

// Decides whether this receipt writes prices as 12.50 (2 places) or as 12,500 (none).
export function priceStyle(texts) {
  let cents = 0;
  let thousands = 0;
  let bare = 0;
  for (const text of texts) {
    if (/\d[/:-]\d+[/:-]\d/.test(text)) continue;
    if (/(^|[\s$])[1-9]\d{3,5}$/.test(mend(text)) && !/\b(tel|no|id|fax|reg)\b/i.test(text)) bare += 1;
    for (const [, , , digits] of mend(text).matchAll(NUMBER)) {
      if (/[.,]\s?\d{2}$/.test(digits)) cents += 1;
      else if (/^\d{1,3}([.,]\s?\d{3})+$/.test(digits)) thousands += 1;
    }
  }
  if (!cents && !thousands) return bare > 1 || texts.some((text) => /\bRp|\btunai\b|\bkembali/i.test(text)) ? 0 : 2;
  return thousands > cents ? 0 : 2;
}

function toMinor(digits, places) {
  const tidy = digits.replace(/\s/g, '');
  const tail = tidy.match(/[.,](\d{1,2})$/);
  const whole = Number((tail ? tidy.slice(0, tail.index) : tidy).replace(/[.,]/g, ''));
  if (!places) return whole;
  return whole * 100 + (tail ? Number(tail[1].padEnd(2, '0')) : 0);
}

export function findNumbers(text, places) {
  const found = [];
  for (const match of text.matchAll(NUMBER)) {
    const [raw, minusA, minusB, digits, minusC] = match;
    const start = match.index;
    const end = start + raw.length;
    const before = text.slice(Math.max(0, start - 4), start);
    const after = text.slice(end, end + 6);
    if (/^\s?%/.test(after)) continue;
    const measured = /^\s?(mm|cm|kg|gm?|ml|l|ltr|oz|pcs|inch|"|'')\b/i.test(after);
    const longUnit = /^\d+[.,]\d{4}$/.test(digits);
    const slipped = places === 2 && /^\d{1,3}[.,]\d{3}$/.test(digits); // 3.71 with the tax code read as one more digit
    const lostZero = !places && /^\d{1,3}[.,]\d{2}$/.test(digits); // 230,000 with its last digit cut off
    const hasCents = !longUnit && /[.,]\s?\d{2}$/.test(digits);
    const hasThousands = /^\d{1,3}([.,]\s?\d{3})+$/.test(digits);
    const plain = /^\d+$/.test(digits);
    const shortCents = places === 2 && /^\d+[.,]\d$/.test(digits) && /[$€£]|rm/i.test(raw); // $150.0
    found.push({
      start, end, digits, raw,
      value: toMinor(longUnit ? digits.slice(0, -2) : slipped ? digits.slice(0, -1) : lostZero ? `${digits}0` : digits, places) * (minusA || minusB || minusC || /^\(.*\)$/.test(raw.trim()) ? -1 : 1),
      whole: plain ? Number(digits) : null,
      plainPrice: !places && plain && digits.length >= 3 && digits.length <= 7 && digits[0] !== '0',
      isPrice: !measured && digits.replace(/\D/g, '').length < (places ? 9 : 10) && (places ? hasCents || longUnit || slipped || shortCents : hasThousands || lostZero || digits === '0'),
      slipped,
      unit: longUnit || /@\s*$/.test(before) || /^\s*(\/\s*(ea|pc|unit)|ea\b|each)/i.test(after),
      times: /[xX*]\s*$/.test(before) || /^\s?[xX*](?![a-z])/i.test(after),
      attached: /[A-Za-z&#/-]$/.test(before),
    });
  }
  return found;
}
