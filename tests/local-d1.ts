// SQL on the test server's local D1 database, for integration fixtures and
// checks. Local D1 only.
//
// Under the integration runner each lane's server has a SQL endpoint
// (CT_D1_URL) and the SQL runs inside that server. Suites never open the
// lane's database files themselves: a second process on the same SQLite file
// collides with the server's own writes (SQLITE_BUSY), which fails either the
// fixture or an unrelated request. Without CT_D1_URL (a suite run by hand
// against a development server) the SQL runs through `wrangler d1 execute` on
// CT_D1_PERSIST, default `.wrangler/state`.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Json } from './api.ts';

const request = fileURLToPath(
  new URL('./local-d1-request.mjs', import.meta.url),
);
const maxBuffer = 64 * 1024 * 1024;

/** One row, by column name; which columns depends on the statement. */
export type Row = Json;

/**
 * Run one or more SQL statements as one batch and return one `{ results }`
 * per statement, in order. Blocks until the database has answered, so it also
 * works in a `process.on('exit')` handler. Throws when a statement fails.
 */
export function d1(sql: string): { results: Row[] }[] {
  if (process.env.CT_D1_URL)
    return JSON.parse(
      execFileSync(process.execPath, [request], {
        input: sql,
        encoding: 'utf8',
        maxBuffer,
        stdio: ['pipe', 'pipe', 'pipe'],
      }),
    );
  mkdirSync('work', { recursive: true });
  const file = path.join('work', `d1-${process.pid}.sql`);
  writeFileSync(file, sql);
  const out = execFileSync(
    process.execPath,
    [
      'node_modules/wrangler/bin/wrangler.js',
      'd1',
      'execute',
      'site-creator-d1',
      '--local',
      '--persist-to',
      process.env.CT_D1_PERSIST || '.wrangler/state',
      '--config',
      'wrangler.local.json',
      '--file',
      file,
      '--json',
    ],
    {
      encoding: 'utf8',
      maxBuffer,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, WRANGLER_LOG_PATH: '.wrangler/logs' },
    },
  );
  return JSON.parse(out.slice(out.indexOf('[')));
}

/**
 * Runs the Worker's hourly cleanup once, as it would run `later` milliseconds
 * from now: the clock stands there for it and for the live tables it looks at.
 */
export async function runCleanup(later = 0) {
  const ran = await fetch(
    new URL('/scheduled?later=' + later, process.env.CT_D1_URL),
    { method: 'POST' },
  );
  const answer = await ran.text();
  if (!ran.ok || (JSON.parse(answer) as Json).outcome !== 'ok')
    throw Error('The cleanup failed: ' + answer);
}
