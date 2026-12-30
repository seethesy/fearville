// What an admin does with the queue of AI games: adding runs to it, how many
// are played at once, their order, and pausing or clearing it. Every change
// is in the admin history.
import { assertSQL } from '@/lib/admin/lobbies';
import {
  commit,
  db,
  isLogged,
  rethrowPublic,
  unlessLogged,
  type Admin,
} from '@/lib/admin/service/audit';
import { hash } from '../http/credentials.ts';
import { logTableFault, UserError } from '../http/response.ts';
import { plural } from './figures.ts';
import { runName } from './keeper.ts';
import { seedsOf } from './more-service.ts';
import { objects } from './objects.ts';
import {
  clearStatements,
  gamesLeft,
  LEFT,
  moveQueue,
  readQueue,
  setLanes,
  setOrder,
  setPaused,
} from './queue.ts';
import { openRun, type RunState } from './record.ts';
import {
  MOST_LANES,
  MOST_QUEUED,
  MOST_SETS,
  readRun,
  type RunSettings,
} from './settings.ts';

/** Moves the queue on after a change that is kept, whatever comes of it. */
async function onward() {
  try {
    await moveQueue(db(), objects, Date.now());
  } catch (error) {
    // The change stands. The next run that ends, or the cron, moves it on.
    logTableFault(error, 'AiGames.queue');
  }
}

/** What is wrong with set `at` of those in a request, so the page can open it. */
const wrongSet = (at: number, message: string) =>
  new UserError(message, 400, `AI_SET_${at + 1}`);

/** Refuses more games than there is room for. */
async function needRoom(sets: readonly RunSettings[]) {
  const room = Math.max(0, MOST_QUEUED - (await gamesLeft(db())));
  let games = 0;
  // The first one there is no place for any more.
  const at = sets.findIndex((s) => (games += s.games) > room);
  if (at < 0) return;
  const all = sets.reduce((n, s) => n + s.games, 0);
  const message = !room
    ? `The queue is full with ${MOST_QUEUED} games. Wait until some are played, or remove a set.`
    : sets.length > 1
      ? `The queue has room for ${plural(room, 'more game')}, and these are ${all}. Choose fewer games, or remove a set.`
      : `The queue has room for ${plural(room, 'more game')}, and this is ${all}.`;
  throw sets.length > 1
    ? wrongSet(at, message)
    : new UserError(message, 400, 'AI_QUEUE_FULL');
}

/** The runs a request is kept as: the same ones however often it is sent. */
const idsOf = (job: string, sets: number) =>
  Promise.all(
    Array.from({ length: sets }, async (_, i) =>
      (await hash(`${job}:${i}`)).replace(
        /^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/,
        '$1-$2-$3-$4-$5',
      ),
    ),
  );
/** Reads the sets of a request. One that is wrong is named by its place. */
async function readSets(sets: readonly unknown[]): Promise<RunSettings[]> {
  const read: RunSettings[] = [];
  for (const [at, input] of sets.entries())
    try {
      const settings = readRun(input);
      const seeds = await seedsOf((input as { deals?: unknown }).deals);
      if (seeds) settings.seeds = seeds.slice(0, settings.games);
      read.push(settings);
    } catch (e) {
      if (sets.length > 1 && e instanceof UserError)
        throw wrongSet(at, e.message);
      throw e;
    }
  return read;
}

/** Adds sets to the queue in their order: all of them, or none. */
async function addSets(
  admin: Admin,
  sets: readonly RunSettings[],
  ids: readonly string[],
  job: string,
) {
  const [first] = sets;
  const games = sets.reduce((n, s) => n + s.games, 0);
  const now = Date.now();
  await commit(
    admin,
    'ai games start',
    sets.length > 1
      ? { sets: sets.length, games }
      : {
          script: first.script,
          players: first.seats.length,
          games,
          speed: first.speed,
        },
    {
      target: sets.length > 1 ? 'AI games queue' : runName(ids[0]),
      statements: [
        unlessLogged(job),
        // Somebody else may have taken the room since.
        assertSQL(`${LEFT}+?<=?`, games, MOST_QUEUED),
        ...sets.map((s, i) => openRun(db(), ids[i], s, now, admin.id)),
      ],
      entry: job,
      output: '',
    },
  );
}
/**
 * Adds the games in `input` to the queue: one set, or several as `sets`. It
 * returns the first run they are, and whether that has to wait. `job` names
 * the request, which adds its sets once however often it is sent. `deals` in
 * a set names the games whose deals are to be played again.
 */
