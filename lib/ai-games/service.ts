// What an admin can do with AI games, for the routes under
// /api/admin/ai-games. Playing is the run's own object's work (keeper.ts).
import { UserError } from '../http/response.ts';
import {
  commit,
  db,
  rethrowPublic,
  type Admin,
} from '@/lib/admin/service/audit';
import { adminName } from '@/lib/admin/access';
import { table } from '@/lib/game/table-client';
import { gameZip, recordZip } from './download.ts';
import { filterWords, readFilters, type Filters } from './filters.ts';
import { runName, type RunOrder, type RunView } from './keeper.ts';
import {
  deleteStatements,
  filesOf,
  gameRow,
  library,
  seatRows,
} from './library.ts';
import { countLeft, isMany, matching, nextStep } from './many.ts';
import { readMarks, type Loaded } from './marks.ts';
import { marksOf, placeMarks } from './marks-store.ts';
import { keepQueue } from './objects.ts';
import { readQueue, type RunRow } from './queue.ts';
import { resultsOf, type Result, type RunState } from './record.ts';
import { FAST, MOST_QUEUED, SPEEDS, type Speed } from './settings.ts';
import { unpack } from './zip.ts';

const NONE = Number.MAX_SAFE_INTEGER;

const gone = () => new UserError('This AI game is over.', 404, 'AI_GAME_OVER');
const missing = () => new UserError('There is no such AI game.', 404);

const isId = (id: string) => /^[0-9a-f-]{36}$/.test(id);
const isPlayed = (state: RunState) => state === 'running' || state === 'paused';
/** The run from its object, or null once it is over. */
const ask = async (id: string, game = 0, after = NONE) =>
  (await table(runName(id)).aiView(game, after)) as RunView | null;

const readSpeed = (v: unknown): Speed => {
  const speed = SPEEDS.find((s) => s === v);
  if (!speed) throw new UserError('Choose a speed.');
  return speed;
};
function readOrder(body: Record<string, unknown>): RunOrder {
  switch (body.action) {
    case 'pause':
    case 'resume':
    case 'stop':
      return { action: body.action };
    case 'speed':
      return { action: 'speed', speed: readSpeed(body.speed) };
    default:
      throw new UserError('Choose what to do with this AI game.');
  }
}
/** Pauses, resumes, speeds up or stops a run. */
export async function orderRun(
  admin: Admin,
  id: string,
  body: Record<string, unknown>,
) {
  const order = readOrder(body);
  if (!isId(id)) throw missing();
  if (!(await table(runName(id)).aiOrder(order))) throw gone();
  if (order.action === 'stop')
    await commit(
      admin,
      'ai games stop',
      {},
      {
        target: runName(id),
        statements: [],
        output: '',
      },
    );
  return { ok: true };
}

/** `results` is what came of it so far, for a run nobody can follow. */
export type RunPage = RunView & { results?: Result[] };
/** A run as its page shows it, with the events after `after` of `game`. */
export async function runView(
  id: string,
  game: number,
  after: number,
): Promise<RunPage> {
  const state = isId(id)
    ? await db()
        .prepare('SELECT state FROM ai_runs WHERE id=?')
        .bind(id)
        .first<RunState>('state')
    : null;
  if (!state) throw missing();
  const view = await ask(id, game, after);
  if (view?.speed === FAST)
    return { ...view, results: await resultsOf(db(), id) };
  if (view) return view;
  if (isPlayed(state)) await keepQueue(db(), Date.now());
  throw gone();
}

/** Who added each run, by name. */
async function namesOf(runs: readonly RunRow[]) {
  const ids = [...new Set(runs.map((r) => r.admin))].filter(
    (id) => id !== null,
  );
  const names = await Promise.all(ids.map(adminName));
  return new Map(ids.map((id, i) => [id, names[i]]));
}
/** A run in the queue, as the record page shows it. */
export type QueuedRun = Omit<RunRow, 'admin' | 'created' | 'began'> & {
  /** Who added it, by name. */
  by: string | null;
  /** The game it is at, for one that is played. */
  game: Pick<NonNullable<RunView['game']>, 'id' | 'phase' | 'cycle'> | null;
};
/** The record page: the queue, the figures and the list of games. */
export async function aiRecord(filters: Filters, before?: number) {
  const [{ runs, ...queue }, record] = await Promise.all([
    readQueue(db()),
    library(db(), filters, before),
  ]);
  const names = await namesOf(runs);
  const rows = await Promise.all(
    runs.map(async (run): Promise<QueuedRun | null> => {
      const { admin, created: _, began: _began, ...row } = run;
      const shown = { ...row, by: admin && (names.get(admin) ?? null) };
      if (!isPlayed(run.state)) return { ...shown, game: null };
      const view = await ask(run.id);
      if (!view) return null;
      const { state, place, speed, game } = view;
      return {
        ...shown,
        state,
        place,
        speed,
        game: game && { id: game.id, phase: game.phase, cycle: game.cycle },
      };
    }),
  );
  // One that should be played and is not: it is put right for the next look.
  if (rows.includes(null)) await keepQueue(db(), Date.now());
  const sets = rows.filter((r) => r !== null);
  return {
    ...record,
    live: sets.filter((r) => isPlayed(r.state)),
    queue: {
      ...queue,
      room: Math.max(0, MOST_QUEUED - queue.left),
      waiting: sets.filter((r) => r.state === 'waiting'),
      failed: sets.filter((r) => r.state === 'failed'),
    },
  };
}
export type AiRecordPage = Awaited<ReturnType<typeof aiRecord>>;

