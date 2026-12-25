import test from 'node:test';
import assert from 'node:assert/strict';
import { comment, decide, readLog } from '../scripts/flaky-tests.mjs';

const failed = {
  workflow: 'CI',
  event: 'push',
  branch: 'main',
  sameRepository: true,
  attempt: 1,
  conclusion: 'failure',
  superseded: false,
};

void test('a CI run that failed on main is re-run once and never a third time', () => {
  assert.equal(decide(failed), 'rerun');
  assert.equal(decide({ ...failed, attempt: 2 }), 'none');
  assert.equal(decide({ ...failed, attempt: 3 }), 'none');
  // Its re-run would cancel the CI of the newer commit.
  assert.equal(decide({ ...failed, superseded: true }), 'none');
});

void test('a CI run that passed on main is recorded, on the first attempt or the second', () => {
  const passed = { ...failed, conclusion: 'success' };
  assert.equal(decide(passed), 'record');
  assert.equal(decide({ ...passed, attempt: 2 }), 'record');
  // By then the retry has already been recorded.
  assert.equal(decide({ ...passed, attempt: 3 }), 'none');
});

void test('nothing off main is retried or recorded, whatever its branch is called', () => {
  for (const elsewhere of [
    { branch: 'topic', event: 'pull_request' },
    { event: 'pull_request' },
    { event: 'workflow_dispatch' },
    { event: 'pull_request', sameRepository: false },
    { sameRepository: false },
    { workflow: 'Deploy' },
  ])
    for (const conclusion of ['failure', 'success'])
      assert.equal(
        decide({ ...failed, ...elsewhere, conclusion }),
        'none',
        JSON.stringify(elsewhere),
      );
  for (const conclusion of ['cancelled', 'timed_out', 'skipped', null])
    assert.equal(decide({ ...failed, conclusion }), 'none', String(conclusion));
});

void test('a nightly run is recorded when it failed and is never re-run', () => {
  const nightly = { ...failed, workflow: 'Nightly tests', event: 'schedule' };
  assert.equal(decide(nightly), 'record');
  assert.equal(decide({ ...nightly, superseded: true }), 'record');
  assert.equal(decide({ ...nightly, conclusion: 'success' }), 'none');
  assert.equal(decide({ ...nightly, branch: 'topic' }), 'none');
});

const run = {
  date: '2026-12-19T15:42:04Z',
  sha: 'a2c672655abb861fa13c56b3f21eb8157ebd6360',
  url: 'https://github.com/owner/repo/actions/runs/1/attempts/1',
  repository: 'owner/repo',
};

void test('the comment names the date, commit, job, tests and errors, each test once', () => {
  const vote = {
    why: 'retry' as const,
    job: 'browser',
    name: 'a player votes',
    where: 'tests/browser/day-voting.spec.ts:41',
    error: 'Error: expect(locator).toBeVisible() failed',
  };
  const text = comment(run, [
    {
      why: 'rerun',
      job: 'integration',
      name: 'accounts-integration',
      where: 'tests/accounts-integration.ts:23',
      error: 'TypeError: fetch failed',
    },
    vote,
    { ...vote, where: 'tests/browser/day-voting.spec.ts:44' },
  ]);
  assert.equal(
    text,
    `**2026-12-19**, commit [\`a2c6726\`](https://github.com/owner/repo/commit/${run.sha}), [run](${run.url})

Failed, then passed when the job ran again:

Job \`integration\`

- \`accounts-integration\`, \`tests/accounts-integration.ts:23\`: \`TypeError: fetch failed\`

Browser tests that failed, then passed on their retry:

Job \`browser\`

- \`a player votes\`, \`tests/browser/day-voting.spec.ts:41\`: \`Error: expect(locator).toBeVisible() failed\``,
  );
});

void test('a run with nothing flaky has no comment, and a long list is cut', () => {
  assert.equal(comment(run, []), null);
  const many = Array.from({ length: 23 }, (_, index) => ({
    why: 'nightly' as const,
    job: 'unit',
    name: `test ${index}`,
    where: null,
    error: 'Error: no',
  }));
  const text = comment(run, many) ?? '';
  assert.match(text, /Failed in the nightly repeats:/);
  assert.equal(text.match(/^- /gm)?.length, 20);
  assert.match(text, /And 3 more in the run's logs\.$/);
});

void test('a log is read with its colour codes, by a gh that wants the flag for it and one that does not know it', () => {
  const log = '\u001b[31mFAIL\u001b[39m a player votes';
  const current = (_path: string, ...options: string[]) => {
    if (!options.includes('--allow-escape-sequences'))
      throw new Error('the response contains terminal escape sequences');
    return log;
  };
  const older = (_path: string, ...options: string[]) => {
    if (options.length) throw new Error(`unknown flag: ${options[0]}`);
    return log;
  };
  const absent = () => {
    throw new Error('gh: Not Found (HTTP 404)');
  };
  assert.equal(readLog('logs', current), log);
  assert.equal(readLog('logs', older), log);
  assert.throws(() => readLog('logs', absent), /Not Found/);
});
