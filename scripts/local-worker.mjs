// Build, migrate and serve the compiled Worker against a fresh, isolated local
// D1 database. Shared by the integration runner (scripts/run-integration.mjs)
// and the browser smoke suite (scripts/run-browser.mjs).
//
//   const worker = await startLocalWorker({ build: true, logDir });
//   ... use worker.url ...
//   await worker.stop();
//
// A failing build, migration or start prints `FAIL <step>` plus the last ~30
// lines, writes the full output to `<logDir>/<step>.log` and exits 1.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

const wrangler = 'node_modules/wrangler/bin/wrangler.js';

function quiet(command, commandArgs, label, logDir) {
  const result = spawnSync(command, commandArgs, {
    encoding: 'utf8',
    shell: false,
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (result.status !== 0) {
    writeFileSync(path.join(logDir, `${label}.log`), output);
    console.log(
      `FAIL ${label}\n${output.trim().split('\n').slice(-30).join('\n')}`,
    );
    process.exit(1);
  }
  return output;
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

export async function startLocalWorker({ build = true, logDir }) {
  mkdirSync(logDir, { recursive: true });
  const persist = mkdtempSync(path.join(tmpdir(), 'fearville-tests-'));
  process.env.CT_D1_PERSIST = persist;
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

  // 1. Build the worker (output hidden unless it fails).
  if (build)
    quiet(
      process.execPath,
      ['node_modules/vinext/dist/cli.js', 'build'],
      'build',
      logDir,
    );

  // 2. Migrate a fresh isolated database. Never modify the developer database
  // or accept a partially applied migration as success.
  quiet(
    process.execPath,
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
    'migrations',
    logDir,
  );

  // 3. Start the compiled worker on a free port.
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const server = spawn(
    process.execPath,
    ['scripts/local-api-test-server.mjs'],
    {
      env: { ...process.env, PORT: String(port) },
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
  process.on('SIGINT', () => process.exit(130));
  process.on('SIGTERM', () => process.exit(143));
  server.on('error', (error) => {
    log += error.message;
  });

  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      await fetch(url + '/api/accounts', { signal: AbortSignal.timeout(2000) });
      break;
    } catch {
      if (server.exitCode !== null || Date.now() > deadline) {
        writeFileSync(path.join(logDir, 'server.log'), log);
        console.log(
          `FAIL server did not start\n${log.trim().split('\n').slice(-30).join('\n')}`,
        );
        process.exit(1);
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  return {
    url,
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
