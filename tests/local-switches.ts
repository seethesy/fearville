// Remote switches on the test server, turned through the admin console's own
// request, so the server drops its cached switches and the next request reads
// the new one. Local only: the server's allowlist names this admin
// (scripts/local-api-test-server.mjs).
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { switchDef, type SwitchState } from '../lib/flags/catalog.ts';
import { d1 } from './local-d1.ts';

const EMAIL = 'switches@example.invalid';
let credential: string | undefined;

/** A session of the test server's admin, made once for each process. */
function admin() {
  if (credential) return credential;
  credential = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(credential).digest('hex');
  d1(
    `INSERT OR IGNORE INTO accounts(id,name,email,handle,created,role,google_email) VALUES ('switch-admin','Switches','${EMAIL}','switch-admin',0,'admin','${EMAIL}');
INSERT INTO account_sessions(hash,account,expires,provider,verified_email,issued) VALUES ('${hash}','switch-admin',${Date.now() + 3600000},'google','${EMAIL}',${Date.now()});`,
  );
  return credential;
}

/** Headers of a request by that admin, whose session stands for any other. */
export const adminHeaders = () => ({
  'X-Account-Authorization': 'Bearer ' + admin(),
});

/** Turn a switch of the server at `base` on or off. */
export async function setSwitch(
  base: string,
  key: string,
  value: Exclude<SwitchState, 'kill'>,
) {
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
  const response = await fetch(base + '/api/admin', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...adminHeaders(),
    },
    body: JSON.stringify({ action: 'switch', key, value }),
  });
  assert.equal(response.status, 200, await response.text());
}

/** Put a switch back to the state it starts in. */
export const resetSwitch = (base: string, key: string) =>
  setSwitch(base, key, switchDef(key)?.initial ?? 'on');
