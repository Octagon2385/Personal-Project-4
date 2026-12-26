import test from 'node:test';
import assert from 'node:assert/strict';
import { allocate, format, homeCurrency, parseAmount } from '../js/money.js';

const sum = (list) => list.reduce((a, b) => a + b, 0);

test('parts always add up to the amount', () => {
  for (let round = 0; round < 3000; round += 1) {
    const amount = Math.round((Math.random() - 0.3) * 10 ** (1 + Math.random() * 8)) || 0;
    const weights = Array.from({ length: 1 + Math.floor(Math.random() * 12) }, () => (Math.random() < 0.2 ? 0 : Math.ceil(Math.random() * 50000)));
    const parts = allocate(amount, weights);
    if (sum(weights)) assert.equal(sum(parts), amount, `${amount} by ${weights}`);
    parts.forEach((part, i) => {
      if (!weights[i]) assert.equal(part, 0, 'someone with no share pays nothing');
      if (sum(weights)) assert.ok(Math.abs(part - (amount * weights[i]) / sum(weights)) < 1 + 1e-6, 'nobody is more than one sen out');
    });
  }
});

test('ten ringgit between three people', () => {
  assert.deepEqual(allocate(1000, [1, 1, 1]), [334, 333, 333]);
  assert.deepEqual(allocate(-1000, [1, 1, 1]), [-334, -333, -333]);
  assert.deepEqual(allocate(500, [0, 0]), [0, 0]);
});

test('typed amounts', () => {
  const cases = [['12.5', 'MYR', 1250], ['12', 'MYR', 1200], ['1,234.50', 'MYR', 123450], ['12,50', 'EUR', 1250], ['1.234,50', 'EUR', 123450], ['1,234', 'MYR', 123400], ['.5', 'MYR', 50],
    ['45.000', 'IDR', 45000], ['45,000', 'IDR', 45000], ['1500', 'JPY', 1500], ['RM 8.90', 'MYR', 890], ['-2.00', 'MYR', -200], ['0', 'MYR', 0], ['', 'MYR', null], ['abc', 'MYR', null], ['12.', 'MYR', 1200], ['1,234,567.89', 'USD', 123456789]];
  cases.forEach(([text, currency, want]) => assert.equal(parseAmount(text, currency), want, `${text} ${currency}`));
});

test('amounts as people write them', () => {
  assert.equal(format(1250, 'MYR'), 'RM\u00a012.50');
  assert.equal(format(-200, 'MYR'), '-RM\u00a02.00');
  assert.equal(format(45000, 'IDR'), 'Rp\u00a045.000');
  assert.equal(format(123456, 'USD'), '$1,234.56');
  assert.equal(format(1500, 'JPY'), '¥1,500');
});

test('a sensible currency for where the phone is', () => {
  assert.equal(homeCurrency('Asia/Kuala_Lumpur', 'en-GB'), 'MYR');
  assert.equal(homeCurrency('Asia/Singapore', 'en-US'), 'SGD');
  assert.equal(homeCurrency('Europe/Berlin', 'de-DE'), 'EUR');
  assert.equal(homeCurrency('Etc/UTC', 'en-MY'), 'MYR');
  assert.equal(homeCurrency('Etc/UTC', 'xx'), 'USD');
});
