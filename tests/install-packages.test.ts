// The part of the packages that a CI job installs is enough for what it runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { JOBS, neededPackages } from '../scripts/install-packages.mjs';
import { importsOf } from '../scripts/select-unit.mjs';

const at = (...names: string[]) =>
  names.map((name) => `node_modules/${name}`).join('/');

void test('a part holds what the named packages need, each from where it finds it, and nothing else', () => {
  const packages: Parameters<typeof neededPackages>[1] = {
    '': {},
    [at('runner')]: {
      version: '1.0.0',
      dependencies: { core: '^2.0.0', pool: '1.0.0' },
      optionalDependencies: { 'not-in-the-lockfile': '1.0.0' },
    },
    [at('runner', 'core')]: { version: '2.0.0', dependencies: { pool: '1' } },
    [at('core')]: { version: '1.0.0' },
    [at('pool')]: { version: '1.0.0', peerDependencies: { '@a/peer': '3' } },
    [at('@a/peer')]: { version: '3.0.0' },
    [at('react')]: { version: '19.0.0' },
  };
  assert.deepEqual(Object.keys(neededPackages(['runner'], packages)), [
    at('@a/peer'),
    at('pool'),
    at('runner'),
    at('runner', 'core'),
  ]);
  assert.throws(() => neededPackages(['gone'], packages), /has no .*gone/);
});

void test('browser specs and their runner import only packages the browser job installs', () => {
  const files = new Set([
    'playwright.config.ts',
    'scripts/local-api-test-server.mjs',
    'scripts/run-browser.mjs',
    ...readdirSync('tests/browser')
      .filter((name) => name.endsWith('.ts'))
      .map((name) => `tests/browser/${name}`),
  ]);
  const imported = new Map<string, string>();
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const next of importsOf(file, source))
      if (existsSync(next)) files.add(next);
    const bare =
      /^(?:import|export)\s+(?!type\s)(?:[\w*{][^'";]*?\sfrom\s+)?['"]([^.'"][^'"]*)['"]/gm;
    for (const [, name] of source.matchAll(bare))
      if (!isBuiltin(name))
        imported.set(name.match(/^(?:@[^/]+\/)?[^/]+/)![0], file);
  }
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  const installed = neededPackages(JOBS.browser, lock.packages);
  assert.ok(imported.has('@playwright/test') && imported.has('miniflare'));
  assert.deepEqual(
    [...imported].filter(([name]) => !installed[at(name)]),
    [],
    'add the package to JOBS in scripts/install-packages.mjs',
  );
});
