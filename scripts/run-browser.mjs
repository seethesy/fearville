// Browser smoke suite: Playwright against the compiled Worker with a fresh
// local D1, started exactly as the integration runner does. It runs in
// Chromium; CI adds the WebKit project with `--project=webkit`.
//
//   npm run test:browser                        build, migrate, run tests/browser/
//   npm run test:browser -- --no-build          reuse the existing dist/ build
//   npm run test:browser -- --build-only        build and migrate into dist/, run nothing
//   npm run test:browser -- --workers=2         two spec files at a time (default: one)
//   npm run test:browser -- --shard=2/6         the second of six shards, split by measured time
//   npm run test:browser -- recap               extra arguments go to `playwright test`
//
// Each Playwright worker has a compiled Worker and a local D1 of its own:
// fixture tables have fixed codes and rate limits count per server, so two
// specs on one server would disturb each other.
//
// Chromium comes from `npx playwright install --only-shell chromium`. Where
// that download is blocked, set PW_CHROMIUM_EXECUTABLE to a local
// Chrome/Chromium binary (local runs only; CI installs Playwright's own).
//
// Evidence for failures is written to work/browser-logs/: Playwright traces,
// screenshots and videos (test-results/), the HTML report (report/) and each
// Worker's output (server-1.log, ...). CI uploads that folder when the job
// fails.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { browserShards } from './browser-shards.mjs';
import {
  builtDatabase,
  buildWithDatabase,
  migrateDatabase,
  startLocalWorker,
} from './local-worker.mjs';

const args = process.argv.slice(2);
const skipBuild = args.includes('--no-build');
const buildOnly = args.includes('--build-only');
const workersArg = args.find((arg) => arg.startsWith('--workers='));
const workers = workersArg ? Number(workersArg.slice('--workers='.length)) : 1;
if (!Number.isInteger(workers) || workers < 1)
  throw new Error('--workers takes a whole number of 1 or more.');
let passthrough = args.filter(
  (arg) => arg !== '--no-build' && arg !== workersArg,
);
if (!passthrough.some((arg) => arg.startsWith('--project')))
  passthrough.push('--project=chromium');
// A shard of the whole suite runs its own list of spec files
// (scripts/browser-shards.mjs). With a filter of its own beside it, the shard
// is Playwright's to split.
const env = { ...process.env };
const shardArg = passthrough.find((arg) => arg.startsWith('--shard='));
if (shardArg && passthrough.every((arg) => arg.startsWith('--'))) {
  const [shard, count] = shardArg
    .slice('--shard='.length)
    .split('/')
    .map(Number);
  const own = browserShards(count)[shard - 1];
  if (!own?.files.length)
    throw new Error(`${shardArg} has no spec files to run.`);
  passthrough = passthrough
    .filter((arg) => arg !== shardArg)
    .concat(own.files.map((file) => `tests/browser/${file}`));
  // Shard reports are merged from one folder, so each needs its own name.
  env.PLAYWRIGHT_BLOB_OUTPUT_NAME = `report-${shard}.zip`;
  console.log(
    `Shard ${shard} of ${count}: ${own.files.length} spec files, about ${Math.round(own.seconds)} s of tests.`,
  );
}
const logDir = path.join('work', 'browser-logs');
rmSync(logDir, { recursive: true, force: true });
mkdirSync(logDir, { recursive: true });

if (!skipBuild) await buildWithDatabase({ logDir });
if (buildOnly) process.exit(0);
const template = builtDatabase() ?? (await migrateDatabase({ logDir }));
const servers = await Promise.all(
  Array.from({ length: workers }, (_, i) =>
    startLocalWorker({ logDir, name: String(i + 1), template }),
  ),
);
const code = await new Promise((resolve) => {
  const child = spawn(
    process.execPath,
    ['node_modules/@playwright/test/cli.js', 'test', ...passthrough],
    {
      env: {
        ...env,
        BROWSER_TEST_SERVERS: JSON.stringify(
          servers.map(({ url, sql }) => ({ url, sql })),
        ),
      },
      stdio: 'inherit',
    },
  );
  child.on('close', (status) => resolve(status ?? 1));
});
await Promise.all(servers.map((server) => server.stop()));
servers.forEach((server, i) =>
  writeFileSync(path.join(logDir, `server-${i + 1}.log`), server.log()),
);
process.exit(code);
