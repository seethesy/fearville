// Fast local check for agents and CI: typecheck, lint, unit tests, repo map,
// tracker references, migration numbers.
// Prints one line per step; output is shown only for a failing step.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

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
  {
    name: 'typecheck',
    args: ['node_modules/typescript/bin/tsc', '--noEmit', '--pretty', 'false'],
  },
  {
    name: 'lint',
    args: ['node_modules/oxlint/bin/oxlint', '--quiet', ...lintPaths],
  },
  { name: 'unit', args: ['scripts/run-unit.mjs'] },
  { name: 'map', args: ['scripts/check-repo-map.mjs'] },
  { name: 'refs', args: ['scripts/check-tracker-refs.mjs'] },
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
    const summary =
      name === 'unit' ||
      name === 'map' ||
      name === 'refs' ||
      name === 'migrations'
        ? output
            .split('\n')
            .at(-1)
            ?.replace(/^(unit|repo map|tracker refs|migrations): /, '')
        : 'ok';
    console.log(`${name}: ${summary} (${seconds}s)`);
  } else {
    failed = true;
    const lines = output.split('\n');
    console.log(
      `${name}: FAILED (${seconds}s)\n${lines.slice(0, 60).join('\n')}${lines.length > 60 ? `\n… ${lines.length - 60} more lines` : ''}`,
    );
  }
}
process.exit(failed ? 1 : 0);
