// What the words on a receipt mean, even when a letter or two came out wrong.

export const letterCount = (text) => (text.match(/[A-Za-zÀ-ɏ\u0E00-\u0E7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g) || []).length;

const PATTERNS = {
  subtotal: /\bsub\s*[-.]?\s*tota?l|\btotal\s*\(?\s*(excl|exclud|before|h\.?t\b)|\(?exclud\w*\s*gst\)?\s*sub|\bjumlah kecil|\bnet\s*sales?\b|\bzwischensumme|\bsous.?total|\b(item|food|bill)\s*total\b/i,
  rounding: /\bround(ing|ed)|\bround\s*(off|adj|up|down|:|$)|\bpembulatan|\brnd\.?\s*adj|\bbundaran|\bpenggenapan|\bpelarasan/i,
  service: /\bserv(ice|is|\.)?\s*\.?\s*(ch|chg|charges?|fee|caj)|\bsvc|\bsv?\.?\s*c(harge|hg|aj)\b|\bs\.?chg|\bser\.?\s*ch|\bsrv\.?\s*c|\bservice\s*(\(|:|@|\d|$)|\blayanan\b|\bcaj perkhidmatan|\bs\/c(harge)?\b|\bservicio\b|\bcoperto\b|\bservizio\b/i,
  tax: /\btax(es|\s?\d)?\b(?!\s*inv)|\b[ci]?g\.?[se5]\.?t\b|\bsgst\b|\b[s58]\.?[s5]\.?t\b|\bv\.?a\.?t\b|\bppn\b|\bp\.?\s?b\.?\s*-?\s?[1il]\b|\bpajak\b|\bcukai\b|\bpjk\b|\bi\.?v\.?a\b|\bm[wuv][s5]t\b|\bt\.?v\.?a\b|\bt\.?p[.,]?s\b|\bt\.?v\.?q\b|\bh\.?s\.?t\b/i,
  tip: /\btips?\b|\bgratuity\b|\bpourboire\b|\btrinkgeld\b|\bpropina\b/i,
  discount: /\bdis[ck](\b|on|\.)|\bpromo(tion)?\b|\bcoupon|\bkupon|\brebate|\bless\s*:|\bmember\s*(disc|price|save)|\bsavings?\b|\bhemat\b|\d\s*%\s*off\b|\brabatt?\b/i,
  total: /t[o0]ta[l1i]\b|\bttl\b|\btl\b|\btot\b|\bgrand\b|\bamount\s*(due|payable|to pay)|\bamt\s*(due|payable)|(?<!change\s*)\bdue\b\W*\D{0,3}\d|\bto\s*(be\s*)?pa(y|id)\b|\bnet\w?\s*(amount|amt)|\btagihan\b|\bgesamt|\bsumme\b|\bimporte\b|\bpayable\b|^\W*(amount|amt)\b[\s:.]*(rm|rp\.?|\$)?\s*\d|^\W*euro?\b\W*\d/i,
  payment: /\bcash\b|\btunai\b|\bvisa\b|\bmaster(card)?\b|\bcard\b|\bdebit\b|\bcredit\b|\bbaki\b|\btender\b|\bpaid\b|\bpay\b|\bbayar\b|\bamex\b|\btouch\s*'?n|\btng\b|\bgrab\s*pay|\be-?wallet|\bduit\s*now|\bnets\b|\bpaywave|\bkartu\b|\bkrt\b|\bedc\b|\bgo-?pay\b|\bovo\b|\bqris?\b|\bapple pay|\breceived\b|\bcontado\b|\befectivo\b|\btarjeta\b|\bcontant[ei]\b/i,
  change: /\bchange[d]?\b|\bkembali(an)?\b|\bbaki\b|\bcg\b/i,
  ignore: /\btotal\s*(no\.?\s*(of)?\s*)?(qty|quantity|items?\b|pcs|sav|pax|cover)|\bitem\s*count|^\s*items?\s*\d|\b(qty|items?|jml|jumlah\s*item)\s*(total|:|count|\()|\bno\.?\s*of\s*items?|\bpoints?\b|\btax(able)?\s*(amt|amount|code|summary|base)|\bgst\s*(summary|analysis|id|reg|no)|\bsst\s*(id|reg|no)|\btel(ephone)?\b|\bphone\b|\bfax\b|\binvoice\b|\binv\s*(no|#|:)|\breceipt\s*(no|#|:)|\bcashier\b|\bkasir\b|\bserver\b|\btable\s*(no|#|:|\d)|\bmeja\b|\bcovers?\s*[:\d]|\border\s*(no|#|:|id)|\btanggal\b|\btarikh\b|\bcheck\s*(no|#|:)|\bbill\s*(no|#|:)|\bterminal\b|\bpos\s*(no|#|:|\d)|\bbank acc/i,
  includedTax: /\binclud(es|ed)\b.*\b(gst|sst|tax|vat|ppn)|\b(gst|sst|tax|vat|ppn)\b.*\binclud|\bincl\.?\s*(of\s*)?\d+\s*%|\btermasuk\b/i,
};

// Words worth recognising even with a letter or two wrong.
const SMUDGED = [
  ['subtotal', ['SUBTOTAL'], 2],
  ['total', ['TOTAL', 'JUMLAH', 'SALDO'], 1],
  ['service', ['SERVICE'], 1],
  ['rounding', ['ROUNDING', 'PEMBULATAN'], 2],
  ['discount', ['DISCOUNT', 'DISKAUN', 'POTONGAN', 'VOUCHER'], 2],
  ['change', ['CHANGE', 'KEMBALI', 'KEMBALIAN'], 1],
  ['payment', ['PAYMENT', 'TENDERED', 'MASTERCARD'], 1],
];
// Paid without cash, so the amount is the total itself.
export const CARD = /\b(visa|master\s*(card)?|debit|credit|card|amex|nets|tng|touch\s*'?n|grab\s*pay|duit\s*now|e-?wallet|paywave|kartu|krt|edc|go-?pay|ovo|qris?|apple\s*pay)\b/i;
export const GROUP = /^\W*(foods?|beverages?|drinks?|desserts?|others?|makanan|minuman|snacks?|alcohol|liquor|beers?|wines?|bar|kitchen|misc\w*)\W*$/i;
const HEADING = /^(qty|qtv|oty|item|items|tem|iten|description|desc|price|amount|amt|total|unit|uom|disc|harga|jumlah|nama|menu|no|rm|rsp|sn|code|uprice|rate|tax|kuantiti|banyak|banyaknya)$/i;
export const GENERIC = /^(restaurants?|restoran|cafe|kafe|tax|invoice|receipt|resit|welcome|to|the|simplified|official|bill|cash|sale|sales|customer|copy|guest|check|order|dine|in|take|away|out|thank|you|table|reprint|duplicate|original)$/i;

export const CURRENCIES = [
  ['MYR', /\bRM\s*\d|\bRM\b|\bMYR\b|\bSDN\.?\s*BHD\b|\bSST\b|\bcukai\b/i],
  ['SGD', /\bS\$|\bSGD\b|\bPTE\.?\s*LTD\b|\bsingapore\b/i],
  ['IDR', /\bRp\.?\s*\d|\bIDR\b|\bPPN\b|\bPB\s*-?1\b|\bkembali/i],
  ['EUR', /€\s*\d|\d\s*€|\bEUR\b/i],
  ['GBP', /£\s*\d|\bGBP\b/i],
  ['THB', /฿|\bTHB\b|\bbaht\b/i],
  ['PHP', /₱|\bPHP\b/i],
  ['INR', /₹|\bINR\b|\bCGST\b|\bSGST\b/i],
  ['JPY', /円|\bJPY\b|[¥￥]\s*\d/i],
  ['KRW', /₩|\bKRW\b/i],
  ['VND', /₫|\bVND\b/i],
  ['AUD', /\bAUD\b|\bA\$|\bPTY\.?\s*LTD\b/i],
  ['HKD', /\bHKD\b|\bHK\$/i],
  ['TWD', /\bNT\$|\bTWD\b/i],
  ['USD', /\bUSD\b|\bUS\$/i],
];
export const WHOLE = new Set(['IDR', 'JPY', 'KRW', 'VND', 'TWD']);

const LOOKALIKE = { 0: 'O', 1: 'I', 5: 'S', 8: 'B', 6: 'G', '|': 'I', '!': 'I', ']': 'L' };
const lettersOnly = (word) => word.toUpperCase().replace(/[015868|!\]]/g, (mark) => LOOKALIKE[mark] || mark).replace(/[^A-Z]/g, '');

function editsBetween(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

// Worn print turns SUBTOTAL into SUBIUIAL: T, L and I look the same, and so do O, U and Q.
const outline = (word) => word.replace(/[TLJ]/g, 'I').replace(/[UQD]/g, 'O');
const OUTLINES = new Map(['TOTAL', 'SUBTOTAL', 'ROUNDING', 'DISCOUNT'].map((word) => [outline(word), word.toLowerCase()]));

function smudgedKind(text) {
  const words = text.split(/[\s:.,()/*-]+/).map(lettersOnly).filter((word) => word.length > 3);
  const worn = words.map((word) => OUTLINES.get(outline(word))).find(Boolean);
  if (worn) return worn;
  const pairs = words.map((word, i) => word + (words[i + 1] || ''));
  const joined = text.split(/\s+/).slice(0, 3).map(lettersOnly).join('');
  for (const [kind, targets, most] of SMUDGED) {
    for (const target of targets) {
      const reach = Math.min(most, Math.floor(target.length / 4));
      const pool = kind === 'subtotal' ? [...words, ...pairs, joined] : words;
      if (pool.some((word) => editsBetween(word, target, reach) <= reach)) return kind;
    }
  }
  return null;
}

export const PAYING = /\b(cash|card|visa|master|debit|credit|paid|pay|payment|by|amount|amt|received|tender(ed)?|no|type|number|acc(ount)?|tunai|bayar|kartu)\b/gi;

// "Pax: 4" counts the guests, but "BIRYANI (2 PAX)", "for 2 pax" and "PAKET 4 PAX  250.000" are dishes.
const SERVES = /(\(|\bfor)\s*\d+\s*pax\b|\d\s*pax\b.*\d[.,]\d{2,3}(?![\d.])/i;

// What a row of the receipt is: a dish is a 'line' until something says otherwise.
export function kindOf(text) {
  const words = text.split(/[\s:.,()/@&]+/).filter(Boolean);
  const headings = words.filter((word) => HEADING.test(word)).length;
  if (headings > 1 && !/\d[.,\s]\d|\d{3}/.test(text) && headings >= words.filter(letterCount).length * 0.5) return 'heading';
  const smudge = smudgedKind(text);
  if (PATTERNS.subtotal.test(text) || smudge === 'subtotal') return 'subtotal';
  if (PATTERNS.includedTax.test(text)) return 'included';
  if (PATTERNS.ignore.test(text) || (/\bpax\b/i.test(text) && !SERVES.test(text))) return 'ignore';
  if (PATTERNS.rounding.test(text)) return /tota?l/i.test(text) ? 'total' : 'rounding';
  const isTotal = PATTERNS.total.test(text) || smudge === 'total';
  if (isTotal && /\bexc?[lk]/i.test(text)) return 'subtotal';
  if (isTotal && !/\bi?nc?[lki1]|\blnc|\bwith|\bafter/i.test(text)) {
    if (/\bdisc/i.test(text)) return 'discount';
    if (PATTERNS.tax.test(text)) return 'tax';
  }
  if (isTotal && /\b(paid|tender(ed)?|received)\b/i.test(text) && !/\bto\s*be\b/i.test(text)) return 'payment';
  if (isTotal && !/^\s*\d+\s*[xX]?\s+[a-z]/i.test(text)) return 'total';
  if (PATTERNS.service.test(text) && !/\bservice\s*tax/i.test(text)) return 'service';
  if (PATTERNS.tax.test(text)) return 'tax';
  if (/\bcharges?\b/i.test(text)) return 'service'; // takeaway, packaging and corkage charges
  if (PATTERNS.tip.test(text)) return 'tip';
  if (PATTERNS.change.test(text)) return 'change';
  if (PATTERNS.payment.test(text)) return 'payment';
  if (PATTERNS.discount.test(text)) return 'discount';
  return smudge || 'line';
}
