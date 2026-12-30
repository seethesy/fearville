// Scores saved games with the formula in use: those of the old way from their
// logs, and all others from the parts D1 keeps of them. The hourly cleanup
// carries it on a little at a time, so nobody has to open a game or wait.
import { logTableFault } from '../http/response.ts';
import {
  FORMULA,
  PART_IDS,
  scored,
  type Part,
  type Parts,
  type Scored,
} from './enjoyment.ts';
import { filesOf } from './library.ts';
import type { GameLog } from './log.ts';
import { partsOf, storyOf } from './parts.ts';
import { fileParts, SCORE_COLUMNS, scoreValues } from './record.ts';
import { unpack } from './zip.ts';

/** Games looked up at a time, and how long one round may take. */
const STEP = 25;
const ROUND = 20_000;

/**
 * The games with a winner whose score is not of the formula in use, and that
 * have what it takes to score them. A game of the old way whose log is gone
 * has not, and keeps its score.
 */
const WAITING = `FROM ai_games g WHERE g.state='won' AND g.formula IS NOT ${FORMULA}
  AND (g.formula IS NOT NULL OR EXISTS (SELECT 1 FROM ai_game_logs l WHERE l.game=g.id AND l.kind='json'))`;

type SavedParts = { seat: number } & Record<Part, number | null>;
/** The parts D1 keeps of a game, seat by seat, or null for one without. */
async function savedParts(db: D1Database, game: number) {
  const { results } = await db
    .prepare(
      `SELECT seat,${PART_IDS.join(',')} FROM ai_game_seats WHERE game=? ORDER BY seat`,
    )
    .bind(game)
    .all<SavedParts>();
  return results.length &&
    results.every((r) => PART_IDS.every((p) => r[p] !== null))
    ? results.map(
        (r) => Object.fromEntries(PART_IDS.map((p) => [p, r[p]])) as Parts,
      )
    : null;
}

const setScore = SCORE_COLUMNS.map((c) => `${c}=?`).join(',');
/** Writes one game's scores, and into its log if it still has one. */
async function save(
  db: D1Database,
  game: number,
  { table, seats }: { table: Scored; seats: Scored[] },
  log: GameLog | null,
) {
  const files = log
    ? await fileParts({
        ...log,
        result: {
          ...log.result,
          enjoyment: table,
          seats: log.result.seats.map((s, i) => ({
            ...s,
            enjoyment: seats[i],
          })),
        },
      })
    : [];
  await db.batch([
    db
      .prepare(`UPDATE ai_games SET formula=?,${setScore} WHERE id=?`)
      .bind(table.formula, ...scoreValues(table), game),
    ...seats.map((s, i) =>
      db
        .prepare(`UPDATE ai_game_seats SET ${setScore} WHERE game=? AND seat=?`)
        .bind(...scoreValues(s), game, i + 1),
    ),
    // Only over a log that is there: an admin may have taken it off, or
    // deleted the game, since it was read.
    ...files.map(([kind, part, ...packed]) =>
      db
        .prepare(
          `INSERT OR REPLACE INTO ai_game_logs(game,kind,part,crc,size,data)
           SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM ai_game_logs WHERE game=?)`,
        )
        .bind(game, kind, part, ...packed, game),
    ),
    ...(['md', 'json'] as const).flatMap((kind) => {
      const parts = files.filter(([k]) => k === kind).length;
      return parts
        ? [
            db
              .prepare(
                'DELETE FROM ai_game_logs WHERE game=? AND kind=? AND part>=?',
              )
              .bind(game, kind, parts),
          ]
        : [];
    }),
  ]);
}

async function rescoreGame(db: D1Database, game: number) {
  const name = `${game}.json`;
  const file = (await filesOf(db, [game], 'json')).get(name);
  const log = file ? (JSON.parse(await unpack(file.data)) as GameLog) : null;
  // What is kept counts, with or without a log: both give the same score.
  const parts =
    (await savedParts(db, game)) ??
    (log?.result.winner
      ? partsOf(storyOf(log.seats, log.events, log.result.winner))
      : null);
  if (parts) await save(db, game, scored(parts), log);
}

/**
 * Scores the games that wait for it, newest first, until none is left or the
 * round is over. Returns how many it scored. One that cannot be read is
 * passed over and tried again in the next round.
 */
export async function rescore(
  db: D1Database,
  now: () => number = () => Date.now(),
): Promise<number> {
  const ends = now() + ROUND;
  let before = Number.MAX_SAFE_INTEGER;
  let done = 0;
  for (;;) {
    const { results } = await db
      .prepare(`SELECT g.id ${WAITING} AND g.id<? ORDER BY g.id DESC LIMIT ?`)
      .bind(before, STEP)
      .all<{ id: number }>();
    if (!results.length) return done;
    for (const { id } of results) {
      if (now() >= ends) return done;
      try {
        await rescoreGame(db, id);
        done++;
      } catch (e) {
        logTableFault(e, 'AiGames.rescore', `AI game ${id}`);
      }
    }
    before = results.at(-1)!.id;
  }
}
