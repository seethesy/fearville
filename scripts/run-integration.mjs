// Run every HTTP integration suite against local servers with local D1.
//
//   npm run test:integration                 build, migrate, run all suites
//   npm run test:integration -- rite social  only suites whose name contains a filter
//   npm run test:integration -- --no-build   reuse the existing dist/ build
//   npm run test:integration -- --lanes=1    one server, suites one at a time
//
// The suites run in parallel lanes (3 by default, never more than there are
// suites). Each lane has its own compiled Worker on its own port and its own
// freshly migrated D1 persist directory, so no suite reads or writes another
// lane's database. A free lane takes the longest remaining suite.
//
// Prints `PASS name` / `FAIL name` plus the first ~30 lines of each failure,
// and exits non-zero when any suite fails. Full output of failing suites, and
// the server log of the lane each ran in, are written to
// work/integration-logs/ (uploaded as a CI artifact).
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  buildWorker,
  migrateDatabase,
  startLocalWorker,
} from './local-worker.mjs';

const args = process.argv.slice(2);
const skipBuild = args.includes('--no-build');
const lanesArg = args.find((arg) => arg.startsWith('--lanes='));
const requestedLanes = lanesArg ? Number(lanesArg.slice('--lanes='.length)) : 3;
if (!Number.isInteger(requestedLanes) || requestedLanes < 1)
  throw new Error('--lanes takes a whole number of 1 or more.');
const filters = args.filter((arg) => !arg.startsWith('--'));
const logDir = path.join('work', 'integration-logs');
const started = Date.now();

// Rough CI durations in seconds, measured with 3 lanes. They only set the
// order suites start in, so the long ones don't all land at the end of one
// lane; a suite missing here counts as 3 s and still runs.
const expectedSeconds = {
  'hms-integration': 42,
  'houses-integration': 34,
  'table-load-integration': 19,
  'socket-integration': 19,
  integration: 17,
  'hof-integration': 16,
  'load-runner-integration': 15,
  'alarms-integration': 13,
  'introductions-integration': 13,
  'nightmare-integration': 10,
  'controls-integration': 10,
  'online-reports-integration': 8,
  'house-text-integration': 7,
  'account-deletion-integration': 7,
  'd1-transfer-integration': 6,
  'rite-integration': 6,
  'progression-integration': 6,
  'tutorials-qa-integration': 6,
  'hub-integration': 5,
  'square-integration': 5,
  'admin-integration': 4,
  'rate-limits-integration': 4,
  'reports-integration': 4,
  'feedback-integration': 3,
};

const suites = readdirSync('tests')
  .filter(
    (file) => file === 'integration.mjs' || file.endsWith('-integration.mjs'),
  )
  .filter(
    (file) =>
      !filters.length || filters.some((filter) => file.includes(filter)),
  )
  .map((file) => file.replace(/\.mjs$/, ''))
  .sort(
    (a, b) =>
      (expectedSeconds[b] ?? 3) - (expectedSeconds[a] ?? 3) ||
      a.localeCompare(b),
  );
if (!suites.length)
  throw new Error('No integration suites matched the filters.');

// 1. Build once. 2. Migrate one fresh local D1 as a template. 3. Start one
// Worker per lane, each on its own copy of the template.
if (!skipBuild) buildWorker({ logDir });
const template = await migrateDatabase({ logDir });
const laneCount = Math.min(requestedLanes, suites.length);
const lanes = await Promise.all(
  Array.from({ length: laneCount }, (_, i) =>
    startLocalWorker({ logDir, name: `lane${i + 1}`, template }),
  ),
);

function runSuite(name, worker) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join('tests', `${name}.mjs`)], {
      env: {
        ...process.env,
        CT_TEST_URL: worker.url,
        CT_D1_PERSIST: worker.persist,
        // A migrated, never-opened database for suites that need their own.
        CT_D1_MIGRATED: template,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    const timer = setTimeout(() => {
      output += '\nTimed out after 5 minutes.';
      child.kill('SIGKILL');
    }, 300_000);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

// 4. Each lane takes the next suite from the shared queue until it is empty.
const queue = [...suites];
const failed = [];
const failedLanes = new Set();
mkdirSync(logDir, { recursive: true });
await Promise.all(
  lanes.map(async (worker, index) => {
    const lane = `lane${index + 1}`;
    for (let name = queue.shift(); name; name = queue.shift()) {
      const suiteStart = Date.now();
      const result = await runSuite(name, worker);
      const seconds = ((Date.now() - suiteStart) / 1000).toFixed(1);
      if (result.code === 0) {
        console.log(`PASS ${name} (${seconds}s)`);
        continue;
      }
      failed.push(name);
      failedLanes.add(index);
      console.log(
        `FAIL ${name} (${seconds}s)\nRan in ${lane}; its server log is work/integration-logs/server-${lane}.log.\n${result.output.trim().split('\n').slice(0, 30).join('\n')}\n`,
      );
      writeFileSync(path.join(logDir, `${name}.log`), result.output);
    }
  }),
);

await Promise.all(lanes.map((worker) => worker.stop()));
for (const index of failedLanes)
  writeFileSync(
    path.join(logDir, `server-lane${index + 1}.log`),
    lanes[index].log(),
  );
const total = ((Date.now() - started) / 1000).toFixed(0);
const passed = suites.length - failed.length;
console.log(
  `integration: ${passed} passed, ${failed.length} failed (${total}s)`,
);
process.exit(failed.length ? 1 : 0);
