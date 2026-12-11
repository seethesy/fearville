// Run every HTTP integration suite against a local server with local D1.
//
//   npm run test:integration                 build, migrate, run all suites
//   npm run test:integration -- rite social  only suites whose name contains a filter
//   npm run test:integration -- --no-build   reuse the existing dist/ build
//
// Prints `PASS name` / `FAIL name` plus the first ~30 lines of each failure,
// and exits non-zero when any suite fails. Full output of failing suites is
// written to work/integration-logs/ (uploaded as a CI artifact).
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { startLocalWorker } from './local-worker.mjs';

const args = process.argv.slice(2);
const skipBuild = args.includes('--no-build');
const filters = args.filter((arg) => !arg.startsWith('--'));
const logDir = path.join('work', 'integration-logs');
const started = Date.now();

// 1–3. Build, migrate a fresh local D1 and start the compiled worker.
const worker = await startLocalWorker({ build: !skipBuild, logDir });
const url = worker.url;

// 4. Run the suites one at a time.
const suites = readdirSync('tests')
  .filter(
    (file) => file === 'integration.mjs' || file.endsWith('-integration.mjs'),
  )
  .filter(
    (file) =>
      !filters.length || filters.some((filter) => file.includes(filter)),
  )
  .sort();
if (!suites.length)
  throw new Error('No integration suites matched the filters.');
const failed = [];
for (const file of suites) {
  const name = file.replace(/\.mjs$/, '');
  const suiteStart = Date.now();
  const result = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join('tests', file)], {
      env: { ...process.env, CT_TEST_URL: url },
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
  const seconds = ((Date.now() - suiteStart) / 1000).toFixed(1);
  if (result.code === 0) {
    console.log(`PASS ${name} (${seconds}s)`);
  } else {
    failed.push(name);
    console.log(
      `FAIL ${name} (${seconds}s)\n${result.output.trim().split('\n').slice(0, 30).join('\n')}\n`,
    );
    mkdirSync(logDir, { recursive: true });
    writeFileSync(path.join(logDir, `${name}.log`), result.output);
  }
}

await worker.stop();
const total = ((Date.now() - started) / 1000).toFixed(0);
const passed = suites.length - failed.length;
console.log(
  `integration: ${passed} passed, ${failed.length} failed (${total}s)`,
);
if (failed.length) {
  mkdirSync(logDir, { recursive: true });
  writeFileSync(path.join(logDir, 'server.log'), worker.log());
}
process.exit(failed.length ? 1 : 0);
