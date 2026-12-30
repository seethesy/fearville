// What an admin does with the queue of AI games: adding runs to it, how many
// are played at once, their order, and pausing or clearing it. Every change
// is in the admin history.
import { assertSQL } from '@/lib/admin/lobbies';
import {
  commit,
  db,
  rethrowPublic,
  type Admin,
} from '@/lib/admin/service/audit';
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
import { MOST_LANES, MOST_QUEUED, readRun } from './settings.ts';

/** Moves the queue on after a change that is kept, whatever comes of it. */
async function onward() {
  try {
    await moveQueue(db(), objects, Date.now());
  } catch (error) {
    // The change stands. The next run that ends, or the cron, moves it on.
    logTableFault(error, 'AiGames.queue');
  }
}

/** Refuses more games than there is room for. */
async function needRoom(games: number) {
  const room = Math.max(0, MOST_QUEUED - (await gamesLeft(db())));
  if (games > room)
    throw new UserError(
      room
        ? `The queue has room for ${plural(room, 'more game')}, and this is ${games}.`
        : `The queue is full with ${MOST_QUEUED} games. Wait until some are played, or remove a set.`,
      400,
      'AI_QUEUE_FULL',
    );
}

/**
 * Adds the games in `input` to the queue and returns the run they are, and
 * whether it has to wait. `deals` in it names the games whose deals are to be
 * played again.
 */
export async function addRun(admin: Admin, input: unknown) {
  const settings = readRun(input);
  const seeds = await seedsOf((input as { deals?: unknown }).deals);
  if (seeds) settings.seeds = seeds.slice(0, settings.games);
  const id = crypto.randomUUID();
  await needRoom(settings.games);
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
        statements: [
          // Somebody else may have taken the room since.
          assertSQL(`${LEFT}+?<=?`, settings.games, MOST_QUEUED),
          openRun(db(), id, settings, Date.now(), admin.id),
        ],
        output: '',
      },
    );
  } catch (e) {
    await needRoom(settings.games);
    rethrowPublic(e);
  }
  await onward();
  const state = await db()
    .prepare('SELECT state FROM ai_runs WHERE id=?')
    .bind(id)
    .first<RunState>('state');
  return { id, waiting: state === 'waiting' };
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
