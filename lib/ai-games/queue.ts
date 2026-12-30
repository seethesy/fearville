// The queue of runs in D1: which ones wait, which are played, and the step
// from one to the next. An admin adds runs. Whatever ends a run moves the
// queue on, and the hourly cron does too, should that ever be missed.
import { logTableFault } from '../http/response.ts';
import { failRun, type RunState } from './record.ts';
import type { AiScript } from './role-sets.ts';
import type { RunSettings } from './settings.ts';

/** A run younger than this may not have reached its object yet. */
const SETTLED = 60_000;

/** How the queue reaches the objects that play the runs. */
export type Objects = {
  /** Has it played. Does nothing for a run that is played already. */
  start: (id: string, settings: RunSettings) => Promise<unknown>;
  /** Whether something plays it, and does go on. */
  keeps: (id: string) => Promise<boolean>;
};
export type QueueSettings = { lanes: number; paused: boolean };

const PLAYED = "state IN ('running','paused')";
const LANES = 'coalesce((SELECT lanes FROM ai_queue WHERE id=1),1)';
const PAUSED = 'coalesce((SELECT paused FROM ai_queue WHERE id=1),0)';
/** How many games there still are to play. */
export const LEFT = `(SELECT coalesce(sum(CASE state WHEN 'waiting' THEN games ELSE games-place+1 END),0)
  FROM ai_runs WHERE state='waiting' OR ${PLAYED})`;

export const gamesLeft = async (db: D1Database): Promise<number> =>
  (await db.prepare(`SELECT ${LEFT} AS n`).first<number>('n')) ?? 0;

/**
 * Takes the next run that waits and counts it as played, if there is a lane
 * for it. It is one statement, so two that ask at once never get the same run
 * or more lanes than there are.
 */
const takeNext = (db: D1Database, now: number) =>
  db
    .prepare(
      `UPDATE ai_runs SET state='running',began=? WHERE id=(
         SELECT id FROM ai_runs WHERE state='waiting' ORDER BY sort,created,id LIMIT 1)
       AND NOT ${PAUSED} AND (SELECT count(*) FROM ai_runs WHERE ${PLAYED})<${LANES}
       RETURNING id,settings`,
    )
    .bind(now)
    .first<{ id: string; settings: string }>();

async function startRun(
  objects: Pick<Objects, 'start'>,
  run: { id: string; settings: string },
) {
  const start = () => objects.start(run.id, JSON.parse(run.settings));
  try {
    // An object that was just moved refuses once.
    await start().catch(start);
  } catch (error) {
    // It keeps its lane. The next look finds that nothing plays it.
    logTableFault(error, 'AiGames.start', run.id);
  }
}

/** Starts runs until the queue is empty or paused, or every lane is taken. */
export async function moveQueue(
  db: D1Database,
  objects: Pick<Objects, 'start'>,
  now: number,
): Promise<void> {
  for (;;) {
    const next = await takeNext(db, now);
    if (!next) return;
    await startRun(objects, next);
  }
}

/**
 * Looks whether every run that should be played is, and moves the queue on. A
 * run that never began is started again. One that got lost halfway failed.
 */
export async function checkQueue(
  db: D1Database,
  objects: Objects,
  now: number,
): Promise<void> {
  const { results } = await db
    .prepare(
      `SELECT id,settings,EXISTS(SELECT 1 FROM ai_games WHERE run=ai_runs.id) AS begun
       FROM ai_runs WHERE ${PLAYED} AND coalesce(began,created)<?`,
    )
    .bind(now - SETTLED)
    .all<{ id: string; settings: string; begun: number }>();
  for (const run of results)
    try {
      if (await objects.keeps(run.id)) continue;
      if (run.begun) await failRun(db, run.id, 'the server lost it', now);
      else await startRun(objects, run);
    } catch (error) {
      logTableFault(error, 'AiGames.check', run.id);
    }
  await moveQueue(db, objects, now);
}

export type RunRow = {
  id: string;
  games: number;
  place: number;
  speed: number;
  state: RunState;
  created: number;
  began: number | null;
  /** The account that added it, and why it failed. */
  admin: string | null;
  why: string | null;
  script: AiScript;
  style: string;
  players: number;
};
/**
 * How the queue is set, and every run in it: the ones that are played, then
 * the ones that wait in their order, then the ones that failed.
 */
export async function readQueue(
  db: D1Database,
): Promise<QueueSettings & { left: number; runs: RunRow[] }> {
  const [runs, set] = await db.batch([
    db.prepare(
      `SELECT id,games,place,speed,state,created,began,admin,why,
       json_extract(settings,'$.script') AS script,
       json_extract(settings,'$.storyteller.style') AS style,
       json_array_length(settings,'$.seats') AS players FROM ai_runs
       WHERE ${PLAYED} OR state IN ('waiting','failed')
       ORDER BY CASE state WHEN 'waiting' THEN 1 WHEN 'failed' THEN 2 ELSE 0 END,sort,created,id`,
    ),
    db.prepare(`SELECT ${LANES} AS lanes,${PAUSED} AS paused,${LEFT} AS n`),
  ]);
  const [{ lanes, paused, n }] = set.results as {
    lanes: number;
    paused: number;
    n: number;
  }[];
  return {
    lanes,
    paused: !!paused,
    left: n,
    runs: runs.results as RunRow[],
  };
}

// ------------------------------------------------------- what an admin can do

export const setLanes = (db: D1Database, lanes: number) =>
  db
    .prepare(
      'INSERT INTO ai_queue(id,lanes) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET lanes=excluded.lanes',
    )
    .bind(lanes);
export const setPaused = (db: D1Database, paused: boolean) =>
  db
    .prepare(
      'INSERT INTO ai_queue(id,paused) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET paused=excluded.paused',
    )
    .bind(Number(paused));

/** Puts the runs that wait in this order. One that is played by now is not. */
export const setOrder = (db: D1Database, ids: readonly string[]) =>
  db
    .prepare(
      `UPDATE ai_runs SET sort=(SELECT key FROM json_each(?1) WHERE value=ai_runs.id)
       WHERE state='waiting' AND id IN (SELECT value FROM json_each(?1))`,
    )
    .bind(JSON.stringify(ids));

/**
 * Takes runs out of the queue: one of them, or all. One that failed stays in
 * the record as stopped while it has games. What is played is left alone.
 */
export function clearStatements(db: D1Database, id: string | null) {
  const one = id === null ? '' : ' AND id=?';
  const of = (sql: string) => {
    const statement = db.prepare(sql + one);
    return id === null ? statement : statement.bind(id);
  };
  return [
    of("DELETE FROM ai_runs WHERE state='waiting'"),
    of(
      `DELETE FROM ai_runs WHERE state='failed'
       AND NOT EXISTS (SELECT 1 FROM ai_games WHERE run=ai_runs.id)`,
    ),
    of("UPDATE ai_runs SET state='stopped' WHERE state='failed'"),
  ];
}
