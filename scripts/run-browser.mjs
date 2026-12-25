// Browser smoke suite: Playwright against the compiled Worker with a fresh
// local D1, started exactly as the integration runner does. It runs in
// Chromium; CI adds the WebKit project with `--project=webkit`.
//
//   npm run test:browser                        build, migrate, run tests/browser/
//   npm run test:browser -- --no-build          reuse the existing dist/ build
//   npm run test:browser -- recap               extra arguments go to `playwright test`
//
// Chromium comes from `npx playwright install chromium`. Where that download
// is blocked, set PW_CHROMIUM_EXECUTABLE to a local Chrome/Chromium binary
// (local runs only; CI installs Playwright's own Chromium).
//
// Evidence for failures is written to work/browser-logs/: Playwright traces,
// screenshots and videos (test-results/), the HTML report (report/) and the
// Worker's output (server.log). CI uploads that folder when the job fails.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { startLocalWorker } from './local-worker.mjs';

const args = process.argv.slice(2);
const skipBuild = args.includes('--no-build');
const passthrough = args.filter((arg) => arg !== '--no-build');
if (!passthrough.some((arg) => arg.startsWith('--project')))
  passthrough.push('--project=chromium');
const logDir = path.join('work', 'browser-logs');
rmSync(logDir, { recursive: true, force: true });
mkdirSync(logDir, { recursive: true });

const worker = await startLocalWorker({ build: !skipBuild, logDir });
const code = await new Promise((resolve) => {
  const child = spawn(
    process.execPath,
    ['node_modules/@playwright/test/cli.js', 'test', ...passthrough],
    {
      env: {
        ...process.env,
        BROWSER_TEST_URL: worker.url,
        CT_D1_URL: worker.sql,
      },
      stdio: 'inherit',
    },
  );
  child.on('close', (status) => resolve(status ?? 1));
});
await worker.stop();
writeFileSync(path.join(logDir, 'server.log'), worker.log());
process.exit(code);
