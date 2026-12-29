import test from 'node:test';
import assert from 'node:assert/strict';
import { browserSummary } from '../scripts/browser-summary.mjs';
import {
  listItem,
  publicLine,
  readFailures,
} from '../scripts/test-failures.mjs';

/** The same lines as GitHub returns them in a job's log. */
const asJobLog = (text: string) =>
  text
    .split('\n')
    .map((line) => `2026-12-19T15:44:32.4911195Z ${line}`)
    .join('\r\n');

void test('failing tests are read from the unit runner’s log', () => {
  const log = `typecheck: ok (12.9s)
unit: FAILED (41.6s)
FAIL the Nightstalker’s glimpse (at night) waits (tests/hof-bodydouble-pastor.test.ts)
AssertionError [ERR_ASSERTION]: Expected "actual" not to be strictly deep-equal to:

[
  'Body Double'
]

    at TestContext.<anonymous> (file:///home/runner/work/fearville/fearville/tests/hof-bodydouble-pastor.test.ts:459:10)

FAIL every state builds (tests/admin-browse.test.ts)
Passed, but took 11.0s. A fast-tier test has 10s: make it faster.

unit: 1029 passed, 2 failed (41.5s)
##[error]Process completed with exit code 1.`;
  assert.deepEqual(readFailures(asJobLog(log)), [
    {
      flaky: false,
      name: 'the Nightstalker’s glimpse (at night) waits',
      where: 'tests/hof-bodydouble-pastor.test.ts:459',
      error:
        'AssertionError [ERR_ASSERTION]: Expected "actual" not to be strictly deep-equal to:',
    },
    {
      flaky: false,
      name: 'every state builds',
      where: 'tests/admin-browse.test.ts',
      error:
        'Passed, but took 11.0s. A fast-tier test has 10s: make it faster.',
    },
  ]);
});

void test('a failing suite is read from the integration runner’s log, past Node’s preamble', () => {
  const log = `PASS square-integration (7.5s)
FAIL accounts-integration (0.4s)
Ran in lane1; its server log is work/integration-logs/server-lane1.log.
node:internal/deps/undici/undici:15503
      Error.captureStackTrace(err);
            ^

TypeError: fetch failed
    at async call (file:///home/runner/work/fearville/fearville/tests/accounts-integration.ts:23:20)
  [cause]: Error: read ECONNRESET

PASS admin-integration (7.0s)
integration: 38 passed, 1 failed (95s)`;
  assert.deepEqual(readFailures(asJobLog(log)), [
    {
      flaky: false,
      name: 'accounts-integration',
      where: 'tests/accounts-integration.ts:23',
      error: 'TypeError: fetch failed',
    },
  ]);
  assert.deepEqual(readFailures('PASS square-integration (7.5s)'), []);
});

void test('failing cases of a suite are read by name, without a second entry for the suite', () => {
  const log = `FAIL feedback-integration (3.2s)
Ran in lane2; its server log is work/integration-logs/server-lane2.log.
FAIL feedback-integration: Feedback › a guest sends feedback (once)
AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

500 !== 200

    at TestContext.<anonymous> (file:///home/runner/work/fearville/fearville/tests/feedback-integration.ts:41:12)

FAIL feedback-integration: a refused form keeps its text
Error: no answer

PASS integration (7.0s)
integration: 38 passed, 1 failed (95s)`;
  assert.deepEqual(readFailures(asJobLog(log)), [
    {
      flaky: false,
      name: 'feedback-integration: Feedback › a guest sends feedback (once)',
      where: 'tests/feedback-integration.ts:41',
      error:
        'AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:',
    },
    {
      flaky: false,
      name: 'feedback-integration: a refused form keeps its text',
      where: 'tests/feedback-integration.ts',
      error: 'Error: no answer',
    },
  ]);
});

const BROWSER = `  1) [chromium] › tests/browser/day-voting.spec.ts:41:5 › a player votes ────

  1 failed
    [chromium] › tests/browser/day-voting.spec.ts:41:5 › a player votes ────
  1 flaky
    [chromium] › tests/browser/lobby-guest.spec.ts:12:5 › phone › joins ────
  367 passed (4.2m)

FAIL a player votes (tests/browser/day-voting.spec.ts:41)
Error: expect(locator).toBeVisible() failed

FLAKY phone › joins (tests/browser/lobby-guest.spec.ts:12)
Test timeout of 60000ms exceeded.
`;

void test('browser tests that needed their retry are told apart from the ones that failed', () => {
  assert.deepEqual(
    readFailures(asJobLog(BROWSER)).map(({ flaky, name, where, error }) => [
      flaky,
      name,
      where,
      error,
    ]),
    [
      [
        false,
        'a player votes',
        'tests/browser/day-voting.spec.ts:41',
        'Error: expect(locator).toBeVisible() failed',
      ],
      [
        true,
        'phone › joins',
        'tests/browser/lobby-guest.spec.ts:12',
        'Test timeout of 60000ms exceeded.',
      ],
    ],
  );
});

void test('the browser summary lists failed and flaky tests under their own headings', () => {
  assert.equal(
    browserSummary(BROWSER),
    `## Browser suite

1 failed, 1 flaky, 367 passed

### Failed

- \`a player votes\`, \`tests/browser/day-voting.spec.ts:41\`: \`Error: expect(locator).toBeVisible() failed\`

### Flaky in this run

- \`phone › joins\`, \`tests/browser/lobby-guest.spec.ts:12\`: \`Test timeout of 60000ms exceeded.\`
`,
  );
  assert.doesNotMatch(browserSummary('  369 passed (4.2m)\n'), /###/);
});

void test('an error line keeps nothing that should not be public', () => {
  assert.equal(
    publicLine('AssertionError: 500 {"code":"123456","role":"Monster"}'),
    'AssertionError: 500 {…}',
  );
  assert.equal(
    publicLine('Error: GET /api/game?code=123456&token=abc failed'),
    'Error: GET /api/game?… failed',
  );
  assert.equal(
    publicLine('Error: session 3f9c1e0b7a5d4c2e8f6a1b3c refused'),
    'Error: session … refused',
  );
  assert.equal(
    publicLine('Error: Authorization: Bearer short'),
    'Error: Authorization: Bearer …',
  );
  assert.equal(publicLine(`Error: ${'no '.repeat(200)}`).length, 300);
});

void test('a list item cannot mention anyone or break out of its code span', () => {
  assert.equal(
    listItem({
      name: 'the `Join` button for @someone',
      where: null,
      error: '',
    }),
    "- `the 'Join' button for @someone`",
  );
});
