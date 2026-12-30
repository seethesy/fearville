// The live table objects that play AI games, as the queue reaches them.
import { table } from '../game/table-client.ts';
import { runName } from './keeper.ts';
import { checkQueue, type Objects } from './queue.ts';

export const objects: Objects = {
  start: (id, settings) => table(runName(id)).aiStart(id, settings),
  keeps: (id) => table(runName(id)).aiKeeps(),
};

/** The hourly look at the queue, for the cron trigger. */
export const keepQueue = (db: D1Database, now: number) =>
  checkQueue(db, objects, now);
