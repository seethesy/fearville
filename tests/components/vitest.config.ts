// Component tests: one component rendered in a real browser, with no build,
// Worker or database (docs/testing.md#component-tests).
//
//   npm run test:components -- bubble-picker   one file
//   npm run test:components                    every file
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { appSettings } from '../../vite.config.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
// The same local override as the browser suite's (playwright.config.ts).
const executablePath = process.env.PW_CHROMIUM_EXECUTABLE || undefined;

export default defineConfig({
  ...appSettings,
  root,
  plugins: [react()],
  resolve: {
    alias: {
      '@': root.replace(/\/$/, ''),
      // The app's build answers this import with the same file.
      'next/navigation': 'vinext/shims/navigation',
    },
  },
  // That file reads its settings from the environment, which a page lacks.
  define: { ...appSettings.define, 'process.env': {} },
  test: {
    // How long `expect.element` keeps looking, so a broken interaction fails
    // in seconds instead of at the test's own limit.
    expect: { poll: { timeout: 3000 } },
    include: ['tests/components/*.test.tsx'],
    globalSetup: ['tests/components/tables.ts'],
    setupFiles: ['tests/components/setup.ts'],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({ launchOptions: { executablePath } }),
      instances: [
        { browser: 'chromium', viewport: { width: 390, height: 844 } },
      ],
      screenshotFailures: false,
    },
  },
});
