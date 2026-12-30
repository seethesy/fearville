// Where AI games are kept in D1: what a run writes as it goes and the record
// of a game that is over. No statement here names a table of the real game.
import { PART_IDS, type Enjoyment } from './enjoyment.ts';
import type { WinningSide } from '../game/winner.ts';
import type { GameLog, GameState } from './log.ts';
import { markdownOf } from './markdown.ts';
import type { RunSettings } from './settings.ts';
import { pack, type Packed } from './zip.ts';

export type RunState =
  | 'waiting'
  | 'running'
  | 'paused'
  | 'stopped'
  | 'done'
  | 'failed';

/** How much of a packed file one row holds, in base64. */
const PART = 900_000;
function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
function fromBase64(text: string): Uint8Array {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Puts a run at the end of the queue (queue.ts). */
export const openRun = (
  db: D1Database,
  id: string,
  settings: RunSettings,
  now: number,
  admin: string | null = null,
) =>
  db
    .prepare(
      `INSERT INTO ai_runs(id,settings,games,speed,state,created,admin,sort)
       SELECT ?,?,?,?,'waiting',?,?,coalesce(max(sort),0)+1 FROM ai_runs WHERE state='waiting'`,
    )
    .bind(
      id,
      JSON.stringify(settings),
      settings.games,
      settings.speed,
      now,
      admin,
    );
export const saveRun = (
  db: D1Database,
  id: string,
  run: { state: RunState; speed: number; place: number },
) =>
  db
    .prepare('UPDATE ai_runs SET state=?,speed=?,place=? WHERE id=?')
    .bind(run.state, run.speed, run.place, id);

/** A finished game of a run, as the page of the run lists it. */
export type Result = {
  id: number;
  state: GameState;
  winner: WinningSide | null;
  day: number;
  reason: string;
};
/** What came of a run so far, the last game first. */
export const resultsOf = async (db: D1Database, run: string) =>
  (
    await db
      .prepare(
        "SELECT id,state,winner,day,reason FROM ai_games WHERE run=? AND state!='running' ORDER BY place DESC",
      )
      .bind(run)
      .all<Result>()
  ).results;

/**
 * Marks a run failed whose object is gone or could not go on, and stops the
 * game it was at. Whatever ended by itself in the meantime stays as it is.
 */
export const failRun = (db: D1Database, id: string, why: string, now: number) =>
  db.batch([
    db
      .prepare(
        "UPDATE ai_runs SET state='failed',why=? WHERE id=? AND state IN ('running','paused')",
      )
      .bind(why, id),
    db
      .prepare(
        "UPDATE ai_games SET state='stopped',ended=?,reason=? WHERE run=? AND state='running'",
      )
      .bind(now, why, id),
  ]);

export type GameHead = {
  run: string;
  place: number;
  seed: string;
  script: string;
  players: number;
  style: string;
  speed: number;
  app: string;
  policy: string;
  bots: number;
};
/**
 * Gives a game that begins its number. A start that is tried again after a
 * failure gets the same one.
 */
export async function openGame(
  db: D1Database,
  g: GameHead,
  now: number,
): Promise<number> {
  await db
    .prepare(
      `INSERT INTO ai_games(run,place,seed,script,players,style,speed,state,app,policy,bots,started)
       VALUES (?,?,?,?,?,?,?,'running',?,?,?,?) ON CONFLICT(run,place) DO NOTHING`,
    )
    .bind(
      g.run,
      g.place,
      g.seed,
      g.script,
      g.players,
      g.style,
      g.speed,
      g.app,
      g.policy,
      g.bots,
      now,
    )
    .run();
  const row = await db
    .prepare('SELECT id FROM ai_games WHERE run=? AND place=?')
    .bind(g.run, g.place)
    .first<{ id: number }>();
  if (!row) throw Error('The game has no number.');
  return row.id;
}

/** The columns of a score with its parts, in both tables that keep one. */
export const SCORE_COLUMNS = ['enjoyment', ...PART_IDS] as const;
export const scoreValues = (e: Enjoyment | null): (number | null)[] => [
  e?.score ?? null,
  ...PART_IDS.map((p) => e?.parts[p] ?? null),
];
/** A row for each part of a packed file. */
export type FilePart = [
  kind: LogRow['kind'],
  part: number,
  crc: number,
  size: number,
  data: string,
];
/** The two files of a game, cut into the rows that keep them. */
export async function fileParts(log: GameLog): Promise<FilePart[]> {
  const files: [LogRow['kind'], Packed][] = [
    ['md', await pack(markdownOf(log))],
    ['json', await pack(JSON.stringify(log))],
  ];
  return files.flatMap(([kind, { crc, size, data }]) => {
    const text = toBase64(data);
    return Array.from(
      { length: Math.max(1, Math.ceil(text.length / PART)) },
      (_, part): FilePart => [
        kind,
        part,
        crc,
        size,
        text.slice(part * PART, (part + 1) * PART),
      ],
    );
  });
}

/** Keeps a game that is over: its row, its seats and its two files. */
export async function saveGame(
  db: D1Database,
  log: GameLog,
  now: number,
): Promise<void> {
  const { game, result } = log;
  const files = await fileParts(log);
  // Written in one go, and over what an earlier try may have left.
  await db.batch([
    db
      .prepare(
        `UPDATE ai_games SET state=?,winner=?,day=?,reason=?,checks_tried=?,
         checks_failed=?,app=?,bots=?,speed=?,ended=?,real_ms=?,table_ms=?,formula=?,
         ${SCORE_COLUMNS.map((c) => c + '=?').join(',')} WHERE id=?`,
      )
      .bind(
        result.state,
        result.winner,
        result.day,
        result.reason,
        result.ruleChecks.tried,
        result.ruleChecks.failed.length,
        game.app,
        game.bots ?? 1,
        game.speeds.at(-1) ?? 1,
        now,
        game.realMs,
        game.tableMs,
        result.enjoyment?.formula ?? null,
        ...scoreValues(result.enjoyment),
        game.id,
      ),
    db.prepare('DELETE FROM ai_game_seats WHERE game=?').bind(game.id),
    db.prepare('DELETE FROM ai_game_logs WHERE game=?').bind(game.id),
    ...log.seats.map((s, i) => {
      const x = result.seats[i];
      return db
        .prepare(
          `INSERT INTO ai_game_seats(game,seat,name,role,curse,side,archetype,skill,hunches,randomness,
           alive,died,how,won,choices,random,hunched,told,told_true,votes,votes_helped,
           ${SCORE_COLUMNS.join(',')}) VALUES (?${',?'.repeat(20 + SCORE_COLUMNS.length)})`,
        )
        .bind(
          game.id,
          s.seat,
          s.name,
          s.role,
          s.curse,
          s.side,
          s.archetype,
          s.skill,
          s.hunches ?? null,
          s.randomness,
          Number(x.alive),
          x.died,
          x.how,
          x.won === null ? null : Number(x.won),
          x.choices,
          x.random,
          x.hunches ?? null,
          x.told,
          x.toldTrue,
          x.votes,
          x.votesHelped,
          ...scoreValues(x.enjoyment),
        );
    }),
    ...files.map((part) =>
      db
        .prepare(
          'INSERT INTO ai_game_logs(game,kind,part,crc,size,data) VALUES (?,?,?,?,?,?)',
        )
        .bind(game.id, ...part),
    ),
  ]);
}

export type LogRow = {
  game: number;
  kind: 'md' | 'json';
  part: number;
  crc: number;
  size: number;
  data: string;
};
/** Puts the rows of one file, in order, back into the file. */
export function packedOf(rows: readonly LogRow[]): Packed {
  const [{ crc, size }] = rows;
  return { crc, size, data: fromBase64(rows.map((r) => r.data).join('')) };
}
