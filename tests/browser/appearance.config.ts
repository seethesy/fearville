// The appearance report's captures (.github/workflows/appearance.yml): only
// appearance.shots.ts, at phone size, compared with the pictures in
// work/appearance/main/. CI runs it in the Playwright container, so fonts and
// rendering are the same on both sides; pictures taken anywhere else differ.
import { defineConfig } from '@playwright/test';
import suite from '../../playwright.config.ts';

export default defineConfig({
  ...suite,
  testDir: '.',
  testMatch: 'appearance.shots.ts',
  outputDir: '../../work/appearance/results',
  snapshotPathTemplate: '{testDir}/../../work/appearance/main/{arg}{ext}',
  retries: 0,
  expect: {
    timeout: 15_000,
    // Both sides come from the same renderer, so a small change in colour
    // counts; Playwright's default threshold would let it through.
    toHaveScreenshot: { threshold: 0.02 },
  },
  reporter: [
    ['list'],
    ['json', { outputFile: '../../work/appearance/results.json' }],
  ],
  use: { ...suite.use, trace: 'off', video: 'off', screenshot: 'off' },
  projects: suite.projects?.filter(({ name }) => name === 'chromium'),
});
