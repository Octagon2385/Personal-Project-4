import test from 'node:test';
import assert from 'node:assert/strict';
import { mend, priceStyle } from '../js/scan/numbers.js';
import { parseReceipt } from '../js/scan/receipt.js';

// Lays text out the way the reader reports it. Each row is written "name | quantity | price",
// and "77.~000" is one number seen as two boxes. `lift` is how far the paper carries a row up or down
// by the time it reaches the right-hand side.
function laidOut(rows, lift = () => 0) {
  return rows.flatMap((row, index) => {
    const parts = row.split('|').map((text) => text.trim());
    return parts.flatMap((part, i) => {
      if (!part) return [];
      let left = i === 0 ? 0 : i === parts.length - 1 ? 700 - part.length * 10 : 360 + i * 70;
      return part.split('~').map((text) => {
        const width = text.length * 10;
        const y = (x) => index * 34 + (lift(index) * x) / 700;
        const quad = [[left, y(left)], [left + width, y(left + width)], [left + width, y(left + width) + 22], [left, y(left) + 22]];
        left += width + 5;
        return { text, digits: '', confidence: 0.97, quad };
      });
    });
  });
}
const printed = (...rows) => laidOut(rows);
const read = (...rows) => parseReceipt(printed(...rows), 'MYR');
const dishes = (bill) => bill.items.map(({ name, quantity, price }) => [quantity, name, price]);
const charges = (bill) => bill.charges.map(({ kind, price }) => [kind, price]);

test('a restaurant receipt with service, tax and rounding', () => {
  const bill = read(
    'KEDAI MAKAN SERI PAGI', 'No. 12, Jalan Mawar', 'Tel: 03-1234 5678', 'Table: 7 | Pax: 4', 'Qty Item | Amount (RM)',
    '2 Nasi Lemak Ayam | 25.80', '1 Teh Tarik | 3.90', '1 Laksa | 14.50',
    'Subtotal | 44.20', 'Service Charge 10% | 4.42', 'SST 6% | 2.92', 'Rounding | 0.01', 'Total | 51.55', 'VISA | 51.55',
  );
  assert.equal(bill.merchant, 'KEDAI MAKAN SERI PAGI');
  assert.equal(bill.currency, 'MYR');
  assert.deepEqual(dishes(bill), [[2, 'Nasi Lemak Ayam', 2580], [1, 'Teh Tarik', 390], [1, 'Laksa', 1450]]);
  assert.deepEqual(charges(bill), [['service', 442], ['tax', 292], ['rounding', 1]]);
  assert.equal(bill.total, 5155);
  assert.ok(bill.exact);
});

test('a dish that says how many people it serves is still a dish', () => {
  const bill = read(
    'CAFE COLOMBO', 'Table No: A5 | Cover: 3', 'QTY ITEM | RM', '*** Dine In ***',
    '1 DOLPHIN KOTTU | 34.00', '1 CHICKEN DUM BIRYANI (2 PAX) | 52.00', '1 SPRITZER STILL 550ML | 5.00',
    '3 SubTotal | 91.00', 'Service Charge@10%: | 9.10', 'Service Tax@6%: | 5.46', 'Rounding Adj | -0.01', 'Net Total | 105.55', 'MBB DEBIT CARD | 105.55',
  );
  assert.deepEqual(dishes(bill), [[1, 'DOLPHIN KOTTU', 3400], [1, 'CHICKEN DUM BIRYANI (2 PAX)', 5200], [1, 'SPRITZER STILL 550ML', 500]]);
  assert.equal(bill.total, 10555);
  assert.ok(bill.exact);
  const rupiah = read('PAKET 4 PAX | 250.000', 'Es Teh | 8.000', 'Total | 258.000');
  assert.deepEqual(rupiah.items.map(({ price }) => price), [250000, 8000]);
  const twoLines = read('Set Dinner for 2 pax', '1 x 52.00 | 52.00', 'Latte | 12.00', 'Total | 64.00');
  assert.deepEqual(dishes(twoLines), [[1, 'Set Dinner for 2 pax', 5200], [1, 'Latte', 1200]]);
});

