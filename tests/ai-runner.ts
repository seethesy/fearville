// An AI run outside the server: its object's storage on SQLite, D1 with every
// migration, and a clock that jumps from one alarm to the next. `restart`
// throws away what is in memory, as a deploy or a restart does.
import { DatabaseSync } from 'node:sqlite';
import { RunKeeper } from '../lib/ai-games/keeper.ts';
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
  await keeper.start(id, settings);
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
