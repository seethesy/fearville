// Existing game-flow tests now create lobbies with a local account, as the UI does.
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { d1 } from './local-d1.ts';
let credential: string | undefined;
const id = 'host-fixture-' + randomBytes(8).toString('hex');
const rooms = new Set<string>();
function sql(statement: string) {
  d1(statement);
}
export async function hostFixtureFetch(
  url: string,
  options: { method?: string; headers?: HeadersInit; body?: string } = {},
) {
  assert.ok(
    ['localhost', '127.0.0.1'].includes(new URL(url).hostname),
    'Fixtures are local-only.',
  );
  const body = options.body ? JSON.parse(options.body) : {};
  const headers = new Headers(options.headers);
  // Entry limits count by address: creating a table is limited to 5 a minute.
  // A suite that opens more gives each its own address.
  if (!headers.has('cf-connecting-ip')) headers.set('cf-connecting-ip', id);
  if (
    new URL(url).pathname === '/api/session' &&
    ['create', 'createSandbox'].includes(body.action) &&
    !headers.has('X-Account-Authorization')
  ) {
    if (!credential) {
      credential = randomBytes(32).toString('base64url');
      sql(
        `INSERT INTO accounts(id,name,email,created) VALUES ('${id}','Test storyteller','${id}@example.invalid',0); INSERT INTO account_sessions(hash,account,expires) VALUES ('${createHash('sha256').update(credential).digest('hex')}','${id}',${Date.now() + 3600000});`,
      );
      process.on('exit', () => {
        try {
          sql(
            [...rooms]
              .map(
                (code) =>
                  `DELETE FROM games WHERE code='${code}'; DELETE FROM sessions WHERE code='${code}';`,
              )
              .join('\n') + `DELETE FROM accounts WHERE id='${id}';`,
          );
        } catch {
          /* Preserve the test failure if cleanup is unavailable. */
        }
      });
    }
    headers.set('X-Account-Authorization', 'Bearer ' + credential);
  }
  const response = await fetch(url, { ...options, headers });
  if (
    new URL(url).pathname === '/api/session' &&
    ['create', 'createSandbox'].includes(body.action) &&
    response.ok
  )
    rooms.add((await response.clone().json<{ code: string }>()).code);
  return response;
}
