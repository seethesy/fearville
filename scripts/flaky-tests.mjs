// What happens after a CI or Nightly tests run on main
// (.github/workflows/flaky-tests.yml, docs/testing.md#flaky-tests):
//
// - A CI run that failed has its failed jobs re-run, once. When the second
//   attempt passes, the first failure was a flake: this starts Deploy and
//   records the tests on the "Flaky tests on main" issue.
// - A CI run that passed records the browser tests that needed their retry.
// - A nightly run that failed records its failures.
//
//   node scripts/flaky-tests.mjs <run id>             act on that run
//   node scripts/flaky-tests.mjs <run id> --dry-run   print what it would do
//
// Talks to GitHub through the `gh` command line tool (GH_TOKEN) and runs no
// code of the commit under test. The issue is public: only test names, places
// and one cleaned line of each error go into it (scripts/test-failures.mjs).
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { listItem, readFailures } from './test-failures.mjs';

const CI = 'CI';
const NIGHTLY = 'Nightly tests';
const ISSUE = 'Flaky tests on main';
const MOST_LISTED = 20;

/**
 * What to do about a finished run.
 * @param {{
 *   workflow: string;
 *   event: string;
 *   branch: string;
 *   sameRepository: boolean;
 *   attempt: number;
 *   conclusion: string | null;
 *   superseded: boolean;
 * }} run `superseded` when main has a newer commit. Its CI shares the
 *   concurrency group, so re-running the old run would cancel the new one.
 * @returns {'rerun' | 'record' | 'none'}
 */
export function decide(run) {
  if (run.branch !== 'main' || !run.sameRepository) return 'none';
  if (run.workflow === NIGHTLY)
    return run.conclusion === 'failure' ? 'record' : 'none';
  if (run.workflow !== CI || run.event !== 'push' || run.attempt > 2)
    return 'none';
  if (run.conclusion === 'success') return 'record';
  return run.conclusion === 'failure' && run.attempt === 1 && !run.superseded
    ? 'rerun'
    : 'none';
}

/**
 * The comment for a run, or null when there is nothing to record.
 * @param {{ date: string; sha: string; url: string; repository: string }} run
 * @param {Array<{
 *   why: 'rerun' | 'retry' | 'nightly';
 *   job: string;
 *   name: string;
 *   where: string | null;
 *   error: string;
 * }>} failures
 */
export function comment(run, failures) {
  const once = new Map();
  for (const failure of failures) {
    // The line can differ between two failures of one test.
    const key = `${failure.name} ${failure.where?.replace(/:\d+$/, '')}`;
    if (!once.has(key)) once.set(key, failure);
  }
  const all = [...once.values()];
  if (!all.length) return null;
  const listed = all.slice(0, MOST_LISTED);
  const groups = [
    ['rerun', 'Failed, then passed when the job ran again:'],
    ['retry', 'Browser tests that failed, then passed on their retry:'],
    ['nightly', 'Failed in the nightly repeats:'],
  ].flatMap(([why, title]) => {
    const some = listed.filter((failure) => failure.why === why);
    if (!some.length) return [];
    const jobs = [...new Set(some.map((failure) => failure.job))];
    return [
      '',
      title,
      ...jobs.flatMap((job) => [
        '',
        `Job \`${job}\``,
        '',
        ...some.filter((failure) => failure.job === job).map(listItem),
      ]),
    ];
  });
  return [
    `**${run.date.slice(0, 10)}**, commit [\`${run.sha.slice(0, 7)}\`](https://github.com/${run.repository}/commit/${run.sha}), [run](${run.url})`,
    ...groups,
    ...(all.length > listed.length
      ? ['', `And ${all.length - listed.length} more in the run's logs.`]
      : []),
  ].join('\n');
}

/** @param {string} path @param {...string} options */
function gh(path, ...options) {
  return execFileSync('gh', ['api', path, ...options], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    stdio: 'pipe',
  });
}

/**
 * A job's log. It holds colour codes, which `gh` refuses to pass on without
 * a flag that its older versions do not know.
 * @param {string} path
 * @param {typeof gh} [api]
 */
export function readLog(path, api = gh) {
  try {
    return api(path, '--allow-escape-sequences');
  } catch (error) {
    if (!/unknown flag/.test(String(error))) throw error;
    return api(path);
  }
}