test('a count of guests is not a dish', () => {
  for (const guests of ['Pax: 4', 'Pax 4 | 28.12.2026', '4 pax', 'Dine In 4 pax', 'Dine In 4 pax | 28.12.2026', 'Dine In 4 pax | 1:08 PM']) {
    const bill = read('KEDAI SERI', guests, 'Latte | 12.00', 'Mocha | 13.00', 'Total | 25.00');
    assert.deepEqual(dishes(bill), [[1, 'Latte', 1200], [1, 'Mocha', 1300]], guests);
    assert.equal(bill.merchant, 'KEDAI SERI', guests);
  }
});

test('a dish named like a receipt detail comes back when the total needs it', () => {
  const around = (...hidden) => read('KEDAI SERI', '1 Latte | 12.00', ...hidden, '1 Mocha | 13.00', 'Subtotal | 77.00', 'SST 6% | 4.62', 'Total | 81.62');
  for (const name of ['Tel Aviv Hummus', 'Chef Table 5 Course', 'Points Burger', 'Item (Large) Fries', 'Terminal 1 Coffee', 'Made to Order: Omelette', 'Nasi Termasuk Teh O', 'Buffet Pax']) {
    const bill = around(`1 ${name} | 52.00`);
    assert.deepEqual(dishes(bill), [[1, 'Latte', 1200], [1, name, 5200], [1, 'Mocha', 1300]], name);
    assert.ok(bill.exact, name);
  }
  assert.deepEqual(around('1 Points Burger | 30.00', '2 Tel Aviv Hummus | 22.00').items.map(({ price }) => price), [1200, 3000, 2200, 1300]);
  const top = read('KEDAI SERI', '1 Points Burger | 52.00', '1 Latte | 12.00', 'Total | 64.00');
  assert.deepEqual(dishes(top), [[1, 'Points Burger', 5200], [1, 'Latte', 1200]]);
});

test('a priced receipt detail stays out when the bill does not need it', () => {
  const detail = (total) => read('KEDAI SERI', '1 Latte | 12.00', 'Points earned | 5.00', '1 Mocha | 13.00', `Total | ${total}`);
  for (const total of ['25.00', '40.00']) assert.deepEqual(detail(total).items.map(({ price }) => price), [1200, 1300], total);
  assert.ok(detail('25.00').exact);
  assert.ok(!detail('40.00').exact);
});

test('the amount to pay is the one after rounding', () => {
  const glued = read('Seed Bread | RM4.15 ST', 'Discount | RM-0.20', 'Mochi | RM3.33 ST', 'Total(Incl GST,0%) | RM7.28', 'Rounding | RMO.02', 'Grand TotalRM7.30', 'Total Paid | RM10.00', 'Change | RM2.70');
  assert.equal(glued.total, 730);
  assert.deepEqual(charges(glued), [['discount', -20], ['rounding', 2]]);
  assert.ok(glued.exact);
  const toBePaid = read('SR RED POLE | 2.99 | 2.99', 'Total | 2.99', 'Rounding Adjustment: | 0.01', 'Amount To Be Paid : | 3.00', 'Cash Received : | 3.00');
  assert.equal(toBePaid.total, 300);
  assert.deepEqual(charges(toBePaid), [['rounding', 1]]);
});

test('prices without cents, with service and tax', () => {
  const bill = read('WARUNG BU SRI', '2 Nasi Goreng | 50.000', 'Es Teh | 8.000', 'Subtotal | 58.000', 'PB1 10% | 5.800', 'Total | 63.800', 'Tunai | 100.000', 'Kembali | 36.200');
  assert.equal(bill.currency, 'IDR');
  assert.deepEqual(dishes(bill), [[2, 'Nasi Goreng', 50000], [1, 'Es Teh', 8000]]);
  assert.equal(bill.total, 63800);
  assert.ok(bill.exact);
});

