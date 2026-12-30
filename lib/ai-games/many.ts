// What is done to many finished games at once. The page holds the numbers of
// the games it asked for, so a game that finishes later is never among them.
// It sends them all again with every step until none is left to do, which
// makes a step that is lost, or taken twice, safe.
import type { Filters } from './filters.ts';
import { deleteStatements, finished, LISTED } from './library.ts';

/** The games of a selection, newest first. */
export type Picked = { games: number[] };
/** Every finished game the filters leave. */
export async function matching(
  db: D1Database,
  filters: Filters,
): Promise<Picked> {
  const { where, values } = finished(filters);
  const { results } = await db
    .prepare(`SELECT g.id FROM ai_games g WHERE ${where} ORDER BY g.id DESC`)
    .bind(...values)
    .all<{ id: number }>();
  return { games: results.map((g) => g.id) };
}

/** How many games one transaction takes, with all that hangs on them. */
export const STEP = 100;
type One = { id: number; run: string };
/** Of the games `?` lists, the ones it is still to be done to, and doing it. */
const DOING = {
  delete: {
    left: `g.id IN ${LISTED} AND g.state!='running'`,
    statements: (db: D1Database, games: One[]) =>
      deleteStatements(db, ...games),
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
): Promise<D1PreparedStatement[]> {
  const { left, statements } = DOING[what];
  const { results } = await db
    .prepare(
      `SELECT g.id,g.run FROM ai_games g WHERE ${left} ORDER BY g.id LIMIT ${STEP}`,
    )
    .bind(JSON.stringify(games))
    .all<One>();
  return results.length ? statements(db, results) : [];
}
