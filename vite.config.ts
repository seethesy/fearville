import tailwindcss from '@tailwindcss/postcss';
import vinext from 'vinext';
import { defineConfig } from 'vite';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { rankedRoles } from './lib/game/hof/role-ranks.ts';

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === 'seatbelt';

// The event sound files present, so the app knows which events have one
// (lib/sound/files.ts). Read once per build or dev-server start.
function soundFiles() {
  try {
    return readdirSync(new URL('./public/audio/sfx/', import.meta.url));
  } catch {
    return [];
  }
}

/** What the app's code needs from Vite anywhere it runs, in the component
 * tests (tests/components/vitest.config.ts) as well as in the app. */
export const appSettings = {
  define: {
    __FEARVILLE_SOUND_FILES__: JSON.stringify(soundFiles()),
    // Worked out here so that the ratings behind it stay out of the pages.
    __FEARVILLE_ROLE_ORDER__: JSON.stringify(rankedRoles()),
    __FEARVILLE_BUILD_ID__: JSON.stringify(
      process.env.GITHUB_SHA ||
        execFileSync('git', ['rev-parse', 'HEAD'], {
          encoding: 'utf8',
        }).trim(),
    ),
  },
  css: { postcss: { plugins: [tailwindcss()] } },
};

export default defineConfig(async () => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= 'false';
  process.env.WRANGLER_LOG_PATH ??= '.wrangler/logs';
  process.env.MINIFLARE_REGISTRY_PATH ??= '.wrangler/registry';

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import('@cloudflare/vite-plugin');

  return {
    ...appSettings,
    build: { sourcemap: 'hidden' as const },
    server: isCodexSeatbeltSandbox
      ? { watch: { useFsEvents: false, usePolling: true } }
      : undefined,
    plugins: [
      vinext(),
      cloudflare({
        viteEnvironment: { name: 'rsc', childEnvironments: ['ssr'] },
        configPath: 'wrangler.jsonc',
      }),
    ],
  };
});