test('group totals between and after the dishes are not dishes', () => {
  const between = read('1 BLACKCURRANT | 32,000', '1 SPRITE | 32,000', '** BEVERAGE | 64,000', '1 GRILLED SQUID | 85,000', '1 DINNER FOR 2 | 129,000', '* FOOD | 214,000', 'SUBTTL | 278,000', 'Service Charge | 22,240', 'TAX | 30,024', 'TOTAL | 330,264');
  assert.deepEqual(between.items.map(({ price }) => price), [32000, 32000, 85000, 129000]);
  assert.deepEqual(charges(between), [['service', 22240], ['tax', 30024]]);
  assert.ok(between.exact);
  const after = read('UDANG | 432,000', 'AYAM | 108,000', 'ICED TEA | 60,000', 'NASI PUTIH | 70,000', 'FOOD | 540,000', 'BEVERAGES | 60,000', 'OTHERS | 70,000', 'SUBTOTAL | 670,000', 'SERVICE CHARGE | 40,200', 'Tax 10% | 71,020', 'TOTAL | 781,220');
  assert.deepEqual(after.items.map(({ price }) => price), [432000, 108000, 60000, 70000]);
  assert.equal(after.total, 781220);
  assert.ok(after.exact);
});

test('two dishes at the same price are both kept', () => {
  const bill = read('Latte | 12.00', 'Mocha | 12.00', 'Total | 24.00');
  assert.deepEqual(bill.items.map(({ price }) => price), [1200, 1200]);
  assert.ok(bill.exact);
});

test('numbers the reader split in two are joined', () => {
  assert.equal(mend('40 .000'), '40.000');
  assert.equal(mend('250 ,690'), '250,690');
  assert.equal(mend('12 .50'), '12.50');
  assert.equal(mend('.20,000'), '20,000');
  assert.equal(mend('.50'), '0.50');
  assert.equal(mend('Grand TotalRM28.20'), 'Grand Total RM28.20');
  const bill = read('3 Nasi Putih | 30.000', 'Ayam Pop | 40 .000', 'Teh Es | 7.000', 'TL | 77.~000');
  assert.deepEqual(bill.items.map(({ price }) => price), [30000, 40000, 7000]);
  assert.equal(bill.total, 77000);
  assert.ok(bill.exact);
});

test('marks printed beside the price are ignored', () => {
  const bill = read('1 TAHU GORENG | 28,000 | o', '1 CAK WE | 17,000 | H', 'Log Cake | 2x | 105,000 | 210,000 | TRA', 'Sub Total | 255,000 | E', 'PB1 10.0% | 25,500 | O', 'Grand Total | 280,500 | 0');
  assert.deepEqual(dishes(bill), [[1, 'TAHU GORENG', 28000], [1, 'CAK WE', 17000], [2, 'Log Cake', 210000]]);
  assert.equal(bill.total, 280500);
  assert.ok(bill.exact);
});

test('a quantity printed above its dish belongs to that dish', () => {
  const bill = read('2 | 20.000', 'BUBUR AYAM | 40.000', '2 | 3.000', 'PUYUH | 6.000', '3 | 3.000', 'SATE HATI | 9.000', 'TOTAL | 55.000', 'CASH | 55.000');
  assert.deepEqual(dishes(bill), [[2, 'BUBUR AYAM', 40000], [2, 'PUYUH', 6000], [3, 'SATE HATI', 9000]]);
  assert.ok(bill.exact);
});

test('a quantity printed below its dish belongs to that dish', () => {
  const bill = read('Roti Canai | 6.00', '4 x 1.50', 'Teh O Ais | 2.50', '1 x 2.50', 'Total | 8.50');
  assert.deepEqual(dishes(bill), [[4, 'Roti Canai', 600], [1, 'Teh O Ais', 250]]);
  assert.ok(bill.exact);
});

