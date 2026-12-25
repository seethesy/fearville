// The temporary accounts a smoke test signs in with, and their removal. Used
// by scripts/deploy-smoke.mjs and scripts/deploy-browser-smoke.mjs on a
// deployed environment, and by tests/browser/deployed-smoke.spec.ts on the
// local test server. `query(sql, params)` runs one statement and resolves to
// `[{ results }]`, as `remoteQuery` (scripts/remote-database.mjs) does.
import { createHash, randomBytes } from 'node:crypto';

/** How long a smoke account's sign-in works if its removal never runs. */
const LIFETIME = 300_000;
const IN = 'IN (SELECT value FROM json_each(?))';

/** New accounts for one run: ids nobody else uses, each with a credential. */
export function smokeAccounts(count) {
  const run = 'release-smoke-' + randomBytes(8).toString('hex');
  return Array.from({ length: count }, (_, i) => ({
    id: `${run}-${i + 1}`,
    token: randomBytes(32).toString('base64url'),
  }));
}

export async function addSmokeAccounts(query, accounts, now = Date.now()) {
  for (const { id, token } of accounts) {
    await query(
      'INSERT INTO accounts(id,name,email,created) VALUES (?,?,?,?)',
      [id, 'Release smoke test', id + '@example.invalid', now],
    );
    await query(
      'INSERT INTO account_sessions(hash,account,expires) VALUES (?,?,?)',
      [createHash('sha256').update(token).digest('hex'), id, now + LIFETIME],
    );
  }
}

/**
 * Delete the tables these accounts host and the accounts, with everything
 * that belongs to either. Throws when a row of theirs is still there.
 */
export async function removeSmokeAccounts(query, accounts) {
  const ids = JSON.stringify(accounts.map(({ id }) => id));
  const [hosted] = await query(
    `SELECT code FROM account_seats WHERE host=1 AND account ${IN}`,
    [ids],
  );
  const codes = JSON.stringify(hosted.results.map(({ code }) => code));
  await query(`DELETE FROM sessions WHERE code ${IN}`, [codes]);
  await query(`DELETE FROM accounts WHERE id ${IN}`, [ids]);
  const [rest] = await query(
    `SELECT (SELECT COUNT(*) FROM accounts WHERE id ${IN})+(SELECT COUNT(*) FROM sessions WHERE code ${IN}) AS remaining`,
    [ids, codes],
  );
  if (rest.results[0].remaining !== 0)
    throw Error('Smoke accounts or tables were not removed.');
}
