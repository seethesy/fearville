// node:test reporter that prints failures and a one-line summary only.
// Used by `npm run test:unit`. Keeps agent and CI output small.
// Also fails the run when a test outside the slow tier takes too long.
import path from 'node:path';

/** Ends the name of a test in the slow tier (docs/testing.md). */
export const SLOW = '[slow]';
const FAST_LIMIT_MS = 10_000;

function tooSlow(data) {
  // A nested test is part of the top-level test that names its tier.
  return (
    data.nesting === 0 &&
    !data.name.includes(SLOW) &&
    data.details?.duration_ms > FAST_LIMIT_MS
  );
}

function fileOf(data) {
  return data.file
    ? path.relative(process.cwd(), data.file.replace(/^file:\/\//, ''))
    : '';
}

/** The error a test threw, without node:test's own wrapper. */
export function causeOf(error) {
  return error?.cause ?? error;
}

/** The first 30 lines of a failed test's error. */
export function errorText(error) {
  const cause = causeOf(error);
  return String(cause?.stack ?? cause?.message ?? cause ?? 'failed')
    .split('\n')
    .slice(0, 30)
    .join('\n');
}

export default async function* quietReporter(source) {
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  const started = Date.now();
  const failures = [];
  for await (const event of source) {
    const data = event.data;
    if (event.type === 'test:pass' && data.details?.type !== 'suite') {
      if (data.skip || data.todo) skipped++;
      else if (tooSlow(data)) {
        failed++;
        // `node --test` only sets the exit code for tests that failed.
        process.exitCode = 1;
        const where = fileOf(data);
        failures.push(
          `FAIL ${data.name}${where ? ` (${where})` : ''}\nPassed, but took ${(data.details.duration_ms / 1000).toFixed(1)}s. A fast-tier test has ${FAST_LIMIT_MS / 1000}s: make it faster, or move it to the slow tier by ending its name with "${SLOW}" (docs/testing.md).\n`,
        );
      } else passed++;
    } else if (event.type === 'test:fail' && data.details?.type !== 'suite') {
      failed++;
      const where = fileOf(data);
      failures.push(
        `FAIL ${data.name}${where ? ` (${where})` : ''}\n${errorText(data.details?.error)}\n`,
      );
    } else if (
      event.type === 'test:diagnostic' &&
      /^(Error|SyntaxError)/.test(data.message)
    ) {
      failures.push(`${data.message}\n`);
    }
  }
  for (const failure of failures) yield failure + '\n';
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  yield `unit: ${passed} passed, ${failed} failed${skipped ? `, ${skipped} skipped` : ''} (${seconds}s)\n`;
}
