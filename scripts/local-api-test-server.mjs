// Serve the compiled API worker directly, avoiding Wrangler's development
// proxy restarts on Windows. Miniflare is supplied by the locked Wrangler tree.
// Run `npm run build` first. Uses only the project's local D1 database.
// PORT overrides the default 3001 (used by scripts/local-worker.mjs).
// Static files in dist/client are served ahead of the Worker, as Cloudflare
// does in production, so pages hydrate (browser suite).
// SQL_PORT opens a loopback endpoint that runs POSTed SQL on the Worker's D1
// and answers with one `{ results }` per statement. Test suites reach the
// database through it (tests/local-d1.ts): a second process that opens the
// same SQLite file collides with the Worker's own writes (SQLITE_BUSY).
// A POST to `/scheduled` on that port runs the Worker's cron handler once;
// with `?later=<ms>` as if that much time had gone by.
import { Miniflare } from 'miniflare';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { splitStatements } from './sql-statements.mjs';

// A voice service on this computer (scripts/voice-trial/table.mjs). Without
// one the Worker has no voice, as in every test suite.
const voice = Object.fromEntries(
  ['VOICE_URL', 'VOICE_API_KEY', 'VOICE_API_SECRET'].flatMap((key) =>
    process.env[key] ? [[key, process.env[key]]] : [],
  ),
);
const root = path.resolve('dist/server');
const files = fs
  .readdirSync(root, { recursive: true })
  .filter((file) => file.endsWith('.js'));
files.sort((a, b) => Number(b === 'index.js') - Number(a === 'index.js'));
// The local runtime closes a connection when the Worker answers before it has
// read the request body (a rejected credential, a rate limit). The next
// request a client sends on that connection, or the response itself, then
// fails with ECONNRESET. Production sits behind Cloudflare's edge, which
// absorbs this. So the entry module reads each small body to the end before
// the Worker sees the request; the Worker's branch of it stays buffered.
//
// Nothing can wait out a time limit of hours. The cron handler, and the live
// tables it looks at, therefore read the clock at the time the run is for.
const entry = `
import worker from './index.js';
export * from './index.js';
const LIMIT = 65536;
const clock = Date.now.bind(Date);
let later = 0;
Date.now = () => clock() + later;
export default {
  async fetch(request, env, context) {
    const length = request.headers.get('content-length');
    if (request.body && (length === null || Number(length) <= LIMIT))
      await request.clone().arrayBuffer();
    return worker.fetch(request, env, context);
  },
  async scheduled(controller, env, context) {
    later = Math.max(0, controller.scheduledTime - clock());
    try {
      await worker.scheduled(controller, env, context);
    } finally {
      later = 0;
    }
  },
};
`;
// Opened before the Worker starts: Miniflare takes free ports for itself and
// could otherwise take this one. Callers wait for the Worker before they use it.
if (process.env.SQL_PORT) {
  const sqlServer = http.createServer(async (request, response) => {
    try {
      const { pathname, searchParams } = new URL(request.url, 'http://local');
      if (pathname === '/scheduled') {
        // Run the Worker's cron handler once, as the hourly trigger does.
        const outcome = await (
          await worker.getWorker()
        ).scheduled({
          scheduledTime: new Date(
            Date.now() + Number(searchParams.get('later') ?? 0),
          ),
        });
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(outcome));
        return;
      }
      const statements = splitStatements(await text(request));
      const db = await worker.getD1Database('DB');
      const answers = statements.length
        ? await db.batch(statements.map((statement) => db.prepare(statement)))
        : [];
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(answers.map(({ results }) => ({ results }))));
    } catch (error) {
      response.writeHead(500, { 'Content-Type': 'text/plain' });
      response.end(error instanceof Error ? error.message : String(error));
    }
  });
  await new Promise((resolve) =>
    sqlServer.listen(Number(process.env.SQL_PORT), '127.0.0.1', resolve),
  );
}
const worker = new Miniflare({
  name: 'fearville-api-validation',
  modules: [
    {
      type: 'ESModule',
      path: path.join(root, 'local-entry.js'),
      contents: entry,
    },
    ...files.map((file) => ({
      type: 'ESModule',
      path: path.join(root, file),
      contents: fs.readFileSync(path.join(root, file), 'utf8'),
    })),
  ],
  modulesRoot: root,
  compatibilityDate: '2026-05-15',
  compatibilityFlags: ['nodejs_compat'],
  // Explicit local signal; staging tools refuse a missing ENVIRONMENT.
  // The admin of tests/local-switches.ts.
  bindings: {
    ENVIRONMENT: 'local',
    ADMIN_EMAIL_ALLOWLIST: 'switches@example.invalid',
    ...voice,
  },
  d1Databases: { DB: '00000000-0000-4000-8000-000000000000' },
  d1Persist: path.join(process.env.CT_D1_PERSIST || '.wrangler/state', 'v3/d1'),
  durableObjects: { GAME_TABLE: { className: 'GameTable', useSQLite: true } },
  durableObjectsPersist: path.join(
    process.env.CT_D1_PERSIST || '.wrangler/state',
    'v3/do',
  ),
  assets: {
    directory: path.resolve('dist/client'),
    routerConfig: { has_user_worker: true },
  },
  port: Number(process.env.PORT) || 3001,
});
console.log('Local production API worker:', String(await worker.ready));
if (process.env.SQL_PORT)
  console.log('Local D1 SQL endpoint: port', process.env.SQL_PORT);
const shutdown = async () => {
  await worker.dispose();
  process.exit();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('message', (message) => {
  if (message === 'shutdown') void shutdown();
});
process.on('disconnect', shutdown);
