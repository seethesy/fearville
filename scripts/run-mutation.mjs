// Mutation tests: changes the rules code in small ways, one at a time, and
// runs the unit tests that reach the change to see whether any notices
// (https://stryker-mutator.io). Weekly in CI (mutation-tests.yml), never part
// of the check or of a pull request.
//   npm run test:mutation -- rite               one of PARTS
//   npm run test:mutation -- lib/rite/lab.ts    one file
//   --minutes   stop after this long (45); the next run goes on from there
// Results are kept in work/mutation/<name>/ and reused while the code and the
// tests that reach it stay the same: incremental.json is Stryker's own record,
// report.json and index.html add what was not tried yet.
import { spawn } from 'node:child_process';
import {
  existsSync,
  globSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { summary } from './mutation-report.mjs';
import { SLOW } from './quiet-reporter.mjs';
import { READS, selectUnitTests } from './select-unit.mjs';

// Stryker counts every run of every place it can change. In the tight loops
// that search for a puzzle this takes up to 25 times as long as the search, so
// a file with such a loop is a part of its own: elsewhere it would slow down
// every test that makes a puzzle.
/** @type {Record<string, string>} */
const PARTS = {
  engine: 'lib/game/engine',
  hms: 'lib/game/hms',
  hof: 'lib/game/hof',
  rite: 'lib/rite',
  board: 'lib/rite/board.ts',
  lab: 'lib/rite/lab.ts',
  difficulty: 'lib/rite/grid/difficulty.ts',
  solver: 'lib/rite/grid/solver.ts',
};
const paths = Object.values(PARTS);
// Broad test files that catch next to nothing that a quicker one does not.
const SWEEPS = [
  'tests/admin-browse.test.ts',
  'tests/hidden-info-leak.test.ts',
  'tests/storyteller-deal.test.ts',
];
// A round first runs its tests once without a change, which takes a minute or
// two, so a shorter one is not worth starting.
const SHORTEST = 5 * 60_000;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { minutes: { type: 'string', default: '45' } },
});
const [target = ''] = positionals;
const deadline = Date.now() + Number(values.minutes) * 60_000;
const part = PARTS[target] ?? target;
const files = (
  PARTS[target] && !part.endsWith('.ts')
    ? globSync(`${part}/**/*.ts`).filter((file) => !paths.includes(file))
    : [part]
)
  .filter(
    (file) =>
      paths.some((path) => file.startsWith(`${path}/`)) &&
      existsSync(file) &&
      !readFileSync(file, 'utf8').startsWith('// GENERATED'),
  )
  .sort();
if (!files.length || !(deadline > Date.now())) {
  console.error(
    `Name one of ${Object.keys(PARTS).join(', ')}, or a file in their folders, and --minutes above 0.`,
  );
  process.exit(2);
}

// A change that no test notices runs every test file that reaches it, so in a
// folder the few that take longer than this would take most of the time. They
// are left out there.
const LONGEST_TEST = files.length > 1 ? 10_000 : Infinity;

const folder = `work/mutation/${target.replaceAll('/', '-')}`;
mkdirSync(folder, { recursive: true });
/**
 * @template T
 * @param {string} name
 * @param {T} missing
 * @returns {T}
 */
const read = (name, missing) =>
  existsSync(`${folder}/${name}`)
    ? JSON.parse(readFileSync(`${folder}/${name}`, 'utf8'))
    : missing;

// What the last run did not get to, and what changed since, goes first.
// Otherwise a file that is tested anew every week, because its tests change,
// could keep the last ones waiting for ever.
/** @type {import('./mutation-report.mjs').Report['files']} */
const before = read('report.json', { files: {} }).files;
const first = files.filter(
  (file) =>
    before[file]?.source !== readFileSync(file, 'utf8') ||
    before[file].mutants.some(({ status }) => status === 'Pending'),
);
rmSync(`${folder}/plan.json`, { force: true });
// The very first run times the tests before it starts.
if (!existsSync(`${folder}/times.json`)) await round(files, true);
if (first.length && first.length < files.length) {
  if ((await round(first)) && deadline - Date.now() > SHORTEST)
    await round(files);
} else await round(files);
if (!existsSync(`${folder}/plan.json`)) {
  console.error('The time was up before any change was tried.');
  process.exit(1);
}

/** @type {Record<string, import('./mutation-report.mjs').Mutant[]>} */
const plan = read('plan.json', {});
const { files: results, ...rest } = read('incremental.json', {
  files: /** @type {import('./mutation-report.mjs').Report['files']} */ ({}),
});
const report = {
  ...rest,
  name: part,
  leftOut: [
    ...SWEEPS,
    ...Object.entries(read('times.json', {}))
      .filter(([, time]) => time > LONGEST_TEST)
      .map(([file]) => file),
  ],
  files: Object.fromEntries(
    files.map((file) => {
      const mutants = results[file]?.mutants ?? [];
      const tried = new Set(mutants.map(({ id }) => id));
      return [
        file,
        {
          language: 'typescript',
          source: readFileSync(file, 'utf8'),
          mutants: [
            ...mutants,
            ...(plan[file] ?? []).filter(({ id }) => !tried.has(id)),
          ],
        },
      ];
    }),
  ),
};
writeFileSync(`${folder}/report.json`, JSON.stringify(report));
writeFileSync(`${folder}/index.html`, page(report));
console.log(`\n${summary([report])}\nThe whole report: ${folder}/index.html`);