test('names on the line above their price', () => {
  const bill = read('Description | Amount', 'NASI GORENG KAMPUNG', '2 x 9.50 | 19.00', 'SIRAP BANDUNG', '1 x 3.20 | 3.20', 'Total | 22.20');
  assert.deepEqual(dishes(bill), [[2, 'NASI GORENG KAMPUNG', 1900], [1, 'SIRAP BANDUNG', 320]]);
  assert.ok(bill.exact);
});

test('a dish that looks like a charge is put back when the sum needs it', () => {
  const stray = read('1 MEATBALL PASTA | 79,000', '1 | TRUFFLE CREAM | 77,000', 'SERVICE | 1 | EARL GREY MILK TEA | 59,000', 'SUBTTL | 215,000', 'Service Charge 6% | 12,900', 'TAX 10% | 22,790', 'TOTAL | 250,690');
  assert.deepEqual(stray.items.map(({ price }) => price), [79000, 77000, 59000]);
  assert.deepEqual(charges(stray), [['service', 12900], ['tax', 22790]]);
  const dash = read('BAKSO BUNGKUS | 15.000', '6 GORENGAN | -6,000', 'TOTAL | 21.000', 'CASH | 30.000', 'CHANGE | 9.000');
  assert.deepEqual(dash.items.map(({ price }) => price), [15000, 6000]);
  assert.equal(dash.total, 21000);
});

test('an amount printed just above its label', () => {
  const bill = read('BBQ Chicken | 41,000', 'Iced Tea | 9,000', '| 50,000', 'Total...', 'Cash | 100,000');
  assert.deepEqual(bill.items.map(({ price }) => price), [41000, 9000]);
  assert.equal(bill.total, 50000);
});

test('a total printed twice is trusted even when dishes are missing', () => {
  const bill = read('ROLLER | 6.00', 'REFILL | 4.00', 'Total Sales Inclusive GST @6% | 47.00', 'Final Total | 47.00', 'CASH | 47.00', 'CHANGE | 0.00');
  assert.equal(bill.total, 4700);
  assert.equal(bill.exact, false);
});

test('the money handed over is never taken for the total by changing a price', () => {
  const bill = read('2 BAKSO | 15.00', 'KERUPUK | 6.00', 'CASH | 36.00');
  assert.deepEqual(bill.items.map(({ price }) => price), [1500, 600]);
  assert.equal(bill.exact, false);
});

test('prices carried a line away by bent paper find their dish again', () => {
  const rows = ['1 Cheeseburger | 12.70', '1 Fries | 6.90', '1 Lemonade | 5.85', 'Subtotal | 25.45', 'Tax 6% | 1.53', 'Amount Due | 26.98', 'Visa | 26.98', 'Change | 0.00'];
  for (const lift of [0, 12, -12, 30, -30]) {
    const bill = parseReceipt(laidOut(rows, () => lift), 'MYR');
    assert.deepEqual(bill.items.map(({ price }) => price), [1270, 690, 585], `lift ${lift}`);
    assert.equal(bill.total, 2698, `lift ${lift}`);
    assert.ok(bill.exact, `lift ${lift}`);
  }
  // The further down, the more it bends.
  const curled = parseReceipt(laidOut(rows, (index) => index * 4), 'MYR');
  assert.equal(curled.total, 2698);
  assert.ok(curled.exact);
});

test('a rounding line decides the total even when the last line is misread', () => {
  const bill = read('SALAD | 28.00', 'KATSU | 46.68', 'Total | 74.68', 'Service Chg 10% | 7.47', 'GST | 4.93', 'Grand Total | 87.08', 'Rounding Adjustment | 0.02', 'Net Total | 87.16');
  assert.equal(bill.total, 8710);
  assert.deepEqual(charges(bill), [['service', 747], ['tax', 493], ['rounding', 2]]);
});

