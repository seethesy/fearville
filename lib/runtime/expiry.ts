// Scheduled cleanup of rows that have lapsed. Requests still delete some of
// these as they go (rate limits, closed-lobby records, confirmations); this
// is what bounds the tables nobody happens to touch.
import { LEFT_IDLE } from '../game/table-object/presence.ts';
import { logTableFault } from '../http/response.ts';

/** Tables whose rows carry their own `expires` time, in milliseconds. */
export const EXPIRING_TABLES = [
  'account_sessions',
  'oauth_flows',
  'native_codes',
  'rate_limits',
  'lobby_closures',
  'admin_confirmations',
  'members',
  'puzzle_attempts',
  'puzzle_visits',
  'spell_letters',
] as const;

/**
 * Delete every lapsed row, in one transaction. A row lapses at its
 * `expires` time; no read accepts it from then on, so nothing that still
 * works is removed.
 *
 * Two tables have no time of their own and follow the rows they hang from:
 * - `admin_views` goes when its account session is gone;
 * - `admin_table_grants` goes when its table is gone, and an observer's
 *   grant goes with its credential. An admin's sandbox grant stays while
 *   the sandbox table exists: it is how the admin finds that table again
 *   after the hour-long credential has lapsed.
 *
 * Returns the rows deleted per table.
 */
export async function pruneExpired(db: D1Database, now: number) {
  const tables = [...EXPIRING_TABLES, 'admin_views', 'admin_table_grants'];
  const results = await db.batch([
    ...EXPIRING_TABLES.map((table) =>
      db.prepare(`DELETE FROM ${table} WHERE expires<=?`).bind(now),
    ),
    // After the sessions and credentials above, in the same transaction.
    db.prepare(
      'DELETE FROM admin_views WHERE session NOT IN (SELECT hash FROM account_sessions)',
    ),
    db.prepare(
      "DELETE FROM admin_table_grants WHERE code NOT IN (SELECT code FROM sessions) OR (mode='observe' AND token NOT IN (SELECT token_hash FROM members))",
    ),
  ]);
  return Object.fromEntries(
    tables.map((table, i) => [table, results[i].meta.changes ?? 0]),
  ) as Record<(typeof tables)[number], number>;
}

/** Live tables one run looks at, and how many of them at once. */
export const TABLES_PER_RUN = 100;
const AT_ONCE = 10;

/**
 * Has live tables look whether everyone has left them (`look`, the table
 * object's `lookIfLeft`). A table deletes itself on its own alarm; this finds
 * the ones without such an alarm: a table that holds no mark of who was there
 * last, or whose alarm was lost. Only the object knows who has the table
 * open, so it decides, and a table without a mark starts its countdown here.
 * No table younger than the shortest countdown can be due. The choice is
 * random, so tables that stay open never keep the others from their turn. One
 * table's failure is logged and holds up no other.
 */
export async function lookAtTables(
  db: D1Database,
  now: number,
  look: (code: string) => Promise<unknown>,
) {
  const { results } = await db
    .prepare(
      'SELECT code FROM sessions WHERE created<=? ORDER BY random() LIMIT ?',
    )
    .bind(now - LEFT_IDLE, TABLES_PER_RUN)
    .all<{ code: string }>();
  for (let i = 0; i < results.length; i += AT_ONCE)
    await Promise.all(
      results
        .slice(i, i + AT_ONCE)
        .map(({ code }) =>
          look(code).catch((error) =>
            logTableFault(error, 'lookAtTables', code),
          ),
        ),
    );
}
