import assert from 'node:assert/strict';
import { globSync, readFileSync, readdirSync, statSync } from 'node:fs';
import test from 'node:test';

const files = readdirSync('public').filter((f) => f.startsWith('fearville-'));
const code = globSync('{app,components,lib}/**/*.{ts,tsx,css}').map((path) =>
  readFileSync(path, 'utf8'),
);
const used = new Set(
  code.flatMap((text) =>
    [...text.matchAll(/\/(fearville-[\w-]+\.(?:png|webp|svg))/g)].map(
      (m) => m[1],
    ),
  ),
);

void test('every logo file the code asks for exists, and none is left unused', () => {
  assert.ok(used.size > 0);
  assert.deepEqual([...used].sort(), files.sort());
});

void test('no logo file is larger than 100 kB', () => {
  for (const file of files)
    assert.ok(statSync('public/' + file).size < 100_000, file);
});
