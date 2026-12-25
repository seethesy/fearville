// What CI's `prepare` job installs to format a pull request.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatterLock } from '../scripts/formatter-lock.mjs';

const at = (name: string) => `node_modules/${name}`;

void test('only the formatter and what it depends on is installed, exactly as locked', () => {
  const packages = {
    [at('oxfmt')]: {
      version: '1.0.0',
      integrity: 'sha512-a',
      dependencies: { pool: '2.0.0' },
      optionalDependencies: { '@oxfmt/linux': '1.0.0' },
    },
    [at('pool')]: { version: '2.0.0' },
    [at('@oxfmt/linux')]: { version: '1.0.0' },
  };
  const lock = {
    packages: { ...packages, [at('react')]: { version: '19.0.0' } },
  };
  const made = formatterLock({ devDependencies: { oxfmt: '1.0.0' } }, lock);
  assert.deepEqual(made.manifest.dependencies, { oxfmt: '1.0.0' });
  assert.deepEqual(made.lock.packages, { '': made.manifest, ...packages });
  assert.throws(
    () => formatterLock({ devDependencies: { oxfmt: '1.1.0' } }, lock),
    /differ on oxfmt/,
  );
});

void test('the repository’s own files give a formatter with checksums', () => {
  const { lock } = formatterLock(
    JSON.parse(readFileSync('package.json', 'utf8')),
    JSON.parse(readFileSync('package-lock.json', 'utf8')),
  );
  const installed = Object.entries(lock.packages).filter(([name]) => name);
  assert.ok(installed.length > 1);
  for (const [name, entry] of installed) assert.ok('integrity' in entry, name);
});
