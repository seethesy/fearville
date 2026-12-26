// `npm run check`: the fast local check. Formats the files this change
// touches, then lint (which reports type errors), the unit tests the change
// can affect, repo map, tracker references, migrations.
// Prints one line per step; output is shown only for a failing step.
//   --full        every fast-tier unit test, not only the affected ones
//   --no-format   leaves every file as it is
//   --ci          what CI runs: no formatting, the full type check as well,
//                 and every unit test of both tiers, with the coverage of
//                 the rules code held to its floors
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const OPTIONS = ['--full', '--no-format', '--ci'];
const options = process.argv.slice(2);
const unknown = options.find((option) => !OPTIONS.includes(option));
if (unknown)
  throw new Error(`Unknown option ${unknown}. Known: ${OPTIONS.join(', ')}.`);
const ci = options.includes('--ci');
const unitTier = ci
  ? '--all'
  : options.includes('--full')
    ? '--fast'
    : '--changed';

// Lint the same paths as `npm run lint`: read them from package.json
// so the two lists cannot drift.
const lintScript = JSON.parse(readFileSync('package.json', 'utf8')).scripts
  .lint;
const [lintCommand, ...lintPaths] = String(lintScript).trim().split(/\s+/);
if (lintCommand !== 'oxlint' || lintPaths.some((path) => path.startsWith('-')))
  throw new Error(
    'scripts/check.mjs expects the lint script to be `oxlint <paths...>`.',
  );
/** @type {Array<{ name: string; args: string[] }>} */
const steps = [
  ...(ci || options.includes('--no-format')
    ? []
    : [{ name: 'format', args: ['scripts/format-changed.mjs'] }]),
  // `npm run typecheck`. Lint reports the type errors of every file it
  // covers in a fraction of the time; this adds `components/ui` and the root
  // config files lint leaves out.
  ...(ci
    ? [
        {
          name: 'typecheck',
          args: [
            'node_modules/typescript/bin/tsc',
            '--noEmit',
            '--pretty',
            'false',
          ],
        },
      ]
    : []),
  {
    name: 'lint',
    args: ['node_modules/oxlint/bin/oxlint', '--quiet', ...lintPaths],
  },
  {
    name: 'unit',
    args: ['scripts/run-unit.mjs', unitTier, ...(ci ? ['--coverage'] : [])],
  },
  ...(ci ? [{ name: 'coverage', args: ['scripts/unit-coverage.mjs'] }] : []),
  { name: 'game imports', args: ['scripts/check-game-imports.mjs'] },
  { name: 'map', args: ['scripts/check-repo-map.mjs'] },
  { name: 'refs', args: ['scripts/check-tracker-refs.mjs'] },
  { name: 'colors', args: ['scripts/check-colors.mjs'] },
  { name: 'migrations', args: ['scripts/check-migrations.mjs'] },
];
let failed = false;
for (const { name, args } of steps) {
  const started = Date.now();
  const result = spawnSync(process.execPath, args, { encoding: 'utf8' });
  const output = (
    String(result.stdout ?? '') + String(result.stderr ?? '')
  ).trim();
  mkdirSync('work/check-logs', { recursive: true });
  writeFileSync(`work/check-logs/${name}.log`, output);
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (result.status === 0) {
    // Each script of ours says how it went in lines that start with its
    // name; tsc and oxlint print nothing.
    const said =
      /^(format|unit|coverage|repo map|tracker refs|colors|migrations): /;
    const summary =
      output
        .split('\n')
        .filter((line) => said.test(line))
        .map((line) => line.replace(said, ''))
        .join('; ') || 'ok';
    console.log(`${name}: ${summary} (${seconds}s)`);
  } else {
    failed = true;
    const lines = output.split('\n');
    console.log(
      `${name}: FAILED (${seconds}s)\n${lines.slice(0, 60).join('\n')}${lines.length > 60 ? `\n… ${lines.length - 60} more lines` : ''}`,
    );
  }
}
if (!ci)
  console.log('The full type check (tsc) and every unit test run in CI.');
process.exit(failed ? 1 : 0);
