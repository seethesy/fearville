// Browser smoke suite. Run it with `npm run test:browser`
// (scripts/run-browser.mjs), which serves the compiled Worker once for each
// Playwright worker, each with a fresh local D1, and passes their addresses in
// BROWSER_TEST_SERVERS.
import { defineConfig, devices } from '@playwright/test';

if (!process.env.BROWSER_TEST_SERVERS)
  throw Error(
    'BROWSER_TEST_SERVERS is not set. Run the suite with `npm run test:browser`.',
  );
const servers = JSON.parse(process.env.BROWSER_TEST_SERVERS) as {
  url: string;
  sql: string;
}[];
// Playwright loads this file again in each worker process, where the index
// tells it which server is its own.
const server = servers[Number(process.env.TEST_PARALLEL_INDEX ?? 0)];
const baseURL = server.url;
// Where `d1` (tests/local-d1.mjs) runs a spec's fixture SQL.
process.env.CT_D1_URL = server.sql;
// Local-only override for machines that cannot download Playwright's Chromium.
// Video needs Playwright's ffmpeg, which is installed alongside its Chromium,
// so it is off when the override is used. CI never sets it.
const executablePath = process.env.PW_CHROMIUM_EXECUTABLE || undefined;

export default defineConfig({
  testDir: 'tests/browser',
  outputDir: 'work/browser-logs/test-results',
  // The tests of one file run in order on one server: fixture tables have
  // fixed codes.
  fullyParallel: false,
  workers: servers.length,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // CI runs the suite as 6 shards: each writes a blob report that
  // the `browser` job merges into one HTML report. Locally, re-run one shard
  // with `npm run test:browser -- --shard=2/6`.
  reporter: process.env.CI
    ? [['list'], ['blob', { outputDir: 'work/browser-logs/blob' }]]
    : [
        ['list'],
        ['html', { outputFolder: 'work/browser-logs/report', open: 'never' }],
      ],
  use: {
    baseURL,
    // Every spec starts past the app's animations (lib/motion.ts); a spec
    // that checks one clears this item.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: new URL(baseURL).origin,
          localStorage: [{ name: 'fearville-motion', value: 'off' }],
        },
      ],
    },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: executablePath ? 'off' : 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: executablePath ? { executablePath } : {},
      },
    },
  ],
});
