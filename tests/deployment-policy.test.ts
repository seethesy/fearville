import test from 'node:test';
import assert from 'node:assert/strict';
import {
  successfulMainCI,
  productionCandidate,
  autoPromote,
  deployRequest,
} from '../scripts/deployment-policy.mjs';
void test('deployment requires successful main CI from this repository, with both real checks', () => {
  const run = {
    event: 'push',
    head_branch: 'main',
    head_sha: 'sha',
    head_repository: { full_name: 'owner/repo' },
    conclusion: 'success',
  };
  const jobs = [
    { name: 'check', conclusion: 'success' },
    { name: 'integration', conclusion: 'success' },
    { name: 'browser', conclusion: 'success' },
  ];
  assert.ok(successfulMainCI(run, jobs, 'owner/repo', 'sha'));
  assert.equal(
    successfulMainCI(
      { ...run, event: 'pull_request' },
      jobs,
      'owner/repo',
      'sha',
    ),
    false,
  );
  assert.equal(
    successfulMainCI(
      run,
      [{ name: 'check', conclusion: 'skipped' }, ...jobs.slice(1)],
      'owner/repo',
      'sha',
    ),
    false,
  );
  assert.equal(successfulMainCI(run, jobs, 'owner/repo', 'other-sha'), false);
});
void test('a deploy needs a browser suite that passed, or was skipped with nothing to test', () => {
  const run = {
    event: 'push',
    head_branch: 'main',
    head_sha: 'sha',
    head_repository: { full_name: 'owner/repo' },
    conclusion: 'success',
  };
  const deploys = (browser?: string) =>
    successfulMainCI(
      run,
      [
        { name: 'check', conclusion: 'success' },
        { name: 'integration', conclusion: 'success' },
        // A shard's own result never stands in for the merged one.
        { name: 'browser shard 1/6', conclusion: 'success' },
        ...(browser ? [{ name: 'browser', conclusion: browser }] : []),
      ],
      'owner/repo',
      'sha',
    );
  assert.equal(deploys('success'), true);
  assert.equal(deploys('skipped'), true);
  for (const refused of ['failure', 'cancelled', 'timed_out', undefined])
    assert.equal(deploys(refused), false, refused);
});
void test('Deploy follows a green run of the newest main commit, and a dispatch only does what it names', () => {
  const [newest, older] = ['a'.repeat(40), 'b'.repeat(40)];
  const ask = (name: string, event: object) =>
    deployRequest({ name, event, main: newest, repository: 'owner/repo' });
  const run = {
    event: 'push',
    head_branch: 'main',
    head_sha: newest,
    head_repository: { full_name: 'owner/repo' },
    conclusion: 'success',
  };
  const staging = { environment: 'staging', sha: newest, follow: true };
  assert.deepEqual(ask('workflow_run', { workflow_run: run }), staging);
  for (const other of [
    { event: 'pull_request' },
    { head_branch: 'topic' },
    { head_repository: { full_name: 'fork/repo' } },
    { conclusion: 'failure' },
    { head_sha: older },
  ])
    assert.equal(
      ask('workflow_run', { workflow_run: { ...run, ...other } }),
      null,
      JSON.stringify(other),
    );

  // The retry workflow's dispatch counts as a green run.
  const dispatch = (inputs: object) => ask('workflow_dispatch', { inputs });
  assert.deepEqual(
    dispatch({ environment: 'staging', sha: newest, promote: 'true' }),
    staging,
  );
  assert.equal(
    dispatch({ environment: 'staging', sha: older, promote: 'true' }),
    null,
  );
  assert.throws(() => dispatch({ environment: 'production', promote: 'true' }));

  // By hand: one environment, any commit, no promotion.
  assert.deepEqual(dispatch({ environment: 'production', sha: older }), {
    environment: 'production',
    sha: older,
    follow: false,
  });
  assert.deepEqual(dispatch({ environment: 'staging', promote: 'false' }), {
    environment: 'staging',
    sha: newest,
    follow: false,
  });
  assert.throws(() => dispatch({ environment: 'staging', sha: 'main' }));
});
void test('production promotion requires the exact healthy staging SHA and cutover readiness', () => {
  const health = {
    ok: true,
    environment: 'staging',
    build: 'sha',
    d1: 'ok',
    durableObject: 'ok',
  };
  assert.ok(productionCandidate(health, 'sha', 'true'));
  assert.equal(productionCandidate(health, 'different', 'true'), false);
  assert.equal(productionCandidate(health, 'sha', ''), false);
});
void test('automatic production promotion needs cutover readiness and is paused only by an explicit false', () => {
  assert.ok(autoPromote('true', undefined));
  assert.ok(autoPromote('true', ''));
  assert.ok(autoPromote('true', 'true'));
  assert.equal(autoPromote('true', 'false'), false);
  assert.equal(autoPromote('', undefined), false);
  assert.equal(autoPromote(undefined, 'true'), false);
});
