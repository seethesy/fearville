import type { Level } from '../../rite/levels.ts';
import type { Owner } from '../attempts.ts';
import { setOf, type SpellAnswer, type SpellBoard } from './board.ts';
import { nextSpell, RECENT_PUZZLES } from './next.ts';

// The order in which a player meets the sets of letters of each level
// (`spell_letters`): one row for a set, with how often it was dealt.

const OWN = '(account=?1 OR (account IS NULL AND guest=?2))';

/** The seed of a player's next puzzle, and the round its letters are in. */
export async function nextSeed(db: D1Database, owner: Owner, level: Level) {
  const { account, guest } = owner;
  const [met, last] = await db.batch<{ letters: string; times: number }>([
    db
      .prepare(
        `SELECT letters,times FROM spell_letters WHERE ${OWN} AND level=?3`,
      )
      .bind(account, guest, level),
    db
      .prepare(
        `SELECT words AS letters,0 AS times FROM spell_letters WHERE ${OWN} ORDER BY dealt DESC LIMIT ?3`,
      )
      .bind(account, guest, RECENT_PUZZLES),
  ]);
  return nextSpell(level, {
    times: new Map(met.results.map((row) => [row.letters, row.times])),
    recent: new Set(last.results.flatMap((row) => row.letters.split(' '))),
  });
}

/**
 * Remembers a puzzle that is being opened. One that a link, a friend or a
 * replay brought counts as met once; one from `nextSeed` as its round says.
 */
export const remember = (
  db: D1Database,
  { account, guest }: Owner,
  puzzle: { level: Level; board: SpellBoard; answer: SpellAnswer },
  times: number,
  now: number,
  expires: number,
) =>
  db
    .prepare(
      `INSERT INTO spell_letters(id,account,guest,level,letters,times,words,dealt,expires) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(${account ? 'account' : 'guest'},level,letters) DO UPDATE SET times=MAX(times,excluded.times),words=excluded.words,dealt=excluded.dealt,expires=excluded.expires`,
    )
    .bind(
      crypto.randomUUID(),
      account,
      account ? null : guest,
      puzzle.level,
      setOf(puzzle.board),
      times,
      puzzle.answer.words.join(' '),
      now,
      account ? null : expires,
    );

/** What a guest met counts for the account that signs in. */
export const claimLetters = (
  db: D1Database,
  account: string,
  guest: string,
) => [
  db
    .prepare(
      'INSERT INTO spell_letters(id,account,guest,level,letters,times,words,dealt,expires) SELECT lower(hex(randomblob(16))),?1,NULL,level,letters,times,words,dealt,NULL FROM spell_letters WHERE account IS NULL AND guest=?2 ON CONFLICT(account,level,letters) DO UPDATE SET times=MAX(times,excluded.times),words=CASE WHEN excluded.dealt>dealt THEN excluded.words ELSE words END,dealt=MAX(dealt,excluded.dealt)',
    )
    .bind(account, guest),
  db
    .prepare('DELETE FROM spell_letters WHERE account IS NULL AND guest=?')
    .bind(guest),
];
