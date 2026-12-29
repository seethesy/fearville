import type { SealBoard } from '../boards/boards.ts';
import { likeness } from '../boards/variety.ts';
import { sealOf } from './rules.ts';
import {
  divisions,
  form,
  nothingFormed,
  tightest,
  wardsOf,
  type Standing,
  type Ward,
} from './solver.ts';

// How hard a Seal of Warding is: not its size, but how much a player has to
// weigh and take back. They look for the stone that can go the fewest ways. One
// way is a deduction and costs little; more ways are a choice, and a choice
// that leaves some stone with no ward at all is seen and taken back.

export type SealEffort = {
  /** Wards that are right by themselves, for each stone, before any is formed. */
  crowd: number;
  /** Wards on the way to the answer that had to be chosen, not deduced. */
  choices: number;
  /** Doublings of ways at those choices: two ways are 1, four are 2. */
  weighing: number;
  /** Wards formed and taken back again. */
  wrong: number;
  /** Ways the whole seal can be divided, counted up to `MOST_ANSWERS`. */
  answers: number;
  /** What the levels are cut by. */
  effort: number;
};
export const MOST_ANSWERS = 20;
/** Wards the player forms before giving up; no dealt board comes near it. */
const MOST_FORMED = 400;

/** Plays a board to its end, trying the ways at each stone in this order. */
function playThrough(
  start: Standing,
  form: (at: Standing, ward: Ward) => Standing,
  order: (wards: Ward[]) => Ward[],
) {
  let formed = 0;
  let steps: number[] = [];
  const go = (at: Standing, path: number[]): boolean => {
    if (!at.open.size) {
      steps = path;
      return true;
    }
    const ways = tightest(at);
    return order(ways).some(
      (ward) =>
        formed < MOST_FORMED &&
        ++formed &&
        go(form(at, ward), [...path, ways.length]),
    );
  };
  if (!go(start, [])) return undefined;
  return { steps, wrong: formed - steps.length };
}

/** The effort of a seal that has an answer; none for one that has not. */
export function sealEffort(raw: SealBoard): SealEffort | undefined {
  const seal = sealOf(likeness(raw).board);
  const wards = wardsOf(seal);
  const { found } = divisions(seal, { limit: MOST_ANSWERS });
  if (!wards || !found.length) return undefined;
  const start = nothingFormed(seal, wards);
  // Nobody tries the ways in one order, so two opposite ones are averaged.
  const plays = [
    (ways: Ward[]) => ways,
    (ways: Ward[]) => ways.toReversed(),
  ].map((order) =>
    playThrough(start, (at, ward) => form(seal, at, ward), order),
  );
  const mean = (of: (play: { steps: number[]; wrong: number }) => number) =>
    plays.reduce((sum, play) => sum + (play ? of(play) : MOST_FORMED), 0) /
    plays.length;
  const weighing = mean(({ steps }) =>
    steps.reduce((sum, ways) => sum + Math.log2(ways), 0),
  );
  const wrong = mean((play) => play.wrong);
  const crowd =
    wards.reduce((sum, { cells }) => sum + cells.length, 0) /
    seal.grid.cells.length;
  return {
    crowd,
    choices: mean(({ steps }) => steps.filter((ways) => ways > 1).length),
    weighing,
    wrong,
    answers: found.length,
    effort: Math.round(crowd / 4 + weighing + 2 * wrong),
  };
}
