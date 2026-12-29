import {
  puzzleGameOn,
  puzzleGamesOn,
  type AnyFlags,
} from '../flags/catalog.ts';
import { challenges } from './challenges.ts';
import type { Level } from '../rite/levels.ts';
import type { Pattern } from '../rite/types.ts';
import { EDITION, OWNED, SHOWN, UNFINISHED, type Owner } from './attempts.ts';
import { campaignLength } from './campaign.ts';
import type { PuzzleShelf, Results, PuzzleScore } from './types.ts';

type Unfinished = PuzzleShelf['unfinished'][number];

/** The time a solved puzzle is scored by; a conceded one has none. */
const SOLVE_MS =
  'CASE WHEN total IS NOT NULL THEN COALESCE(score_ms,active) END';

/**
 * What a player finds in the Puzzle Room: the puzzle each game has left
 * unfinished, the saved ones and how far each campaign has come. `guest` is
 * what this browser played before the account signed in, if it still waits to
 * be moved over.
 */
export async function puzzleShelf(
  db: D1Database,
  owner: Owner,
  { guest, flags, now }: { guest: string | null; flags: AnyFlags; now: number },
): Promise<PuzzleShelf> {
  const mine = [owner.account, owner.guest] as const;
  const [left, saved, stages, waiting, stats] = await Promise.all([
    db
      .prepare(
        `SELECT pattern,level,seed,revision,ref,${EDITION} AS edition,active FROM puzzle_attempts WHERE ${OWNED} AND source='free' AND ${UNFINISHED} AND ${SHOWN} AND expires>?3 ORDER BY updated DESC, created DESC LIMIT 50`,
      )
      .bind(...mine, now)
      .all<
        Unfinished & {
          ref: string | null;
          edition: Unfinished['edition'] | null;
        }
      >(),
    db
      .prepare(
        "SELECT id,pattern,level,EXISTS(SELECT 1 FROM puzzle_attempts a WHERE a.account=s.account AND a.board_key=s.board_key AND a.source!='table' AND a.solved IS NOT NULL) AS solved FROM puzzle_saves s WHERE account=? ORDER BY created DESC, rowid DESC",
      )
      .bind(owner.account)
      .all<{ id: string; pattern: Pattern; level: Level; solved: number }>(),
    db
      .prepare(
        `SELECT pattern,ref,score,solved,conceded,active FROM puzzle_attempts WHERE ${OWNED} AND source='campaign' AND (expires IS NULL OR expires>?3) ORDER BY updated DESC`,
      )
      .bind(...mine, now)
      .all<{
        pattern: Pattern;
        ref: string;
        score: string | null;
        solved: number | null;
        conceded: number | null;
        active: number;
      }>(),
    owner.account && guest
      ? db
          .prepare(
            'SELECT 1 FROM puzzle_attempts WHERE account IS NULL AND guest=? LIMIT 1',
          )
          .bind(guest)
          .first()
      : null,
    db
      .prepare(
        `SELECT pattern,level,COUNT(total) played,COALESCE(MAX(total),0) best,COALESCE(AVG(total),0) average,COALESCE(MIN(${SOLVE_MS}),0) fastest,COALESCE(AVG(${SOLVE_MS}),0) meanTime,COALESCE(SUM(total),0) total,COUNT(conceded) conceded FROM puzzle_attempts WHERE ${OWNED} AND replay=0 AND source!='campaign' AND ref IS NOT 'practice' AND (total IS NOT NULL OR conceded IS NOT NULL) AND (expires IS NULL OR expires>?3) GROUP BY pattern,level`,
      )
      .bind(...mine, now)
      .all<Results>(),
  ]);
  const games = puzzleGamesOn(flags);
  return {
    results: stats.results,
    ...(owner.account
      ? { challenges: await challenges(db, owner.account, now, flags) }
      : {}),
    signedIn: !!owner.account,
    unclaimed: !!waiting,
    unfinished: games.flatMap((game) => {
      const row = left.results.find(({ pattern }) => pattern === game);
      if (!row) return [];
      const { edition, ref, ...data } = row;
      const rest = ref === 'practice' ? { ...data, practice: true } : data;
      return edition ? { ...rest, edition } : rest;
    }),
    saved: saved.results.map(({ solved, ...row }) => ({
      ...row,
      solved: !!solved,
      available: puzzleGameOn(flags, row.pattern),
    })),
    campaign: games
      .filter((pattern) => campaignLength(pattern))
      .map((pattern) => {
        const rows = stages.results.filter((row) => row.pattern === pattern);
        const done = rows.filter((row) => row.solved !== null);
        return {
          pattern,
          levels: campaignLength(pattern),
          best: done.reduce<Record<number, PuzzleScore>>((best, row) => {
            if (row.score) {
              const { points } = JSON.parse(row.score) as {
                points: PuzzleScore;
              };
              const stage = Number(row.ref);
              if (points.total > (best[stage]?.total ?? -1))
                best[stage] = points;
            }
            return best;
          }, {}),
          solved: [...new Set(done.map((row) => Number(row.ref)))].sort(
            (a, b) => a - b,
          ),
          unfinished: rows
            .filter((row) => row.solved === null && row.conceded === null)
            .map((row) => ({ stage: Number(row.ref), active: row.active })),
        };
      }),
  };
}
