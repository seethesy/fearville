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
  openRuns,
  seatRows,
  type RunRow,
} from './library.ts';
import { countLeft, isMany, matching, nextStep } from './many.ts';
import { readMarks, type Loaded } from './marks.ts';
import { marksOf, placeMarks } from './marks-store.ts';
import { abandonRun, openRun } from './record.ts';
import { readRun, SPEEDS, type Speed } from './settings.ts';
import { seedsOf } from './more-service.ts';
import { unpack } from './zip.ts';

/**
 * How many runs may go on side by side. Each has a thread of its own and
 * plays a moment every few seconds; the limit is on what an admin can lose
 * sight of, not on what the server can carry.
 */
export const MOST_RUNS = 5;
/** A run younger than this may not have reached its object yet. */
const SETTLED = 60_000;
const NONE = Number.MAX_SAFE_INTEGER;

const gone = () => new UserError('This AI game is over.', 404, 'AI_GAME_OVER');
const missing = () => new UserError('There is no such AI game.', 404);

const isId = (id: string) => /^[0-9a-f-]{36}$/.test(id);
/** The run from its object, or null once it is over. */
async function ask(
  run: Pick<RunRow, 'id' | 'created'>,
  game = 0,
  after = NONE,
): Promise<RunView | null> {
  const view = (await table(runName(run.id)).aiView(
    game,
    after,
  )) as RunView | null;
  // Nothing keeps it, though D1 has it running: it was given up.
  if (!view && Date.now() - run.created > SETTLED)
    await abandonRun(db(), run.id, Date.now());
  return view;
}

/**
 * Starts the games in `input` and returns the run they are. `deals` in it
 * names the games whose deals are to be played again.
 */
export async function startRun(admin: Admin, input: unknown) {
  const settings = readRun(input);
  const seeds = await seedsOf((input as { deals?: unknown }).deals);
  if (seeds) settings.seeds = seeds.slice(0, settings.games);
  const id = crypto.randomUUID();
  const now = Date.now();
  if ((await openRuns(db())).length >= MOST_RUNS)
    throw new UserError(
      `${MOST_RUNS} sets of AI games are running. Stop one or wait for it.`,
    );
  try {
    await commit(
      admin,
      'ai games start',
      {
        script: settings.script,
        players: settings.seats.length,
        games: settings.games,
        speed: settings.speed,
      },
      {
        target: runName(id),
        statements: [openRun(db(), id, settings, now)],
        output: '',
      },
    );
  } catch (e) {
    rethrowPublic(e);
  }
  try {
    await table(runName(id)).aiStart(id, settings);
  } catch (e) {
    await abandonRun(db(), id, now);
    throw e;
  }
  return { id };
}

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

/** A run as its page shows it, with the events after `after` of `game`. */
export async function runView(id: string, game: number, after: number) {
  const run = isId(id)
    ? await db()
        .prepare('SELECT id,created FROM ai_runs WHERE id=?')
        .bind(id)
        .first<Pick<RunRow, 'id' | 'created'>>()
    : null;
  if (!run) throw missing();
  const view = await ask(run, game, after);
  if (view) return view;
  throw gone();
}

/** The record page: what runs now, the figures and the list of games. */
export async function aiRecord(filters: Filters, before?: number) {
  const [runs, record] = await Promise.all([
    openRuns(db()),
    library(db(), filters, before),
  ]);
  const live = await Promise.all(
    runs.map(async (run) => {
      const { created: _, ...row } = run;
      const view = await ask(run);
      if (!view) return null;
      const { state, place, speed, game } = view;
      return {
        ...row,
        state,
        place,
        speed,
        game: game && { id: game.id, phase: game.phase, cycle: game.cycle },
      };
    }),
  );
  return { ...record, live: live.filter((r) => r !== null) };
}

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
