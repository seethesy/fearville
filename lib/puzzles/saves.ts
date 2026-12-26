import { UserError } from '../http/response.ts';
import { OWNED, type Owner } from './attempts.ts';

/** How many puzzles an account may keep. */
export const MOST_SAVED = 100;
/** `code` of the refusal at that limit. */
export const SAVES_FULL = 'SAVES_FULL';

/** Keeps the puzzle of one of the account's attempts; twice is once. */
export async function savePuzzle(
  db: D1Database,
  account: string,
  attempt: string,
  now: number,
) {
  const owner: Owner = { account, guest: null };
  const row = await db
    .prepare(`SELECT board_key FROM puzzle_attempts WHERE ${OWNED} AND id=?3`)
    .bind(owner.account, owner.guest, attempt)
    .first<{ board_key: string }>();
  if (!row) throw new UserError('This puzzle is no longer kept.', 404);
  // Counted and written in one statement, so two at once cannot pass the
  // limit. A puzzle saved before gets the id it had, by which its address and
  // the attempt left unfinished from the Saved tab know it.
  await db
    .prepare(
      "INSERT INTO puzzle_saves(id,account,pattern,level,seed,revision,board_key,puzzle,created) SELECT COALESCE((SELECT b.ref FROM puzzle_attempts b WHERE b.account=a.account AND b.board_key=a.board_key AND b.source='saved' ORDER BY b.updated DESC LIMIT 1),?1),account,pattern,level,seed,revision,board_key,puzzle,?2 FROM puzzle_attempts a WHERE id=?3 AND account=?4 AND (SELECT COUNT(*) FROM puzzle_saves WHERE account=?4)<?5 ON CONFLICT DO NOTHING",
    )
    .bind(crypto.randomUUID(), now, attempt, account, MOST_SAVED)
    .run();
  const kept = await db
    .prepare('SELECT 1 FROM puzzle_saves WHERE account=? AND board_key=?')
    .bind(account, row.board_key)
    .first();
  if (!kept)
    throw new UserError(
      `You have ${MOST_SAVED} saved puzzles, the most there can be. Remove one to save this one.`,
      409,
      SAVES_FULL,
    );
}

/** Lets go of a saved puzzle, named by itself or by an attempt at it. */
export async function unsavePuzzle(
  db: D1Database,
  account: string,
  named: { save: string } | { attempt: string },
) {
  const [where, id] =
    'save' in named
      ? ['id=?2', named.save]
      : [
          'board_key=(SELECT board_key FROM puzzle_attempts WHERE id=?2 AND account=?1)',
          named.attempt,
        ];
  await db
    .prepare(`DELETE FROM puzzle_saves WHERE account=?1 AND ${where}`)
    .bind(account, id)
    .run();
}
