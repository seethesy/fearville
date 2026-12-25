// Each test file starts on an empty database with every migration applied.
/// <reference types="@cloudflare/vitest-pool-workers/types" />
import { applyD1Migrations, type D1Migration } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { database } from '@/db';

await applyD1Migrations(
  database(),
  (env as unknown as { MIGRATIONS: D1Migration[] }).MIGRATIONS,
);