/**
 * Runs Stryker on `mutate` until it is done, or stops it at the deadline: it
 * then saves what it has. Says whether it finished.
 * @param {string[]} mutate
 * @param {boolean} dryRunOnly Only runs the tests, without a change.
 */
async function round(mutate, dryRunOnly = false) {
  // Tests that read the text of the code fail on Stryker's copy of it.
  const readers = Object.keys(READS).filter((test) =>
    READS[test].some((path) =>
      mutate.some((file) =>
        path.endsWith('/') ? file.startsWith(path) : file === path,
      ),
    ),
  );
  const times = read('times.json', /** @type {Record<string, number>} */ ({}));
  const testFiles = selectUnitTests({
    changed: mutate,
    tests: readdirSync('tests')
      .filter((name) => name.endsWith('.test.ts'))
      .map((name) => `tests/${name}`),
  })
    .files.filter(
      (file) =>
        !SWEEPS.includes(file) &&
        !readers.includes(file) &&
        !((times[file] ?? 0) > LONGEST_TEST),
    )
    // The first test to notice a change ends its turn, so quick ones go first:
    // most changes then take a second instead of a minute.
    .sort((a, b) => (times[a] ?? 0) - (times[b] ?? 0));
  writeFileSync(
    `${folder}/stryker.json`,
    JSON.stringify({
      mutate,
      testRunner: 'tap',
      plugins: ['@stryker-mutator/tap-runner', './scripts/mutation-plan.mjs'],
      tap: {
        testFiles,
        nodeArgs: [
          '--experimental-strip-types',
          '--disable-warning=ExperimentalWarning',
          '--test-reporter=tap',
          `--test-skip-pattern=${SLOW.replace(/[[\]]/g, '\\$&')}`,
          '-r',
          '{{hookFile}}',
          '{{testFile}}',
        ],
      },
      coverageAnalysis: 'perTest',
      concurrency: availableParallelism(),
      dryRunOnly,
      dryRunTimeoutMinutes: 15,
      // Emptied texts: a fifth of all changes, and few would be a mistake in
      // a rule.
      mutator: { excludedMutations: ['StringLiteral'] },
      incremental: true,
      incrementalFile: `${folder}/incremental.json`,
      reporters: ['plan'],
      planFolder: folder,
      allowConsoleColors: false,
      warnings: { unknownOptions: false, slow: false },
      tempDirName: 'work/stryker-tmp',
      // Not needed by a unit test. The skills folders hold links to folders,
      // which Stryker cannot copy.
      ignorePatterns: [
        '.agents',
        '.claude',
        '.next',
        '.wrangler',
        'artifacts',
        'dist',
        'mobile',
        'work',
      ],
    }),
  );
  console.log(
    `${mutate.length} files, ${testFiles.length} test files, ${Math.round((deadline - Date.now()) / 60_000)} minutes left`,
  );
  const stryker = spawn(
    process.execPath,
    [
      'node_modules/@stryker-mutator/core/bin/stryker.js',
      'run',
      `${folder}/stryker.json`,
    ],
    // A group of its own, so that tests hung by a change can be ended with it.
    { stdio: 'inherit', detached: true },
  );
  const end = () => {
    try {
      process.kill(-Number(stryker.pid), 'SIGKILL');
    } catch {
      // Nothing was left running.
    }
  };
  const interrupted = () => {
    end();
    process.exit(1);
  };
  process.once('SIGINT', interrupted).once('SIGTERM', interrupted);
  let stopped = false;
  const stop = setTimeout(() => {
    stopped = true;
    stryker.kill('SIGINT');
  }, deadline - Date.now());
  /** @type {number | null} */
  const code = await new Promise((resolve) => stryker.on('close', resolve));
  clearTimeout(stop);
  end();
  process.off('SIGINT', interrupted).off('SIGTERM', interrupted);
  if (!stopped && code !== 0) process.exit(code ?? 1);
  if (stopped) console.log('The time is up.');
  return !stopped;
}

/**
 * The report as one page, with Stryker's own viewer.
 * @param {object} content
 */
function page(content) {
  const viewer = readFileSync(
    createRequire(import.meta.url).resolve(
      'mutation-testing-elements/mutation-test-elements.js',
    ),
    'utf8',
  );
  const data = JSON.stringify(content).replaceAll('<', '\\u003c');
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Mutation tests</title>
<mutation-test-report-app></mutation-test-report-app>
<script>${viewer}</script>
<script>document.querySelector('mutation-test-report-app').report = ${data};</script>
</html>
`;
}
