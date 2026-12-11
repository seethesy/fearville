// Rate-limit counting against a D1 database passed in, so unit tests can use
// SQLite. Imports nothing at runtime.
import { hash } from './credentials.ts';
import { RATE_LIMITED } from './response.ts';

/**
 * Counts one attempt for `id` (a client IP, credential hash or account id)
 * and `kind` in the current minute, and throws {@link RATE_LIMITED} once the
 * count passes `limit`. One D1 write per call; about 3% of calls also delete
 * expired rows.
 */
export async function countAttempt(
  db: D1Database,
  id: string,
  kind: string,
  limit: number,
  now = Date.now(),
  random = Math.random,
) {
  const window = Math.floor(now / 60000);
  const key = await hash(id + ':' + kind + ':' + window);
  const row = await db
    .prepare(
      'INSERT INTO rate_limits (key,count,expires) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count',
    )
    .bind(key, now + 120000)
    .first<{ count: number }>();
  if ((row?.count || 0) > limit) throw Error(RATE_LIMITED);
  if (random() < 0.03)
    await db
      .prepare('DELETE FROM rate_limits WHERE expires < ?')
      .bind(now)
      .run();
}