test('a discount between two totals counts, a coupon under the last one is a payment', () => {
  const discount = read('KATSU | 82.00', 'RAMEN | 51.00', 'Total | 133.00', 'Discount | 13.30', 'Total | 119.70', 'Cash | 120.00', 'Change | 0.30');
  assert.equal(discount.total, 11970);
  assert.deepEqual(charges(discount), [['discount', -1330]]);
  const smudged = read('KATSU | 82.00', 'RAMEN | 51.00', 'Total | 133.00', 'OIS00WT | 13.30', 'LOTAN | 119.70', 'Cash | 120.00', 'Change | 0.30');
  assert.equal(smudged.total, 11970);
  assert.deepEqual(charges(smudged), [['discount', -1330]]);
  const coupon = read('KATSU | 82.00', 'RAMEN | 51.00', 'Total | 133.00', 'Coupon | 50.00', 'Cash | 83.00');
  assert.equal(coupon.total, 13300);
});

test('tax that is only mentioned at the bottom', () => {
  const extra = read('1 Cola Light | 2.95', '1 Beef & Egg | 3.00', '1 Flurry | 5.35', 'Eat-In Total (incl Tax) | 11.98', 'Rounding Adjust | 0.02', 'Total Rounded | 12.00', 'Cash | 20.00', 'Change | 8.00', 'TOTAL INCLUDES 6% TAX OF | 0.68');
  assert.equal(extra.total, 1200);
  assert.deepEqual(charges(extra).sort(), [['rounding', 2], ['tax', 68]]);
  const within = read('Laksa | 10.60', 'Teh | 2.12', 'Total | 12.72', 'Includes 6% SST | 0.72');
  assert.equal(within.total, 1272);
  assert.deepEqual(charges(within), []);
});

test('columns after the price, and unit prices on their own line', () => {
  const classes = read('1 Mineral Water | 2.50 | 2.50 | 9', '3 Souvlaki | 2.00 | 6.00 | 9', 'TOTAL | 8.50');
  assert.deepEqual(dishes(classes), [[1, 'Mineral Water', 250], [3, 'Souvlaki', 600]]);
  const each = read('1 Cup | 14.00', '2 The Drifter | 29.00', '@ 14.50', '1 Slider | 18.00', 'Total | 61.00');
  assert.deepEqual(dishes(each), [[1, 'Cup', 1400], [2, 'The Drifter', 2900], [1, 'Slider', 1800]]);
  assert.ok(each.exact);
});

test('totals with no cents, no label, or worn print', () => {
  const whole = read('BUTTER DOSA | 54.28', 'SWEET LASSI | 44.76', 'Sub Total | 99.04', 'SGST 2.5% | 2.48', 'CGST 2.5% | 2.48', 'Total | 104');
  assert.equal(whole.total, 10400);
  assert.ok(whole.exact);
  const bare = read('2 COPA RIOJA | 4.00', '2 CAFE CON LECHE | 2.40', '1 SALMOREJO | 14.50', '| 20.90', 'GRACIAS');
  assert.equal(bare.total, 2090);
  assert.ok(bare.exact);
  const worn = read('ROTI BAKAR | 2.28', 'SUBIUIAL | 2.28', 'IUIAL | 2.28', 'RUUNDINC | 0.02', 'CASH | 5.00', 'CHANGE | 2.70');
  assert.deepEqual(dishes(worn), [[1, 'ROTI BAKAR', 228]]);
  assert.equal(worn.total, 230);
});

test('one unreadable price is worked out from the total', () => {
  const dotless = read('1 CHOLE BHATURE | 28.00', '1 COCA COLA | 500', 'TOTAL | 33.00', 'Cash | 33.00');
  assert.deepEqual(dishes(dotless), [[1, 'CHOLE BHATURE', 2800], [1, 'COCA COLA', 500]]);
  const smeared = read('1 SAUSAGE BUN | 19,000', '1 MATCHA SPREAD | 52,000', '1 CHOCO SPREAD | i2,000', 'TOTAL | 123,000', 'CARD | 123,000');
  assert.deepEqual(smeared.items.map(({ name, price }) => [name, price]), [['SAUSAGE BUN', 19000], ['MATCHA SPREAD', 52000], ['CHOCO SPREAD', 52000]]);
  const dollar = read('Focaccia | $16.90', 'Burger | $14.90', 'Chicken | 525.90', 'Total | $57.70');
  assert.deepEqual(dollar.items.map(({ price }) => price), [1690, 1490, 2590]);
  assert.ok(dollar.exact);
});

