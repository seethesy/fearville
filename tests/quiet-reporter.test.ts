// The unit test reporter fails the run on a fast-tier test that is too slow.
import test from 'node:test';
import assert from 'node:assert/strict';
import quietReporter from '../scripts/quiet-reporter.mjs';

async function report(name: string, seconds: number, nesting = 0) {
  const before = process.exitCode;
  async function* events() {
    yield {
      type: 'test:pass',
      data: { name, nesting, details: { duration_ms: seconds * 1000 } },
    };
  }
  let output = '';
  try {
    process.exitCode = 0;
    for await (const text of quietReporter(events(), 10)) output += text;
    return { output, exitCode: process.exitCode };
  } finally {
    process.exitCode = before;
  }
}

void test('a passing test over the limit fails the run and is told to join the slow tier', async () => {
  const { output, exitCode } = await report('deals every table', 11);
  assert.equal(exitCode, 1);
  assert.match(output, /^FAIL deals every table\n.*took 11\.0s.*"\[slow\]"/);
  assert.match(output, /unit: 0 passed, 1 failed/);
});

void test('a slow-tier test, a nested one and a quick one pass', async () => {
  for (const [name, seconds, nesting] of [
    ['deals every table [slow]', 40, 0],
    ['one table', 11, 1],
    ['deals one table', 9, 0],
  ] as const) {
    const { output, exitCode } = await report(name, seconds, nesting);
    assert.equal(exitCode, 0, name);
    assert.match(output, /^unit: 1 passed, 0 failed/, name);
  }
});