async function finishedGame(id: number) {
  const game = Number.isSafeInteger(id) ? await gameRow(db(), id) : null;
  if (!game || (game.state as string) === 'running') throw missing();
  return game;
}
/**
 * A finished game as JSON text. Its log is null for one that has none, and
 * `remover` is the admin who removed it, by name.
 */
export async function gameLog(id: number) {
  const row = await finishedGame(id);
  const [files, seats, marks] = await Promise.all([
    filesOf(db(), [id], 'json'),
    seatRows(db(), id, id),
    marksOf(db(), id),
  ]);
  const file = files.get(`${id}.json`);
  const remover = row.log_by ? await adminName(row.log_by) : null;
  const rest = JSON.stringify({ row, seats, marks, remover });
  return `${rest.slice(0, -1)},"log":${file ? await unpack(file.data) : 'null'}}`;
}
export async function deleteGame(admin: Admin, id: number) {
  const game = await finishedGame(id);
  try {
    await commit(
      admin,
      'ai games delete',
      {},
      {
        target: `AI game ${id}`,
        statements: deleteStatements(db(), game),
        output: '',
      },
    );
  } catch (e) {
    rethrowPublic(e);
  }
  return { ok: true };
}

/**
 * The numbers of every game the filters leave, and the moment they were
 * looked up, by which a download can be of the same games.
 */
export async function pickAll(filters: Filters) {
  const by = Date.now();
  return { ...(await matching(db(), filters)), by };
}
/** What the admin history calls it. */
const AS = {
  delete: 'ai games delete',
  logs: 'ai games remove logs',
} as const;
/** More than any record has, and a list of them still fits in one value. */
const MOST_PICKED = 50_000;
/** How long one request goes on with step after step, in milliseconds. */
const AT_IT = 1000;
/**
 * Does to many games what an admin asked, and says how many are left. The page
 * sends the same again until none is. `job` names the whole of it, so that the
 * admin history has one entry for it, written with the first step.
 */
export async function doMany(admin: Admin, body: Record<string, unknown>) {
  const { action, job, filters } = body;
  if (!isMany(action))
    throw new UserError('Choose what to do with these AI games.');
  const games = Array.isArray(body.games) ? body.games.map(Number) : [];
  if (
    !games.length ||
    games.length > MOST_PICKED ||
    new Set(games).size < games.length ||
    !games.every((id) => Number.isSafeInteger(id) && id > 0) ||
    typeof job !== 'string' ||
    !isId(job)
  )
    throw new UserError('Choose the AI games again.');
  const inOrder = games.toSorted((a, b) => a - b);
  const parameters = {
    games: games.length,
    oldest: inOrder[0],
    newest: inOrder.at(-1),
    filters: filterWords(readFilters(new URLSearchParams(String(filters)))),
  };
  const until = Date.now() + AT_IT;
  try {
    for (;;) {
      const statements = await nextStep(db(), action, games, {
        admin: admin.id,
        now: Date.now(),
      });
      if (!statements.length) return { left: 0 };
      await commit(admin, AS[action], parameters, {
        target: 'AI games',
        statements,
        output: '',
        entry: job,
      });
      if (Date.now() >= until) break;
    }
  } catch (e) {
    rethrowPublic(e);
  }
  return { left: await countLeft(db(), action, games) };
}

/** Loads a file of marks. The ones to be replaced are named in `replace`. */
export async function loadMarks(
  admin: Admin,
  body: Record<string, unknown>,
): Promise<Loaded> {
  const { text, replace } = body;
  if (typeof text !== 'string') throw new UserError('Choose a file of marks.');
  const again = Array.isArray(replace) ? replace.map(Number) : undefined;
  const { loaded, statements } = await placeMarks(
    db(),
    readMarks(text),
    Date.now(),
    again,
  );
  if (!statements.length) return loaded;
  const { taken, replaced, refused } = loaded;
  try {
    await commit(
      admin,
      'ai games marks',
      {
        taken: taken.length,
        replaced: replaced.length,
        refused: refused.length,
      },
      { target: 'AI games', statements, output: '' },
    );
  } catch (e) {
    rethrowPublic(e);
  }
  return loaded;
}

export async function downloadGame(id: number, questions: boolean) {
  return gameZip(db(), await finishedGame(id), new Date(), questions);
}
/** `by` leaves out what finished after that moment. */
export const downloadRecord = (
  filters: Filters,
  questions: boolean,
  by?: number,
) => recordZip(db(), filters, new Date(), questions, by);
