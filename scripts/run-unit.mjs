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
//   --coverage  also records what the tests cover, for scripts/unit-coverage.mjs
// Other options go to `node --test`.
import { spawnSync } from 'node:child_process';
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
// Only files that hold a slow test: loading the rest would take time and
// run nothing.
if (tier === '--slow' && !given.length)
  files = files.filter((file) => readFileSync(file, 'utf8').includes(SLOW));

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

// Loaded only here: it brings the TypeScript parser with it.
const coverage = args.includes('--coverage')
  ? (await import('./unit-coverage.mjs')).coverageOptions()
  : [];

const slow = SLOW.replace(/[[\]]/g, '\\$&');
const result = spawnSync(
  process.execPath,
  [
    '--experimental-strip-types',
    '--disable-warning=ExperimentalWarning',
    '--test',
    '--test-reporter=./scripts/quiet-reporter.mjs',
    '--test-reporter-destination=stdout',
    ...coverage,
    // The default leaves one core idle; this process only waits.
    `--test-concurrency=${availableParallelism()}`,
    ...(tier === '--fast' || tier === '--changed'
      ? [`--test-skip-pattern=${slow}`]
      : []),
    ...(tier === '--slow' ? [`--test-name-pattern=${slow}`] : []),
    ...options,
    ...files,
  ],
  { stdio: 'inherit' },
);
process.exit(result.status ?? 1);
