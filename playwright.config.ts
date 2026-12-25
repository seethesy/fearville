// Browser smoke suite. Run it with `npm run test:browser`
// (scripts/run-browser.mjs), which serves the compiled Worker with a fresh
// local D1 and passes its address in BROWSER_TEST_URL.
import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.BROWSER_TEST_URL;
if (!baseURL)
  throw Error(
    'BROWSER_TEST_URL is not set. Run the suite with `npm run test:browser`.',
  );
// Local-only override for machines that cannot download Playwright's Chromium.
// Video needs Playwright's ffmpeg, which is installed alongside its Chromium,
// so it is off when the override is used. CI never sets it.
const executablePath = process.env.PW_CHROMIUM_EXECUTABLE || undefined;

export default defineConfig({
  testDir: 'tests/browser',
  outputDir: 'work/browser-logs/test-results',
  // Fixture tables have fixed codes and share one local database.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  // CI retries a failed test once and lists it as flaky when it then passes
  // (docs/testing.md#flaky-tests). Locally a failure is a failure.
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // CI runs the suite as 6 shards: each writes a blob report that
  // the `browser` job merges into one HTML report. Locally, re-run one shard
  // with `npm run test:browser -- --shard=2/6`. browser-reporter.mjs names
  // the failed and flaky tests at the end, one block each.
  reporter: process.env.CI
    ? [
        ['list'],
        ['./scripts/browser-reporter.mjs'],
        ['blob', { outputDir: 'work/browser-logs/blob' }],
      ]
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
    // Safari's engine on an iPhone profile, for the tests whose title carries
    // the tag (onPhone in tests/browser/support.ts). CI only: run-browser.mjs
    // runs Chromium alone unless `--project` says otherwise.
    {
      name: 'webkit',
      grep: /@webkit/,
      use: { ...devices['iPhone 15'] },
    },
  ],
});
