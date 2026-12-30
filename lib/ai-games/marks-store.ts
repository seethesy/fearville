// The marks kept in D1: a file of them checked against the saved games and
// written, and the marks of one game read back. The figures over many games
// are in library.ts.
import { PART_IDS, type Part } from './enjoyment.ts';
import { filesOf } from './library.ts';
import type { GameLog } from './log.ts';
import {
  strayEvent,
  summed,
  type Loaded,
  type Marked,
  type MarksFile,
  type Reading,
} from './marks.ts';
import { unpack } from './zip.ts';

type Kept = {
  game: number;
  questions: number;
  model: string;
  /** Whether each event was found in the log. 0 once there was no log. */
  checked: number;
  loaded: number;
  readings: string;
};
/** The marks of a game, as its page shows them. */
export type GameMarks = Omit<Kept, 'readings' | 'checked'> & {
  checked: boolean;
  readings: Reading[];
};
export async function marksOf(
  db: D1Database,
  game: number,
): Promise<GameMarks | null> {
  const kept = await db
    .prepare(
      'SELECT game,questions,model,checked,loaded,readings FROM ai_game_marks WHERE game=?',
    )
    .bind(game)
    .first<Kept>();
  return (
    kept && {
      ...kept,
      checked: !!kept.checked,
      readings: JSON.parse(kept.readings) as Reading[],
    }
  );
}

const COLUMNS = [
  'game',
  'questions',
  'model',
  'checked',
  'loaded',
  'readings',
  ...PART_IDS,
  'spread',
] as const;
const REPLACED = COLUMNS.slice(1)
  .map((c) => `${c}=excluded.${c}`)
  .join(',');
function saving(
  db: D1Database,
  { game, readings }: Marked,
  file: MarksFile,
  checked: boolean,
  over: boolean,
  now: number,
) {
  const { parts, spread } = summed(readings);
  // A game deleted since it was looked up takes no marks. One marked since
  // then keeps those, unless the admin agreed to replace them.
  return db
    .prepare(
      `INSERT INTO ai_game_marks(${COLUMNS.join(',')})
       SELECT ${COLUMNS.map(() => '?').join(',')} WHERE EXISTS (SELECT 1 FROM ai_games WHERE id=?)
       ON CONFLICT(game) DO ${over ? `UPDATE SET ${REPLACED}` : 'NOTHING'}`,
    )
    .bind(
      game,
      file.questions,
      file.model,
      Number(checked),
      now,
      JSON.stringify(readings),
      ...PART_IDS.map((p: Part) => parts[p]),
      spread,
      game,
    );
}

/** Few enough logs to hold in memory at a time, however long they are. */
const STEP = 10;
/** The numbers of the events in each game's log, for those that have one. */
async function eventsOf(db: D1Database, games: readonly number[]) {
  const files = await filesOf(db, games, 'json');
  const known = new Map<number, Set<number>>();
  for (const id of games) {
    const file = files.get(`${id}.json`);
    if (!file) continue;
    const { events } = JSON.parse(await unpack(file.data)) as GameLog;
    known.set(id, new Set(events.map((e) => e.n)));
  }
  return known;
}

/**
 * Checks a file against the saved games. `statements` keep what is taken.
 * With `replace`, only those games are looked at, and what marks they have
 * are written over.
 */
export async function placeMarks(
  db: D1Database,
  file: MarksFile,
  now: number,
  replace?: readonly number[],
): Promise<{ loaded: Loaded; statements: D1PreparedStatement[] }> {
  const loaded: Loaded = {
    taken: [],
    replaced: [],
    same: [],
    waiting: [],
    unchecked: [],
    refused: [],
  };
  const statements: D1PreparedStatement[] = [];
  const marked: Marked[] = [];
  for (const g of file.games)
    if ('why' in g) {
      if (!replace) loaded.refused.push(g);
    } else if (!replace || replace.includes(g.game)) marked.push(g);

  for (let i = 0; i < marked.length; i += STEP) {
    const some = marked.slice(i, i + STEP);
    const ids = some.map((g) => g.game);
    const slots = ids.map(() => '?').join(',');
    const [games, kept] = await db.batch([
      db
        .prepare(`SELECT id,state FROM ai_games WHERE id IN (${slots})`)
        .bind(...ids),
      db
        .prepare(
          `SELECT game,questions,model,readings FROM ai_game_marks WHERE game IN (${slots})`,
        )
        .bind(...ids),
    ]);
    const states = new Map(
      (games.results as { id: number; state: string }[]).map((g) => [
        g.id,
        g.state,
      ]),
    );
    const old = new Map((kept.results as Kept[]).map((m) => [m.game, m]));
    const events = await eventsOf(
      db,
      ids.filter((id) => states.has(id)),
    );
    for (const g of some) {
      const { game } = g;
      const refuse = (why: string) =>
        loaded.refused.push({ game: String(game), why });
      const state = states.get(game);
      if (!state) {
        refuse('There is no such game.');
        continue;
      }
      if (state === 'running') {
        refuse('It is still being played.');
        continue;
      }
      const known = events.get(game);
      const stray = known && strayEvent(g.readings, known);
      if (stray) {
        refuse(stray);
        continue;
      }
      const had = old.get(game);
      if (
        had?.questions === file.questions &&
        had.model === file.model &&
        had.readings === JSON.stringify(g.readings)
      ) {
        loaded.same.push(game);
        continue;
      }
      if (had && !replace) {
        loaded.waiting.push(game);
        continue;
      }
      (had ? loaded.replaced : loaded.taken).push(game);
      if (!known) loaded.unchecked.push(game);
      statements.push(saving(db, g, file, !!known, !!had, now));
    }
  }
  return { loaded, statements };
}
