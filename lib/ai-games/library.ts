// The finished AI games: the figures of the record page, its list, one game's
// log, and deleting a game. Every figure is counted from the stored games each
// time it is asked for, so nothing has to be put right when one is deleted.
import type { WinningSide } from '../game/winner.ts';
import { FORMULA, PART_IDS, type Part } from './enjoyment.ts';
import type { Filters } from './filters.ts';
import type { AiScript } from './role-sets.ts';
import type { GameState } from './log.ts';
import { packedOf, type LogRow, type RunState } from './record.ts';
import type { Packed } from './zip.ts';

/**
 * Enjoyment and its parts, on average, of the scores the formula in use made.
 * One of the old way is another thing and is never taken in.
 */
export type Averages = { enjoyment: number | null } & Record<
  Part,
  number | null
>;
/**
 * The figures of one role, curse, style and so on. They count games that had
 * a winner. `wins` are the wins of the seats that were it, out of `seats`;
 * for a style or a number of players they are Good's, out of `games`.
 */
export type Line = {
  key: string;
  games: number;
  /** Of those, the ones whose score the averages are of. */
  scored: number;
  seats: number;
  wins: number;
} & Averages;
export const GROUPS = {
  roles: 'role',
  curses: 'curse',
  archetypes: 'archetype',
  skills: 'skill',
} as const;
/**
 * The marks of readers outside the app, on average and out of 5: one line for
 * each model and version of the questions, which are never added up.
 */
export type MarkLine = {
  questions: number;
  model: string;
  games: number;
  /** Of those, the ones whose log was gone when the marks came. */
  unchecked: number;
  /** How far apart the readings of one part were. */
  spread: number;
} & Record<Part, number>;
/** What the figures can be split by. */
export type Split = keyof typeof GROUPS | 'styles' | 'players';
export type Figures = {
  /** Every finished game, with those that were stopped or stuck. */
  games: number;
  good: number;
  evil: number;
  jester: number;
  /** On average, of the games with a winner. */
  days: number | null;
  /** Games whose score the averages of enjoyment are of. */
  scored: number;
  /** Games with a winner whose score is of the old way, and left out. */
  old: number;
  checks: { tried: number; failed: number };
  marks: MarkLine[];
} & Averages &
  Record<Split, Line[]>;
export type GameRow = {
  id: number;
  run: string;
  place: number;
  seed: string;
  script: AiScript;
  players: number;
  style: string;
  speed: number;
  state: GameState;
  winner: WinningSide | null;
  day: number | null;
  reason: string | null;
  enjoyment: number | null;
  checks_tried: number | null;
  checks_failed: number | null;
  app: string;
  policy: string;
  started: number;
  ended: number | null;
  real_ms: number | null;
  table_ms: number | null;
  /** The version of the bots that played it. */
  bots: number;
  /** Null for no score, or one of the old way. */
  formula: number | null;
  /** When an admin removed its log, and the account that did. */
  log_gone: number | null;
  log_by: string | null;
  /** How many games its set was to have. */
  of?: number;
} & Record<Part, number | null>;
/** A score of the old way: its log went before it could be scored again. */
export const isOldScore = (g: Pick<GameRow, 'enjoyment' | 'formula'>) =>
  g.enjoyment !== null && g.formula !== FORMULA;
export type SeatRow = {
  game: number;
  seat: number;
  name: string;
  role: string;
  curse: string;
  side: string;
  archetype: string;
  skill: string;
  /** Null for a player of a game from before there were hunches. */
  hunches: number | null;
  randomness: number;
  alive: number;
  died: string;
  how: string;
  won: number | null;
  choices: number;
  random: number;
  /** Choices that were hunches; null as `hunches` is. */
  hunched: number | null;
  told: number;
  told_true: number;
  votes: number;
  votes_helped: number;
  enjoyment: number | null;
} & Record<Part, number | null>;

/** Named one by one, so that a query can go by an index. */
const OVER = "IN ('won','stuck','stopped')";
const NEWEST = `(SELECT MAX(n.bots) FROM ai_games n WHERE n.state ${OVER})`;
/** Somebody in the game was it. Each column has an index of its own. */
const somebody = (column: 'role' | 'archetype' | 'skill') =>
  `EXISTS (SELECT 1 FROM ai_game_seats x WHERE x.game=g.id AND x.${column}=?)`;
/** The finished games the filters leave, as a condition on `ai_games g`. */
export function finished(filters: Filters) {
  const { bots } = filters;
  const asked = (
    [
      ['g.run=?', filters.set],
      ['g.bots=?', bots === 'all' ? undefined : bots],
      ['g.script=?', filters.script],
      ['g.players=?', filters.players],
      ['g.winner=?', filters.winner],
      ['g.style=?', filters.style],
      [somebody('role'), filters.role],
      [somebody('archetype'), filters.archetype],
      [somebody('skill'), filters.skill],
      ['g.ended>=?', filters.from],
      ['g.ended<?', filters.until],
    ] as const
  ).flatMap(([where, value]) =>
    value === undefined ? [] : [{ where, value }],
  );
  return {
    where: [
      `g.state ${OVER}`,
      ...(bots === undefined ? [`g.bots=${NEWEST}`] : []),
      ...asked.map((a) => a.where),
    ].join(' AND '),
    values: asked.map((a) => a.value),
  };
}
/** The versions of the bots that have finished games, newest first. */
export type BotsOf = { bots: number; games: number };
const versionsOf = (db: D1Database) =>
  db.prepare(
    `SELECT g.bots,COUNT(*) AS games FROM ai_games g WHERE g.state ${OVER} GROUP BY g.bots ORDER BY g.bots DESC`,
  );