function connect(repository) {
  const at = `repos/${repository}`;
  /** @returns {any} */
  const get = (path) => JSON.parse(gh(`${at}/${path}`));
  const post = (path, method, body = {}) => {
    const fields = Object.entries(body).flatMap(([name, value]) => [
      '--raw-field',
      `${name}=${value}`,
    ]);
    return gh(`${at}/${path}`, '--method', method, ...fields);
  };
  const jobsOf = (runId, attempt) =>
    get(`actions/runs/${runId}/attempts/${attempt}/jobs?per_page=100`).jobs;

  /** Null when the log cannot be read. */
  function failuresOf(job) {
    try {
      return readFailures(readLog(`${at}/actions/jobs/${job.id}/logs`));
    } catch (error) {
      console.log(`The log of ${job.name} cannot be read. ${String(error)}`);
      return null;
    }
  }

  /** What the first attempt, or the nightly run, failed on. */
  function collect(run) {
    const nightly = run.name === NIGHTLY;
    const first = jobsOf(run.id, nightly ? run.run_attempt : 1);
    const found = [];
    const add = (job, failures, why) =>
      found.push(
        ...failures.map((failure) => ({
          ...failure,
          job: job.name,
          why: failure.flaky ? 'retry' : why,
        })),
      );
    // `browser` repeats what its shards said: it only says which browser
    // tests needed their retry, unless nothing else failed.
    const failed = first.filter((job) => job.conclusion === 'failure');
    const own = failed.filter((job) => job.name !== 'browser');
    for (const job of own.length ? own : failed) {
      const failures = failuresOf(job);
      const step = job.steps?.find((step) => step.conclusion === 'failure');
      add(
        job,
        failures?.length
          ? failures
          : [
              {
                name: step?.name ?? job.name,
                where: null,
                error: failures
                  ? 'No failing test in the log.'
                  : 'The log could not be read.',
              },
            ],
        nightly ? 'nightly' : 'rerun',
      );
    }
    if (!nightly)
      for (const jobs of [
        first,
        run.run_attempt > 1 ? jobsOf(run.id, run.run_attempt) : [],
      ])
        for (const job of jobs)
          if (
            job.name === 'browser' &&
            ['success', 'failure'].includes(job.conclusion)
          )
            add(
              job,
              (failuresOf(job) ?? []).filter((failure) => failure.flaky),
              'retry',
            );
    return found;
  }

  /** The one standing issue: opened when missing, reopened when closed. */
  function record(body) {
    const issue = get(
      'issues?state=all&creator=github-actions%5Bbot%5D&per_page=100',
    ).find((candidate) => candidate.title === ISSUE && !candidate.pull_request);
    const number =
      issue?.number ??
      JSON.parse(
        post('issues', 'POST', {
          title: ISSUE,
          body: `Tests that failed on \`main\` without a change that explains it. Each comment is one run. Fix the test, then close this issue; the next flake opens it again. The policy is in [docs/testing.md](https://github.com/${repository}/blob/main/docs/testing.md#flaky-tests).`,
        }),
      ).number;
    if (issue?.state === 'closed')
      post(`issues/${number}`, 'PATCH', { state: 'open' });
    post(`issues/${number}/comments`, 'POST', { body });
    console.log(`Recorded on issue ${number}.`);
  }

  return { get, post, collect, record };
}

/** Waits for the second attempt to finish. */
async function secondAttempt(github, runId) {
  const deadline = Date.now() + 60 * 60_000;
  while (Date.now() < deadline) {
    await sleep(20_000);
    try {
      const run = github.get(`actions/runs/${runId}`);
      if (run.run_attempt > 1 && run.status === 'completed') return run;
    } catch {
      console.log('GitHub did not answer; asking again.');
    }
  }
  throw new Error('The second attempt did not finish within an hour.');
}

/**
 * GitHub does not start `workflow_run` workflows for what GITHUB_TOKEN set
 * off, so the retried run may not reach Deploy by itself.
 */
async function deploy(github, run) {
  await sleep(45_000);
  const started = github.get(
    `actions/workflows/deploy.yml/runs?event=workflow_run&created=${encodeURIComponent(`>=${run.updated_at}`)}`,
  ).total_count;
  if (started) return console.log('Deploy started by itself.');
  github.post('actions/workflows/deploy.yml/dispatches', 'POST', {
    ref: 'main',
    'inputs[environment]': 'staging',
    'inputs[sha]': run.head_sha,
    'inputs[promote]': 'true',
  });
  console.log(`Started Deploy for ${run.head_sha}.`);
}

async function main() {
  const runId = process.argv[2] ?? '';
  const dryRun = process.argv.includes('--dry-run');
  const repository = process.env.GITHUB_REPOSITORY ?? '';
  if (!/^\d+$/.test(runId) || !repository)
    throw new Error('Needs a run id and GITHUB_REPOSITORY.');
  const github = connect(repository);
  const decideOn = (run, superseded) =>
    decide({
      workflow: run.name,
      event: run.event,
      branch: run.head_branch,
      sameRepository: run.head_repository?.full_name === repository,
      attempt: run.run_attempt,
      conclusion: run.conclusion,
      superseded,
    });
  const commentOn = (run) =>
    comment(
      {
        date: run.run_started_at,
        sha: run.head_sha,
        // Where the failures are, not the attempt that passed.
        url: run.name === CI ? `${run.html_url}/attempts/1` : run.html_url,
        repository,
      },
      github.collect(run),
    );

  let run = github.get(`actions/runs/${runId}`);
  if (dryRun) {
    // As if the run had just finished, with its commit the newest on main.
    const action = decideOn(run, false);
    console.log(
      `${run.name}, attempt ${run.run_attempt}, ${run.conclusion}: ${
        {
          rerun: 're-run the failed jobs once',
          record: 'record what was flaky',
          none: 'nothing to do',
        }[action]
      }.`,
    );
    if (action === 'none') return;
    if (action === 'rerun')
      console.log('If they pass, start Deploy and record:');
    console.log(`\n${commentOn(run) ?? 'Nothing was flaky.'}`);
    return;
  }

  const newest = github.get('git/ref/heads/main').object.sha;
  let action = decideOn(run, run.head_sha !== newest);
  console.log(`${run.name} ${run.id}, ${run.conclusion}: ${action}.`);
  if (action === 'rerun') {
    github.post(`actions/runs/${runId}/rerun-failed-jobs`, 'POST');
    run = await secondAttempt(github, runId);
    action = decideOn(run, false);
    console.log(`Second attempt, ${run.conclusion}: ${action}.`);
    if (run.conclusion === 'success') await deploy(github, run);
  }
  if (action !== 'record') return;
  const body = commentOn(run);
  if (body) github.record(body);
  else console.log('Nothing was flaky.');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