export async function addRuns(admin: Admin, input: unknown) {
  const body = (input ?? {}) as { sets?: unknown; job?: unknown };
  const asked: unknown = body.sets ?? [input];
  if (!Array.isArray(asked) || !asked.length || asked.length > MOST_SETS)
    throw new UserError(`Add 1 to ${MOST_SETS} sets at once.`);
  const job = body.job ?? crypto.randomUUID();
  if (typeof job !== 'string' || !/^[0-9a-f-]{36}$/.test(job))
    throw new UserError('Add the sets again.');
  const ids = await idsOf(job, asked.length);
  if (!(await isLogged(job))) {
    const sets = await readSets(asked);
    await needRoom(sets);
    try {
      await addSets(admin, sets, ids, job);
    } catch (e) {
      // The same request may have come twice, and the other one was first.
      if (!(await isLogged(job))) {
        await needRoom(sets);
        rethrowPublic(e);
      }
    }
  }
  await onward();
  const state = await db()
    .prepare('SELECT state FROM ai_runs WHERE id=?')
    .bind(ids[0])
    .first<RunState>('state');
  return { id: ids[0], waiting: state === 'waiting' };
}

const away = () =>
  new UserError('This set is no longer waiting. See how the queue is now.');

/** What a change to the queue does, and what the admin history says of it. */
async function changeOf(body: Record<string, unknown>) {
  const { action } = body;
  const id = typeof body.id === 'string' ? body.id : '';
  switch (action) {
    case 'lanes': {
      const lanes = Number(body.lanes);
      if (!Number.isInteger(lanes) || lanes < 1 || lanes > MOST_LANES)
        throw new UserError(`Play 1 to ${MOST_LANES} sets at once.`);
      return { says: { sets: lanes }, statements: [setLanes(db(), lanes)] };
    }
    case 'pause':
    case 'continue':
      return { says: {}, statements: [setPaused(db(), action === 'pause')] };
    case 'clear': {
      const { runs } = await readQueue(db());
      const waiting = runs.filter((r) => r.state === 'waiting');
      return {
        says: {
          sets: waiting.length,
          games: waiting.reduce((n, r) => n + r.games, 0),
        },
        statements: clearStatements(db(), null),
      };
    }
    case 'remove':
      return {
        id,
        says: {},
        statements: [
          assertSQL(
            "EXISTS (SELECT 1 FROM ai_runs WHERE id=? AND state IN ('waiting','failed'))",
            id,
          ),
          ...clearStatements(db(), id),
        ],
      };
    case 'up':
    case 'down': {
      const ids = (await readQueue(db())).runs
        .filter((r) => r.state === 'waiting')
        .map((r) => r.id);
      const at = ids.indexOf(id);
      if (at < 0) throw away();
      const to = at + (action === 'up' ? -1 : 1);
      if (to < 0 || to >= ids.length) return null;
      ids.splice(to, 0, ...ids.splice(at, 1));
      return { id, says: { place: to + 1 }, statements: [setOrder(db(), ids)] };
    }
    default:
      throw new UserError('Choose what to do with the queue.');
  }
}

/** Changes the queue: how it plays, the order, or what is in it. */
export async function changeQueue(admin: Admin, body: Record<string, unknown>) {
  const change = await changeOf(body);
  if (!change) return { ok: true };
  try {
    await commit(
      admin,
      `ai games queue ${body.action as string}`,
      change.says,
      {
        target: change.id ? runName(change.id) : 'AI games queue',
        statements: change.statements,
        output: '',
      },
    );
  } catch (e) {
    if (body.action === 'remove' && !(await waits(change.id!))) throw away();
    rethrowPublic(e);
  }
  await onward();
  return { ok: true };
}
const waits = (id: string) =>
  db()
    .prepare(
      "SELECT 1 AS yes FROM ai_runs WHERE id=? AND state IN ('waiting','failed')",
    )
    .bind(id)
    .first();
