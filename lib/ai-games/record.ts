// Where AI games are kept in D1: what a run writes as it goes and the record
// of a game that is over. No statement here names a table of the real game.
import type { GameLog } from './log.ts';
import { markdownOf } from './markdown.ts';
import type { RunSettings } from './settings.ts';
import { pack, type Packed } from './zip.ts';

export type RunState = 'running' | 'paused' | 'stopped' | 'done';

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

export const openRun = (
  db: D1Database,
  id: string,
  settings: RunSettings,
  now: number,
) =>
  db
    .prepare(
      'INSERT INTO ai_runs(id,settings,games,speed,state,created) VALUES (?,?,?,?,?,?)',
    )
    .bind(
      id,
      JSON.stringify(settings),
      settings.games,
      settings.speed,
      'running' satisfies RunState,
      now,
    );
export const saveRun = (
  db: D1Database,
  id: string,
  run: { state: RunState; speed: number; place: number },
) =>
  db
    .prepare('UPDATE ai_runs SET state=?,speed=?,place=? WHERE id=?')
    .bind(run.state, run.speed, run.place, id);

/**
 * Marks a run stopped whose object is gone or could not keep it, with the
 * game it was at. Whatever ended by itself in the meantime stays as it is.
 */
export const abandonRun = (db: D1Database, id: string, now: number) =>
  db.batch([
    db
      .prepare(
        "UPDATE ai_runs SET state='stopped' WHERE id=? AND state IN ('running','paused')",
      )
      .bind(id),
    db
      .prepare(
        `UPDATE ai_games SET state='stopped',ended=?,reason='it could not be saved'
         WHERE run=? AND state='running'`,
      )
      .bind(now, id),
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
      `INSERT INTO ai_games(run,place,seed,script,players,style,speed,state,app,policy,started)
       VALUES (?,?,?,?,?,?,?,'running',?,?,?) ON CONFLICT(run,place) DO NOTHING`,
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

/** Keeps a game that is over: its row, its seats and its two files. */
export async function saveGame(
  db: D1Database,
  log: GameLog,
  now: number,
): Promise<void> {
  const { game, result } = log;
  const files: [string, Packed][] = [
    ['md', await pack(markdownOf(log))],
    ['json', await pack(JSON.stringify(log))],
  ];
  // Written in one go, and over what an earlier try may have left.
  await db.batch([
    db
      .prepare(
        `UPDATE ai_games SET state=?,winner=?,day=?,reason=?,enjoyment=?,checks_tried=?,
         checks_failed=?,app=?,speed=?,ended=?,real_ms=?,table_ms=? WHERE id=?`,
      )
      .bind(
        result.state,
        result.winner,
        result.day,
        result.reason,
        result.enjoyment?.score ?? null,
        result.ruleChecks.tried,
        result.ruleChecks.failed.length,
        game.app,
        game.speeds.at(-1) ?? 1,
        now,
        game.realMs,
        game.tableMs,
        game.id,
      ),
    db.prepare('DELETE FROM ai_game_seats WHERE game=?').bind(game.id),
    db.prepare('DELETE FROM ai_game_logs WHERE game=?').bind(game.id),
    ...log.seats.map((s, i) => {
      const x = result.seats[i];
      return db
        .prepare(
          `INSERT INTO ai_game_seats(game,seat,name,role,curse,side,archetype,skill,randomness,
           alive,died,how,won,choices,random,told,told_true,votes,votes_helped,enjoyment)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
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
          s.randomness,
          Number(x.alive),
          x.died,
          x.how,
          x.won === null ? null : Number(x.won),
          x.choices,
          x.random,
          x.told,
          x.toldTrue,
          x.votes,
          x.votesHelped,
          x.enjoyment?.score ?? null,
        );
    }),
    ...files.flatMap(([kind, packed]) => {
      const text = toBase64(packed.data);
      return Array.from(
        { length: Math.max(1, Math.ceil(text.length / PART)) },
        (_, part) =>
          db
            .prepare(
              'INSERT INTO ai_game_logs(game,kind,part,crc,size,data) VALUES (?,?,?,?,?,?)',
            )
            .bind(
              game.id,
              kind,
              part,
              packed.crc,
              packed.size,
              text.slice(part * PART, (part + 1) * PART),
            ),
      );
    }),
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