test('a card slip has a total and no dishes', () => {
  const bill = read('CRAB & PASTA HOUSE', 'VISA - SWIPE', 'CREDIT SALE', 'AMOUNT | $83.51', 'TIP | ______', 'TOTAL | $97.71', 'APPROVED | 100.21');
  assert.deepEqual(bill.items, []);
  assert.equal(bill.total, 9771);
});

test('names keep every letter', () => {
  const bill = read('1 CHICKEN PARM 12.50', '1 BURGERS 9.00', '1 CARD NIGHT PLATTER | 20.00', 'Total | 41.50');
  assert.deepEqual(dishes(bill), [[1, 'CHICKEN PARM', 1250], [1, 'BURGERS', 900], [1, 'CARD NIGHT PLATTER', 2000]]);
});

test('a total that cannot be read is not made up', () => {
  const bill = read('Soft Drink | 2.00', 'Hibachi Chicken | 8.95', 'Subtotal | 10.95', 'Tax | #', 'Total | S1.B?');
  assert.equal(bill.exact, false);
});

test('prices with and without cents are told apart', () => {
  assert.equal(priceStyle(['Nasi 12.50', 'Teh 3.00', 'Total 15.50']), 2);
  assert.equal(priceStyle(['Nasi 12.500', 'Teh 3.000', 'Total 15.500']), 0);
  assert.equal(priceStyle(['Wed 01/02/2026 12:30', 'Ramen 1200', 'Gyoza 480', 'Total 1680']), 0);
  assert.equal(priceStyle([]), 2);
});

test('nothing readable still gives an empty bill', () => {
  for (const lines of [[], printed(''), printed('HELLO'), printed('Total'), printed('| 5.00'), printed('Total | 12.00')]) {
    const bill = parseReceipt(lines, 'MYR');
    assert.ok(Array.isArray(bill.items) && Array.isArray(bill.charges));
    assert.equal(bill.exact, false);
  }
});

test('any jumble of text is read without failing, and quickly', () => {
  const words = ['Total', 'SUBTOTAL', 'Service 10%', 'SST', 'Rounding', '12.50', '-3.00', '1,200', '0', 'x', '2 x 5.00', 'Nasi', 'RM', '%', '...', '((', '9'.repeat(40), 'CASH', 'Change', 'Disc 5%', '5.00 5.00', '🍜', '税 10%'];
  const pick = () => words[Math.floor(Math.random() * words.length)];
  for (let round = 0; round < 400; round += 1) {
    const rows = Array.from({ length: Math.floor(Math.random() * 40) }, () => Array.from({ length: 1 + Math.floor(Math.random() * 4) }, pick).join(' | '));
    const bill = read(...rows);
    for (const { price, quantity, name } of bill.items) {
      assert.ok(Number.isFinite(price) && price > 0 && Number.isInteger(price), `${price} in ${rows.join(' / ')}`);
      assert.ok(Number.isInteger(quantity) && quantity > 0 && name, `${quantity} x "${name}" in ${rows.join(' / ')}`);
    }
    for (const { price } of bill.charges) assert.ok(Number.isInteger(price), `${price} in ${rows.join(' / ')}`);
    if (bill.exact) assert.equal([...bill.items, ...bill.charges].reduce((sum, { price }) => sum + price, 0), bill.total, rows.join(' / '));
  }
  const started = performance.now();
  read(...Array.from({ length: 200 }, (_, i) => `Dish ${i} | ${i % 9} | ${(i * 1.37).toFixed(2)}`), 'Total | 9.99');
  assert.ok(performance.now() - started < 1500);
});
