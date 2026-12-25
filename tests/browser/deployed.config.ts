// The browser smoke against staging (scripts/deploy-browser-smoke.mjs): only
// deployed-smoke.spec.ts, with the suite's own browser settings, a time limit
// for the whole run and one retry for network trouble. A failure keeps
// screenshots and the console log; traces and videos stay off because a
// trace holds the session credentials.
import { defineConfig } from '@playwright/test';
import suite from '../../playwright.config.ts';

if (
  suite.use?.baseURL !== 'https://staging.fearville.app' ||
  suite.workers !== 1
)
  throw Error('The deployed smoke runs against staging only.');

export default defineConfig({
  ...suite,
  testDir: '.',
  testMatch: 'deployed-smoke.spec.ts',
  outputDir: '../../work/deployed-smoke',
  timeout: 40_000,
  globalTimeout: 90_000,
  expect: { timeout: 10_000 },
  retries: 1,
  reporter: [['list'], ['./deployed-reporter.ts']],
  use: {
    ...suite.use,
    trace: 'off',
    video: 'off',
    screenshot: 'only-on-failure',
  },
  projects: suite.projects?.filter(({ name }) => name === 'chromium'),
});
