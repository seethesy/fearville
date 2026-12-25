// A browser spec never waits a fixed time: too short fails on a slow
// machine, too long is paid on every run. It waits for what it expects, or
// moves the page's clock (`passTime` in tests/browser/support.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const FOLDER = 'tests/browser';

/** The lines of `text`, a file at `path`, that wait a fixed time. */
const fixedWaits = (path: string, text: string) =>
  text
    .split('\n')
    .flatMap((line, i) =>
      line.includes('waitForTimeout')
        ? [`${path}:${i + 1}: ${line.trim()}`]
        : [],
    );

void test('no browser spec waits a fixed time', () => {
  const files = readdirSync(FOLDER, { encoding: 'utf8', recursive: true })
    .filter((name) => name.endsWith('.ts'))
    .map((name) => `${FOLDER}/${name.split('\\').join('/')}`);
  assert.ok(files.length > 0);
  assert.deepEqual(
    files.flatMap((path) => fixedWaits(path, readFileSync(path, 'utf8'))),
    [],
    'expect the condition, or move the clock with passTime (docs/testing.md, Time in browser specs)',
  );
});

void test('a fixed wait is reported with its file and line', () => {
  assert.deepEqual(
    fixedWaits(
      'tests/browser/a.spec.ts',
      'await a();\n  await page.waitForTimeout(300);\n',
    ),
    ['tests/browser/a.spec.ts:2: await page.waitForTimeout(300);'],
  );
});
