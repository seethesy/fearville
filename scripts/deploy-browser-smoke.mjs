// Browser smoke on staging, run by deploy-environment.yml after the HTTP
// smoke and before production is touched: tests/browser/deployed-smoke.spec.ts
// in Chromium against https://staging.fearville.app, signed in as a temporary
// account that this script adds and removes, whether the smoke passes or not.
// It has no production mode.
import { spawn } from 'node:child_process';
import { remoteQuery } from './remote-database.mjs';
import {
  addSmokeAccounts,
  removeSmokeAccounts,
  smokeAccounts,
} from './smoke-accounts.mjs';

if (process.env.DEPLOY_ENVIRONMENT !== 'staging')
  throw Error('The browser smoke runs on staging only.');
const query = (sql, params) => remoteQuery('staging', sql, params);
const accounts = smokeAccounts(1);
// Playwright can print request headers when a request fails.
console.log(`::add-mask::${accounts[0].token}`);

// A cancelled job stops the browser here and still removes the account.
let smoke;
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => smoke?.kill());

// The browser needs none of the deployment credentials.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('CLOUDFLARE_')),
);
try {
  await addSmokeAccounts(query, accounts);
  process.exitCode = await new Promise((resolve) => {
    smoke = spawn(
      process.execPath,
      [
        'node_modules/@playwright/test/cli.js',
        'test',
        '--config',
        'tests/browser/deployed.config.ts',
      ],
      {
        env: {
          ...env,
          // One server, without the SQL endpoint a local one has.
          BROWSER_TEST_SERVERS: JSON.stringify([
            { url: 'https://staging.fearville.app', sql: '' },
          ]),
          SMOKE_ACCOUNT_TOKEN: accounts[0].token,
        },
        stdio: 'inherit',
      },
    );
    smoke.on('error', () => resolve(1));
    smoke.on('close', (code) => resolve(code ?? 1));
  });
} finally {
  await removeSmokeAccounts(query, accounts);
}
