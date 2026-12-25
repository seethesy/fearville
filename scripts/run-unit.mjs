// Run unit tests quietly: `npm run test:unit`.
//
// A test whose name ends with `[slow]` is in the slow tier; every other test
// is in the fast tier. With no arguments this runs the fast tier of
// tests/*.test.ts. Files given run whole, both tiers:
// `npm run test:unit -- tests/rite.test.ts`.
//   --fast      the fast tier only (also of the files given)
//   --slow      the slow tier only
//   --all       both tiers
//   --changed   the fast tier of the files this change can affect
//   --coverage  also records what the fast tier covers, for
//               scripts/unit-coverage.mjs
// Other options go to `node --test`.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { changedFiles } from './changed-files.mjs';
import { SLOW } from './quiet-reporter.mjs';
import { selectUnitTests } from './select-unit.mjs';

const TIERS = ['--fast', '--slow', '--all', '--changed'];
const args = process.argv.slice(2);
const given = args.filter((arg) => !arg.startsWith('-'));
const options = args.filter(
  (arg) => arg.startsWith('-') && !TIERS.includes(arg) && arg !== '--coverage',
);
const tier =
  args.findLast((arg) => TIERS.includes(arg)) ??
  (given.length ? '--all' : '--fast');

const unitFiles = readdirSync('tests')
  .filter((name) => name.endsWith('.test.ts'))
  .map((name) => `tests/${name}`);
let files = given.length ? given : unitFiles;
if (tier === '--changed') {
  const total = files.length;
  const { complete, files: changed } = changedFiles();
  const selected = complete
    ? selectUnitTests({ changed, tests: files })
    : { files, reason: 'origin/main is not available' };
  files = selected.files;
  console.log(
    selected.reason
      ? `unit: all ${total} files (${selected.reason})`
      : `unit: ${files.length} of ${total} files (changed-only)`,
  );
  // Without a file `node --test` would look for tests of its own.
  if (!files.length) process.exit(0);
}

const slow = SLOW.replace(/[[\]]/g, '\\$&');
const cores = availableParallelism();
const codes = args.includes('--coverage')
  ? await withCoverage()
  : [await run({ tier, files })];
process.exit(codes.find((code) => code !== 0) ?? 0);

/**
 * Recording takes a test that only computes up to four times as long. So the
 * slow tier, and the few files that add time but hardly any coverage, run
 * without it, beside the others. That keeps every core busy, so a test gets
 * more time than when it runs on its own.
 */
async function withCoverage() {
  // Loaded only here: it brings the TypeScript parser with it.
  const { coverageOptions, UNMEASURED } = await import('./unit-coverage.mjs');
  const measured = files.filter((file) => !UNMEASURED.includes(file));
  const limit = 40;
  const concurrency = Math.ceil(cores / 2);
  return Promise.all([
    run({
      tier: '--fast',
      files: measured,
      extra: coverageOptions(),
      limit,
    }),
    ...(tier === '--all'
      ? [
          run({ tier: '--slow', files: measured, limit, concurrency }),
          run({ tier: '--all', files: UNMEASURED, limit, concurrency }),
        ]
      : []),
  ]);
}

/**
 * Runs one tier of the files and resolves to the exit code.
 * @param {{
 *   tier: string;
 *   files: string[];
 *   extra?: string[];
 *   limit?: number;
 *   concurrency?: number;
 * }} pass `limit` is the seconds a fast-tier test may take.
 */
async function run({
  tier,
  files,
  extra = [],
  limit = 10,
  concurrency = cores,
}) {
  const child = spawn(
    process.execPath,
    [
      '--experimental-strip-types',
      '--disable-warning=ExperimentalWarning',
      '--test',
      '--test-reporter=./scripts/quiet-reporter.mjs',
      '--test-reporter-destination=stdout',
      ...extra,
      // The default leaves one core idle; this process only waits.
      `--test-concurrency=${concurrency}`,
      ...(tier === '--fast' || tier === '--changed'
        ? [`--test-skip-pattern=${slow}`]
        : []),
      ...(tier === '--slow' ? [`--test-name-pattern=${slow}`] : []),
      ...options,
      // Only files that hold a slow test: loading the rest would take time
      // and run nothing.
      ...(tier === '--slow' && !given.length
        ? files.filter((file) => readFileSync(file, 'utf8').includes(SLOW))
        : files),
    ],
    {
      stdio: 'inherit',
      env: { ...process.env, FAST_LIMIT_SECONDS: String(limit) },
    },
  );
  const [code] = await once(child, 'close');
  return code ?? 1;
}
