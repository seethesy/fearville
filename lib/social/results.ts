// Game results in this Worker's database; the statements are in `records.ts`.
import { database } from '@/db';
import type { Game } from '@/lib/game/types';
import * as records from './records';

export const syncResult = (
  g: Game,
  started: number,
  now: number,
  version?: number,
  update = false,
) => records.syncResult(database(), g, started, now, version, update);
export const linkSeatRecords = (account: string) =>
  records.linkSeatRecords(database(), account);
