// Deleting a table deletes its session and, by cascade, every member
// credential, which would leave seated players unable to tell "this table was
// closed" from "your credential expired". Closing therefore keeps a tombstone
// for each credential until it would have expired. A tombstone says only that
// the table closed and why: no seat or game state.
//
// The reason is in the row's key. A lobby its Storyteller closed is kept under
// each player's credential; a table that everyone had left under `left:` and
// the credential, and once more under `left:` and the table's code, for
// whoever opens an old link without a seat.

/** What a closed table's seat is told, and how a client knows which it was. */
export type Closure = {
  error: string;
  reason: 'lobbyClosed' | 'everyoneLeft';
};
export const LOBBY_CLOSED: Closure = {
  error: 'The Storyteller closed this lobby.',
  reason: 'lobbyClosed',
};
export const TABLE_LEFT: Closure = {
  error: 'This table was closed because everyone had left.',
  reason: 'everyoneLeft',
};
const LEFT = 'left:';

const pruneStatement = (db: D1Database, now: number) =>
  db.prepare('DELETE FROM lobby_closures WHERE expires<=?').bind(now);
const deleteStatement = (db: D1Database, code: string) =>
  db.prepare('DELETE FROM sessions WHERE code=?').bind(code);

// Statements for one atomic batch: prune lapsed tombstones, record this
// lobby's seated credentials, then delete the session (members cascade). An
// earlier table that had the same code says nothing any more.
export function closeLobbyStatements(
  db: D1Database,
  code: string,
  now: number,
) {
  return [
    pruneStatement(db, now),
    db
      .prepare(
        'INSERT OR REPLACE INTO lobby_closures (token_hash,closed,expires) SELECT token_hash,?,expires FROM members WHERE code=? AND host=0 AND expires>?',
      )
      .bind(now, code, now),
    db
      .prepare('DELETE FROM lobby_closures WHERE token_hash=?')
      .bind(LEFT + code),
    deleteStatement(db, code),
  ];
}

/**
 * The same for a table that everyone had left, its Storyteller included. The
 * code's own tombstone lasts as long as the last credential would have.
 * Running it again, after the session is gone, changes nothing.
 */
export function closeLeftStatements(db: D1Database, code: string, now: number) {
  return [
    pruneStatement(db, now),
    db
      .prepare(
        'INSERT OR REPLACE INTO lobby_closures (token_hash,closed,expires) SELECT ?||token_hash,?,expires FROM members WHERE code=? AND expires>?',
      )
      .bind(LEFT, now, code, now),
    db
      .prepare(
        'INSERT OR REPLACE INTO lobby_closures (token_hash,closed,expires) SELECT ?,?,MAX(expires) FROM members WHERE code=? AND expires>? GROUP BY code',
      )
      .bind(LEFT + code, now, code, now),
    deleteStatement(db, code),
  ];
}

/** Why the table of this credential is gone, or null when it was not closed. */
export async function closureOf(
  db: D1Database,
  tokenHash: string,
  now: number,
): Promise<Closure | null> {
  const row = await db
    .prepare(
      'SELECT token_hash AS key FROM lobby_closures WHERE token_hash IN (?,?) AND expires>?',
    )
    .bind(tokenHash, LEFT + tokenHash, now)
    .first<{ key: string }>();
  if (!row) return null;
  return row.key === tokenHash ? LOBBY_CLOSED : TABLE_LEFT;
}

/** Whether the last table with this code was closed because everyone left. */
export async function wasLeft(
  db: D1Database,
  code: string,
  now: number,
): Promise<boolean> {
  return !!(await db
    .prepare(
      'SELECT 1 AS closed FROM lobby_closures WHERE token_hash=? AND expires>?',
    )
    .bind(LEFT + code, now)
    .first());
}
