// FEAR-28: closing a lobby deletes its session and, by cascade, every member
// credential, which would leave seated players unable to tell "the Storyteller
// closed the lobby" from "your credential expired". Closing therefore keeps a
// tombstone for each non-host credential until it would have expired. A
// tombstone says only that the lobby closed: no code, seat or game state.
export const LOBBY_CLOSED = 'The Storyteller closed this lobby.';

// Statements for one atomic batch: prune lapsed tombstones, record this
// lobby's seated credentials, then delete the session (members cascade).
export function closeLobbyStatements(
  db: D1Database,
  code: string,
  now: number,
) {
  return [
    db.prepare('DELETE FROM lobby_closures WHERE expires<=?').bind(now),
    db
      .prepare(
        'INSERT OR REPLACE INTO lobby_closures (token_hash,closed,expires) SELECT token_hash,?,expires FROM members WHERE code=? AND host=0 AND expires>?',
      )
      .bind(now, code, now),
    db.prepare('DELETE FROM sessions WHERE code=?').bind(code),
  ];
}

export async function wasClosed(
  db: D1Database,
  tokenHash: string,
  now: number,
): Promise<boolean> {
  return !!(await db
    .prepare(
      'SELECT 1 AS closed FROM lobby_closures WHERE token_hash=? AND expires>?',
    )
    .bind(tokenHash, now)
    .first());
}
