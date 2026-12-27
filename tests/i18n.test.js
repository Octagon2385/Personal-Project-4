// Every word the app can show has a Malay translation, with the same gaps.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CHARGE_KINDS, DRINKS } from '../js/bill.js';
import { setLanguage, t } from '../js/i18n.js';
import { CURRENCIES } from '../js/money.js';
import { MS } from '../js/ms.js';

const root = join(import.meta.dirname, '..');
const known = (key) => assert.ok(Object.hasOwn(MS, key), `no Malay for: ${key}`);

test('every t() in the scripts is translated', () => {
  const files = readdirSync(join(root, 'js'), { recursive: true }).filter((file) => file.endsWith('.js'));
  const keys = files.flatMap((file) => [...readFileSync(join(root, 'js', file), 'utf8').matchAll(/\bt\(\s*('(?:[^'\\\n]|\\.)*'|"[^"\n]*")/g)].map(([, quoted]) => quoted.slice(1, -1)));
  assert.ok(keys.length > 100, 'the search for t() found too little');
  keys.forEach(known);
});

test('every word marked in index.html is translated', () => {
  const page = readFileSync(join(root, 'index.html'), 'utf8');
  const texts = [...page.matchAll(/<\w+[^>]*\sdata-t(?=[\s>])[^>]*>([^<]*)</g)].map(([, text]) => text.trim());
  const attributes = [...page.matchAll(/<\w+[^>]*\sdata-t-attr="([^"]+)"[^>]*>/g)].flatMap(([tag, names]) => names.split(' ').map((name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))[1]));
  assert.ok(texts.length > 10 && attributes.length > 10);
  [...texts, ...attributes, page.match(/<title>([^<]*)</)[1]].forEach(known);
});

test('names kept in tables are translated', () => {
  [...Object.values(CHARGE_KINDS), ...DRINKS.map(({ name }) => name), ...Object.values(CURRENCIES).map(({ name }) => name)].forEach(known);
});

test('a translation keeps the same gaps', () => {
  const gaps = (text) => (text.match(/\{\w+\}/g) || []).sort().join();
  Object.entries(MS).forEach(([english, malay]) => assert.equal(gaps(malay), gaps(english), english));
});

test('gaps are filled in both languages, once', () => {
  assert.equal(t('Add {name}', { name: '{n}' }), 'Add {n}');
  setLanguage('ms');
  assert.equal(t('Add {name}', { name: 'Aina' }), 'Tambah Aina');
  assert.equal(t('constructor'), 'constructor');
  setLanguage('en');
});
