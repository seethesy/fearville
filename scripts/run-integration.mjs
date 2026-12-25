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
// lane's database. Suites run fixture SQL through their lane's server
// (CT_D1_URL, tests/local-d1.ts), never on its database files. A free lane
// takes the longest remaining suite, by the times recorded in
// scripts/integration-times.json.
//
// Prints `PASS name` / `FAIL name` plus the first ~30 lines of each failure,
// then each lane's total, and exits non-zero when any suite fails. In CI a
// run that passes also prints every suite's seconds as one line of JSON, for
// scripts/integration-times.mjs to record. Full output of failing suites, and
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
import {
  laneSummary,
  longestFirst,
  recordedTimes,
  timesLine,
} from './integration-times.mjs';

const args = process.argv.slice(2);
const skipBuild = args.includes('--no-build');
const lanesArg = args.find((arg) => arg.startsWith('--lanes='));
const requestedLanes = lanesArg ? Number(lanesArg.slice('--lanes='.length)) : 3;
if (!Number.isInteger(requestedLanes) || requestedLanes < 1)
  throw new Error('--lanes takes a whole number of 1 or more.');
const filters = args.filter((arg) => !arg.startsWith('--'));
const logDir = path.join('work', 'integration-logs');
const started = Date.now();

/** Each suite's file, by its name. */
const files = new Map(
  readdirSync('tests')
    .filter((file) => /^(?:[\w-]+-)?integration\.(?:ts|mjs)$/.test(file))
    .filter(
      (file) =>
        !filters.length || filters.some((filter) => file.includes(filter)),
    )
    .map((file) => [path.parse(file).name, path.join('tests', file)]),
);
if (!files.size) throw new Error('No integration suites matched the filters.');
const suites = longestFirst([...files.keys()], recordedTimes());

// A TypeScript suite runs as the unit tests do; its cases are node:test cases.
const nodeFlags = [
  '--experimental-strip-types',
  '--disable-warning=ExperimentalWarning',
  '--test-reporter=./scripts/integration-reporter.mjs',
  // A failed case may leave a socket open.
  '--test-force-exit',
];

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
    const child = spawn(process.execPath, [...nodeFlags, files.get(name)], {
      env: {
        ...process.env,
        CT_TEST_URL: worker.url,
        CT_D1_URL: worker.sql,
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
/** Measured seconds by suite, and each lane's total. */
const times = {};
const laneSeconds = lanes.map(() => 0);
mkdirSync(logDir, { recursive: true });
await Promise.all(
  lanes.map(async (worker, index) => {
    const lane = `lane${index + 1}`;
    for (let name = queue.shift(); name; name = queue.shift()) {
      const suiteStart = Date.now();
      const result = await runSuite(name, worker);
      const seconds = ((Date.now() - suiteStart) / 1000).toFixed(1);
      times[name] = Number(seconds);
      laneSeconds[index] += times[name];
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
// A few chosen suites say nothing about how the lanes share the whole run,
// and a failing suite stops early, so only a run that passed is recorded.
if (!filters.length) {
  for (const line of laneSummary(laneSeconds)) console.log(line);
  if (process.env.CI && !failed.length) console.log(timesLine(times));
}
console.log(
  `integration: ${passed} passed, ${failed.length} failed (${total}s)`,
);
process.exit(failed.length ? 1 : 0);
