import { database } from '@/db';
import { hash } from './credentials';

/**
 * Counts requests per client IP (`cf-connecting-ip`), `kind` and minute in
 * D1 `rate_limits` and throws once the count passes `limit`. Costs one D1
 * write per call.
 */
export async function limited(r: Request, kind: string, limit: number) {
  const now = Date.now(),
    window = Math.floor(now / 60000),
    ip = r.headers.get('cf-connecting-ip') || 'local';
  const key = await hash(ip + ':' + kind + ':' + window);
  const db = database();
  const row = await db
    .prepare(
      'INSERT INTO rate_limits (key,count,expires) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count',
    )
    .bind(key, now + 120000)
    .first<{ count: number }>();
  if ((row?.count || 0) > limit)
    throw Error('Too many attempts. Wait a minute and try again.');
  if (Math.random() < 0.03)
    await db
      .prepare('DELETE FROM rate_limits WHERE expires < ?')
      .bind(now)
      .run();
}
