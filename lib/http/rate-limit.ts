import { database } from '@/db';
import { countAttempt } from './rate-count';

/**
 * Counts requests per client IP (`cf-connecting-ip`), `kind` and minute in
 * D1 `rate_limits` and throws once the count passes `limit`.
 */
export function limited(r: Request, kind: string, limit: number) {
  return countAttempt(
    database(),
    r.headers.get('cf-connecting-ip') || 'local',
    kind,
    limit,
  );
}

/**
 * Like {@link limited}, keyed by a caller-chosen id instead of the client IP:
 * a table credential hash or an account id (FEAR-15).
 */
export function limitedBy(id: string, kind: string, limit: number) {
  return countAttempt(database(), id, kind, limit);
}
