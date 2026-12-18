// Build, migrate and serve the compiled Worker against a fresh, isolated local
// D1 database. Shared by the integration runner (scripts/run-integration.mjs)
// and the browser smoke suite (scripts/run-browser.mjs).
//
//   buildWorker({ logDir });                        once
//   const template = await migrateDatabase({ logDir });   once
//   const worker = await startLocalWorker({ logDir, template });
//   ... use worker.url, and worker.sql as CT_D1_URL ...
//   await worker.stop();
//
// Each started worker gets its own port and its own D1 persist directory (a
// copy of the migrated template, or migrated itself without one), so several
// can run side by side. `startLocalWorker({ build: true })` builds first. A failing build, migration or start prints `FAIL <step>` plus the
// last ~30 lines, writes the full output to `<logDir>/<step>.log` and exits 1.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

const wrangler = 'node_modules/wrangler/bin/wrangler.js';

function fail(label, output, logDir) {
  writeFileSync(path.join(logDir, `${label}.log`), output);
  console.log(
    `FAIL ${label}\n${output.trim().split('\n').slice(-30).join('\n')}`,
  );
  process.exit(1);
}

/** Run a command to completion, output hidden unless it fails. */
function quiet(commandArgs, label, logDir) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, commandArgs, {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', (error) => fail(label, output + error.message, logDir));
    child.on('close', (code) => {
      if (code !== 0) fail(label, output, logDir);
      resolve(output);
    });
  });
}

function freePort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** Build the Worker into dist/ once; every started worker serves it. */
export function buildWorker({ logDir }) {
  mkdirSync(logDir, { recursive: true });
  const result = spawnSync(
    process.execPath,
    ['node_modules/vinext/dist/cli.js', 'build'],
    { encoding: 'utf8' },
  );
  if (result.status !== 0)
    fail('build', `${result.stdout ?? ''}${result.stderr ?? ''}`, logDir);
}

/** A new temporary persist directory, removed when this process exits. */
function temporaryPersist() {
  const persist = mkdtempSync(path.join(tmpdir(), 'fearville-tests-'));
  process.on('exit', () => {
    try {
      rmSync(persist, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 100,
      });
    } catch {
      /* Preserve test status if Windows still holds a handle. */
    }
  });
  return persist;
}

/**
 * Apply every migration to a fresh isolated D1 persist directory and return
 * its path. Never modifies the developer database or accepts a partially
 * applied migration as success. Applying them takes Wrangler several
 * seconds, so side-by-side workers copy one migrated template instead.
 */
export async function migrateDatabase({ logDir, name = '' }) {
  mkdirSync(logDir, { recursive: true });
  const persist = temporaryPersist();
  await quiet(
    [
      wrangler,
      'd1',
      'migrations',
      'apply',
      'DB',
      '--local',
      '--config',
      'wrangler.local.json',
      '--persist-to',
      persist,
    ],
    `migrations${name ? `-${name}` : ''}`,
    logDir,
  );
  return persist;
}

/**
 * Serve dist/ on a free port from a fresh D1 persist directory: a copy of
 * `template` (from `migrateDatabase`) when given, else newly migrated. `name` keeps the step logs of side-by-side workers apart
 * (`migrations-<name>.log`, `server-<name>.log`).
 */
export async function startLocalWorker({
  build = false,
  logDir,
  name = '',
  template,
}) {
  mkdirSync(logDir, { recursive: true });
  if (build) buildWorker({ logDir });
  const suffix = name ? `-${name}` : '';
  let persist;
  if (template) {
    persist = temporaryPersist();
    cpSync(template, persist, { recursive: true });
  } else persist = await migrateDatabase({ logDir, name });

  // Start the compiled worker on a free port, with its SQL endpoint on another.
  const port = await freePort();
  let sqlPort = await freePort();
  while (sqlPort === port) sqlPort = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const server = spawn(
    process.execPath,
    ['scripts/local-api-test-server.mjs'],
    {
      env: {
        ...process.env,
        PORT: String(port),
        SQL_PORT: String(sqlPort),
        CT_D1_PERSIST: persist,
      },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    },
  );
  let log = '';
  server.stdout.on('data', (chunk) => (log += chunk));
  server.stderr.on('data', (chunk) => (log += chunk));
  const shutdown = () => {
    if (server.exitCode === null && server.connected) server.send('shutdown');
  };
  process.on('exit', shutdown);
  process.once('SIGINT', () => process.exit(130));
  process.once('SIGTERM', () => process.exit(143));
  server.on('error', (error) => {
    log += error.message;
  });

  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      await fetch(url + '/api/accounts', { signal: AbortSignal.timeout(2000) });
      // The SQL endpoint opens after the worker itself.
      const sql = await fetch(`http://127.0.0.1:${sqlPort}`, {
        method: 'POST',
        body: 'SELECT 1',
        signal: AbortSignal.timeout(2000),
      });
      if (!sql.ok) throw new Error(await sql.text());
      break;
    } catch {
      if (server.exitCode !== null || Date.now() > deadline)
        fail(`server${suffix}`, log, logDir);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  return {
    url,
    /** Runs POSTed SQL on this worker's D1; suites use it as CT_D1_URL. */
    sql: `http://127.0.0.1:${sqlPort}`,
    /** The D1 persist directory. Nothing else may open it while this runs. */
    persist,
    log: () => log,
    /** Stop the server and wait for it to exit. */
    async stop() {
      shutdown();
      await new Promise((resolve) => {
        if (server.exitCode !== null) return resolve();
        const timer = setTimeout(() => server.kill('SIGKILL'), 5000);
        server.once('close', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    },
  };
}