// Averages are taken of whole tenths, which add up exactly, and shown to one.
const tenth = (n: number | null) => (n === null ? null : Math.round(n) / 10);
const AVERAGED = ['enjoyment', ...PART_IDS] as const;
/** The averages of `t`, a table that keeps scores, joined to `ai_games g`. */
const averages = (t: 'g' | 's') =>
  AVERAGED.map(
    (c) =>
      `AVG(CASE WHEN g.formula=${FORMULA} THEN ROUND(${t}.${c}*10) END) AS ${c}`,
  ).join(',');
const averaged = (row: Averages) =>
  Object.fromEntries(AVERAGED.map((c) => [c, tenth(row[c])])) as Averages;
type Totals = {
  games: number;
  good: number | null;
  evil: number | null;
  jester: number | null;
  days: number | null;
  scored: number | null;
  old: number | null;
  tried: number | null;
  failed: number | null;
} & Averages;
function figureStatements(db: D1Database, filters: Filters) {
  const { where, values } = finished(filters);
  const of = (query: string) => db.prepare(query).bind(...values);
  const won = `${where} AND g.winner IS NOT NULL`;
  const perGame = (column: string) =>
    of(
      `SELECT g.${column} AS key,COUNT(*) AS games,COUNT(*) AS seats,SUM(g.winner='good') AS wins,
       COUNT(CASE WHEN g.formula=${FORMULA} THEN 1 END) AS scored,${averages('g')} FROM ai_games g WHERE ${won} GROUP BY g.${column} ORDER BY g.${column}`,
    );
  const perSeat = (column: string) =>
    of(
      `SELECT s.${column} AS key,COUNT(DISTINCT s.game) AS games,COUNT(*) AS seats,SUM(s.won) AS wins,
       COUNT(DISTINCT CASE WHEN g.formula=${FORMULA} THEN s.game END) AS scored,${averages('s')} FROM ai_game_seats s JOIN ai_games g ON g.id=s.game
       WHERE ${won} AND s.${column}!='' GROUP BY s.${column} ORDER BY s.${column}`,
    );
  return [
    of(
      `SELECT COUNT(*) AS games,SUM(g.winner='good') AS good,SUM(g.winner='evil') AS evil,SUM(g.winner='jester') AS jester,
       AVG(CASE WHEN g.winner IS NOT NULL THEN g.day*10 END) AS days,${averages('g')},
       SUM(g.formula=${FORMULA}) AS scored,SUM(g.enjoyment IS NOT NULL AND g.formula IS NOT ${FORMULA}) AS old,
       SUM(g.checks_tried) AS tried,SUM(g.checks_failed) AS failed FROM ai_games g WHERE ${where}`,
    ),
    perGame('style'),
    perGame('players'),
    ...Object.values(GROUPS).map(perSeat),
    of(
      `SELECT m.questions,m.model,COUNT(*) AS games,SUM(m.checked=0) AS unchecked,
       ${['spread', ...PART_IDS].map((c) => `AVG(m.${c})*10 AS ${c}`).join(',')}
       FROM ai_game_marks m JOIN ai_games g ON g.id=m.game WHERE ${where}
       GROUP BY m.questions,m.model ORDER BY m.questions DESC,m.model`,
    ),
  ];
}
function figuresFrom(results: readonly D1Result[]): Figures {
  const [totals] = results[0].results as Totals[];
  const lines = (i: number) =>
    (results[i].results as Line[]).map((l) => ({
      ...averaged(l),
      key: String(l.key),
      games: l.games,
      scored: l.scored,
      seats: l.seats,
      wins: l.wins ?? 0,
    }));
  const marks = results[FIGURES - 1].results as MarkLine[];
  return {
    games: totals.games,
    good: totals.good ?? 0,
    evil: totals.evil ?? 0,
    jester: totals.jester ?? 0,
    days: tenth(totals.days),
    scored: totals.scored ?? 0,
    old: totals.old ?? 0,
    ...averaged(totals),
    checks: { tried: totals.tried ?? 0, failed: totals.failed ?? 0 },
    marks: marks.map((m) => ({
      ...m,
      ...(Object.fromEntries(
        (['spread', ...PART_IDS] as const).map((c) => [c, tenth(m[c])!]),
      ) as Pick<MarkLine, 'spread' | Part>),
    })),
    styles: lines(1),
    players: lines(2),
    ...(Object.fromEntries(
      Object.keys(GROUPS).map((name, i) => [name, lines(3 + i)]),
    ) as Record<keyof typeof GROUPS, Line[]>),
  };
}
/** How many statements the figures take. */
const FIGURES = 4 + Object.keys(GROUPS).length;

