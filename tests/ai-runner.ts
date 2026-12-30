// An AI run outside the server: its object's storage on SQLite, D1 with every
// migration, and a clock that jumps from one alarm to the next. `restart`
// throws away what is in memory, as a deploy or a restart does.
import { DatabaseSync } from 'node:sqlite';
import { RunKeeper } from '../lib/ai-games/keeper.ts';
import { checkQueue, moveQueue, type Objects } from '../lib/ai-games/queue.ts';
import { openRun } from '../lib/ai-games/record.ts';
import type { RunSettings } from '../lib/ai-games/settings.ts';
import { aiSettings, type Asked } from './ai-table.ts';
import { migratedD1 } from './sqlite-d1.ts';

type Storage = ConstructorParameters<typeof RunKeeper>[0];

function objectStorage() {
  let sqlite = new DatabaseSync(':memory:');
  const alarm: { at: number | null } = { at: null };
  const storage = {
    sql: {
      exec(query: string, ...values: (string | number)[]) {
        const rows = sqlite.prepare(query).all(...values);
        return { toArray: () => rows };
      },
    },
    transactionSync<T>(fn: () => T): T {
      sqlite.exec('BEGIN');
      try {
        const result = fn();
        sqlite.exec('COMMIT');
        return result;
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      }
    },
    getAlarm: async () => alarm.at,
    setAlarm: async (at: number) => void (alarm.at = at),
    deleteAlarm: async () => void (alarm.at = null),
    deleteAll: async () => {
      sqlite = new DatabaseSync(':memory:');
    },
  } as unknown as Storage;
  const tables = () =>
    sqlite.prepare('SELECT name FROM sqlite_master').all().length;
  return { storage, alarm, tables };
}

export const runSettings = (
  script: 'horrors' | 'horrorsPlus',
  players: number,
  games: number,
  speed: RunSettings['speed'] = 8,
  asked?: Asked,
): RunSettings => {
  const { seed: _, ...settings } = aiSettings(script, players, '', asked);
  return { ...settings, games, speed };
};

export async function runner(
  settings: RunSettings,
  id: string = crypto.randomUUID(),
  d1 = migratedD1(),
) {
  const object = objectStorage();
  const clock = { now: 1_800_000_000_000 };
  const made = (app = 'build-1') =>
    new RunKeeper(
      object.storage,
      () => d1.db,
      app,
      () => clock.now,
    );
  let keeper = made();
  await openRun(d1.db, id, settings, clock.now).run();
  // Taken from the queue, and played by this object.
  await moveQueue(
    d1.db,
    { start: (_, kept) => keeper.start(id, kept) },
    clock.now,
  );
  return {
    id,
    clock,
    ...d1,
    object,
    get keeper() {
      return keeper;
    },
    restart: (app?: string) => void (keeper = made(app)),
    /** Lets time pass until the next alarm. False when none is set. */
    async tick() {
      const { at } = object.alarm;
      if (at === null) return false;
      clock.now = Math.max(clock.now, at);
      object.alarm.at = null;
      await keeper.wake();
      return true;
    },
    /** Lets it run while `on` holds, or to its end. */
    async run(on: () => boolean | Promise<boolean> = () => true) {
      while ((await on()) && (await this.tick()));
    },
    rows: <T>(sql: string) => d1.sqlite.prepare(sql).all() as T[],
  };
}

/**
 * A queue with an object for every run in it, all by one clock that jumps to
 * whichever alarm is next. `cut` loses what is sent to the queue.
 */
export function night(d1 = migratedD1()) {
  const clock = { now: 1_800_000_000_000 };
  type Object = ReturnType<typeof objectStorage> & { keeper: RunKeeper };
  const kept = new Map<string, Object>();
  const world = { app: 'build-1', cut: false };
  const objectOf = (id: string) => {
    const old = kept.get(id);
    if (old) return old;
    const object = objectStorage();
    const made = { ...object, keeper: keeperOf(object) };
    kept.set(id, made);
    return made;
  };
  const keeperOf = (object: ReturnType<typeof objectStorage>) =>
    new RunKeeper(
      object.storage,
      () => d1.db,
      world.app,
      () => clock.now,
      async () => {
        if (!world.cut) await moveQueue(d1.db, objects, clock.now);
      },
    );
  const objects: Objects = {
    start: (id, settings) => objectOf(id).keeper.start(id, settings),
    keeps: (id) => objectOf(id).keeper.keeps(),
  };
  const rows = <T>(sql: string) => d1.sqlite.prepare(sql).all() as T[];
  return {
    ...d1,
    clock,
    world,
    objects,
    objectOf,
    rows,
    add: async (settings: RunSettings, id: string = crypto.randomUUID()) => {
      await openRun(d1.db, id, settings, clock.now, 'ada').run();
      await moveQueue(d1.db, objects, clock.now);
      return id;
    },
    move: () => moveQueue(d1.db, objects, clock.now),
    check: () => checkQueue(d1.db, objects, clock.now),
    /** The ids in one state, in the order they were added. */
    in: (state: string) =>
      rows<{ id: string }>(
        `SELECT id FROM ai_runs WHERE state='${state}' ORDER BY rowid`,
      ).map((r) => r.id),
    /** What a deploy or a restart does to every object. */
    restart(app = world.app) {
      world.app = app;
      for (const object of kept.values()) object.keeper = keeperOf(object);
    },
    /** The next alarm there is. False when none is set. */
    async tick() {
      const next = [...kept.values()]
        .filter((o) => o.alarm.at !== null)
        .toSorted((a, b) => a.alarm.at! - b.alarm.at!)[0];
      if (!next) return false;
      clock.now = Math.max(clock.now, next.alarm.at!);
      next.alarm.at = null;
      await next.keeper.wake();
      return true;
    },
    async run(on: () => boolean = () => true) {
      while (on() && (await this.tick()));
    },
  };
}
