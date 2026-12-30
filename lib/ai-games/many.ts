// What is done to many finished games at once. The page holds the numbers of
// the games it asked for, so a game that finishes later is never among them.
// It sends them all again with every step until none is left to do, which
// makes a step that is lost, or taken twice, safe.
import type { Filters } from './filters.ts';
import { logState, pickedOf, REMOVABLE, type Picked } from './kept.ts';
import { deleteStatements, finished, LISTED, type GameRow } from './library.ts';

/** Every finished game the filters leave. */
export async function matching(
  db: D1Database,
  filters: Filters,
): Promise<Picked> {
  const { where, values } = finished(filters);
  const { results } = await db
    .prepare(
      `SELECT g.id,g.state,g.formula,g.checks_tried,g.log_gone FROM ai_games g WHERE ${where} ORDER BY g.id DESC`,
    )
    .bind(...values)
    .all<GameRow>();
  return pickedOf(results.map((g) => [g.id, logState(g)]));
}

/** How many games one transaction takes, with all that hangs on them. */
export const STEP = 100;
type One = { id: number; run: string };
/** Who does it, and when. */
export type Hand = { admin: string; now: number };
/** Of the games `?` lists, the ones it is still to be done to, and doing it. */
const DOING = {
  delete: {
    left: `g.id IN ${LISTED} AND g.state!='running'`,
    statements: (db: D1Database, games: One[]) =>
      deleteStatements(db, ...games),
  },
  logs: {
    left: `g.id IN ${LISTED} AND g.state!='running' AND ${REMOVABLE}`,
    statements: (db: D1Database, games: One[], { admin, now }: Hand) => {
      const ids = JSON.stringify(games.map((g) => g.id));
      return [
        db
          .prepare(
            `UPDATE ai_games SET log_gone=?,log_by=? WHERE id IN ${LISTED}`,
          )
          .bind(now, admin, ids),
        db
          .prepare(`DELETE FROM ai_game_logs WHERE game IN ${LISTED}`)
          .bind(ids),
      ];
    },
  },
} as const;
export type Many = keyof typeof DOING;
export const isMany = (v: unknown): v is Many =>
  typeof v === 'string' && Object.hasOwn(DOING, v);

/** How many of these games it is still to be done to. */
export async function countLeft(
  db: D1Database,
  what: Many,
  games: readonly number[],
): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM ai_games g WHERE ${DOING[what].left}`)
    .bind(JSON.stringify(games))
    .first<{ n: number }>();
  return row!.n;
}
/** The statements of the next step. None when nothing is left to do. */
export async function nextStep(
  db: D1Database,
  what: Many,
  games: readonly number[],
  hand: Hand,
): Promise<D1PreparedStatement[]> {
  const { left, statements } = DOING[what];
  const { results } = await db
    .prepare(
      `SELECT g.id,g.run FROM ai_games g WHERE ${left} ORDER BY g.id LIMIT ${STEP}`,
    )
    .bind(JSON.stringify(games))
    .all<One>();
  return results.length ? statements(db, results, hand) : [];
}
