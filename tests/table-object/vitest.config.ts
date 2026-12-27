// Table object tests: the live table's Durable Object inside the Workers
// runtime, with a direct view of its storage, its alarm and its sockets
// (docs/testing.md#table-object-tests).
//
//   npm run test:table-object -- alarm   one file
//   npm run test:table-object            every file
import { fileURLToPath } from 'node:url';
import {
  cloudflareTest,
  readD1Migrations,
} from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig(async () => ({
  root,
  resolve: { alias: { '@': root.replace(/\/$/, '') } },
  plugins: [
    cloudflareTest({
      // The object alone: no pages and no API routes, so nothing is built.
      main: './lib/game/table-object.ts',
      wrangler: { configPath: './wrangler.local.json' },
      miniflare: {
        // As scripts/local-api-test-server.mjs sets them.
        bindings: {
          ENVIRONMENT: 'local',
          ADMIN_EMAIL_ALLOWLIST: 'switches@example.invalid',
          MIGRATIONS: await readD1Migrations(`${root}drizzle`),
        },
        durableObjects: {
          GAME_TABLE: { className: 'GameTable', useSQLite: true },
        },
      },
    }),
  ],
  test: {
    include: ['tests/table-object/*.test.ts'],
    setupFiles: ['tests/table-object/setup.ts'],
    // Its ES module wraps a CommonJS one, which this runtime cannot load as
    // it is; bundled first, it loads.
    deps: { optimizer: { ssr: { enabled: true, include: ['obscenity'] } } },
  },
}));
