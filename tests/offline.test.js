// The service worker keeps a list of files by hand. This checks the list against the folder.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';

const root = join(import.meta.dirname, '..');
const worker = readFileSync(join(root, 'sw.js'), 'utf8');
const listed = (name) => [...worker.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`))[1].matchAll(/'([^']+)'/g)].map(([, file]) => file);
const filesIn = (folder) => readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'));

test('every script and style is saved for offline use', () => {
  const saved = new Set(listed('FILES'));
  [...filesIn('js'), ...filesIn('css')].forEach((file) => assert.ok(saved.has(file), `${file} is missing from FILES in sw.js`));
});

test('nothing is listed that does not exist', () => {
  [...listed('FILES'), ...listed('FONTS')].forEach((file) => assert.ok(existsSync(join(root, file)), `${file} is listed in sw.js but does not exist`));
});

test('every module that is imported exists', () => {
  filesIn('js').forEach((file) => {
    const source = readFileSync(join(root, file), 'utf8');
    [...source.matchAll(/^import .* from '(\.[^']+)';/gm)].forEach(([, target]) => assert.ok(existsSync(join(root, file, '..', target)), `${file} imports ${target}`));
  });
});