const OF_SET = '(SELECT r.games FROM ai_runs r WHERE r.id=g.run) AS of';
export const PAGE = 50;
/** A record page, and which bots it is of. */
export type RecordPage = {
  figures: Figures;
  games: GameRow[];
  /** Every version of the bots that has finished games, newest first. */
  versions: BotsOf[];
};
const pageOf = (results: readonly D1Result[]): RecordPage => ({
  figures: figuresFrom(results),
  games: results[FIGURES].results as GameRow[],
  versions: results[FIGURES + 1].results as BotsOf[],
});
/** The record page: its figures and the newest games before `before`. */
export async function library(
  db: D1Database,
  filters: Filters,
  before = Number.MAX_SAFE_INTEGER,
): Promise<RecordPage & { more: boolean }> {
  const { where, values } = finished(filters);
  const page = pageOf(
    await db.batch([
      ...figureStatements(db, filters),
      db
        .prepare(
          `SELECT g.*,${OF_SET} FROM ai_games g WHERE ${where} AND g.id<? ORDER BY g.id DESC LIMIT ?`,
        )
        .bind(...values, before, PAGE + 1),
      versionsOf(db),
    ]),
  );
  return {
    ...page,
    games: page.games.slice(0, PAGE),
    more: page.games.length > PAGE,
  };
}
/** The figures and every game behind them, as they are at one moment. */
export async function snapshot(
  db: D1Database,
  filters: Filters,
  by = Number.MAX_SAFE_INTEGER,
): Promise<RecordPage> {
  const { where, values } = finished(filters);
  return pageOf(
    await db.batch([
      ...figureStatements(db, filters),
      db
        .prepare(
          `SELECT g.* FROM ai_games g WHERE ${where} AND g.ended<=? ORDER BY g.id`,
        )
        .bind(...values, by),
      versionsOf(db),
    ]),
  );
}
/** The seats of games `from` to `to`, game by game. */
export const seatRows = async (db: D1Database, from: number, to: number) =>
  (
    await db
      .prepare(
        'SELECT * FROM ai_game_seats WHERE game>=? AND game<=? ORDER BY game,seat',
      )
      .bind(from, to)
      .all<SeatRow>()
  ).results;

export const gameRow = (db: D1Database, id: number) =>
  db
    .prepare(`SELECT g.*,${OF_SET} FROM ai_games g WHERE g.id=?`)
    .bind(id)
    .first<GameRow>();
/** The two files of each of these games, by "146.md" and "146.json". */
export async function filesOf(
  db: D1Database,
  games: readonly number[],
  kind?: LogRow['kind'],
): Promise<Map<string, Packed>> {
  const { results } = await db
    .prepare(
      `SELECT * FROM ai_game_logs WHERE game IN (${games.map(() => '?').join(',')})
       ${kind ? 'AND kind=?' : ''} ORDER BY game,kind,part`,
    )
    .bind(...games, ...(kind ? [kind] : []))
    .all<LogRow>();
  const files = Map.groupBy(results, (r) => `${r.game}.${r.kind}`);
  return new Map([...files].map(([name, rows]) => [name, packedOf(rows)]));
}

/** The items of a list, whatever its length, bound as one value of JSON. */
export const LISTED = '(SELECT value FROM json_each(?))';
/**
 * Deletes finished games with their seats, logs and marks, and the sets they
 * were of once those have no games left. A game still being played is not
 * touched.
 */
export function deleteStatements(
  db: D1Database,
  ...games: Pick<GameRow, 'id' | 'run'>[]
) {
  const ids = JSON.stringify(games.map((g) => g.id));
  const runs = JSON.stringify([...new Set(games.map((g) => g.run))]);
  return [
    db
      .prepare(
        `DELETE FROM ai_games WHERE id IN ${LISTED} AND state!='running'`,
      )
      .bind(ids),
    db
      .prepare(
        `DELETE FROM ai_runs WHERE id IN ${LISTED} AND state IN ('done','stopped')
         AND NOT EXISTS (SELECT 1 FROM ai_games WHERE run=ai_runs.id)`,
      )
      .bind(runs),
  ];
}

export type RunRow = {
  id: string;
  games: number;
  place: number;
  speed: number;
  state: RunState;
  created: number;
  script: AiScript;
  players: number;
};
/** The runs that are not over, oldest first. */
export const openRuns = async (db: D1Database): Promise<RunRow[]> =>
  (
    await db
      .prepare(
        `SELECT id,games,place,speed,state,created,json_extract(settings,'$.script') AS script,
         json_array_length(settings,'$.seats') AS players FROM ai_runs
         WHERE state IN ('running','paused') ORDER BY created,id`,
      )
      .all<RunRow>()
  ).results;
