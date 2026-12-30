import { database } from '@/db';
import type { Game } from '@/lib/game/types';
import * as records from './records';

/** The progression snapshot of a game that is starting; see `records.ts`. */
export const prepareProgression = (g: Game, needsAi: boolean) =>
  records.prepareProgression(database(), g, needsAi);
