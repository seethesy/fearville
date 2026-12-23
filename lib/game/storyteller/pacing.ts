// How tense the table is, read once a night from what every player has
// seen: how close the game is to its end, how close the last day's ballots
// were, how many players were lost since the last reading and how many
// story threads are still open. The reading is smoothed from night to
// night and puts clue choice in one of three modes. It reads public state
// only (who is publicly alive, the ballots' counts) and the thread book;
// never roles, names, notes, chat or message text. It decides nothing but
// which truthful clue is preferred: no time, vote, death or win reads it.
import type { Game } from '../types.ts';

/** Which kind of clue the table is in the mood for. */
export type Mode = 'buildup' | 'steady' | 'relief';
export const MODES: readonly Mode[] = ['buildup', 'steady', 'relief'];
export type TensionInput = 'progress' | 'ballots' | 'losses' | 'threads';

export type PacingSettings = {
  /** Names these settings. */
  version: string;
  /** How much of each new reading enters the average: 0.4 is 40%. */
  smoothing: number;
  /** Below this the table is quiet: favor a new question. */
  buildup: number;
  /** Above this the table is volatile: favor a clarification. */
  relief: number;
  /**
   * How far back past a threshold the average must come before the mode
   * it entered is left again.
   */
  buffer: number;
  /** Whole cycles a mode is kept after it changes before it may change again. */
  dwell: number;
  /** What each input counts for in a reading. They add up to 1. */
  inputs: Record<TensionInput, number>;
  /** Players lost in one cycle that count as the most volatile. */
  losses: number;
  /** How far, in votes, from its threshold a ballot still counts as close. */
  margin: number;
};
export const PACING_SETTINGS: PacingSettings = {
  version: 'pacing-1',
  smoothing: 0.4,
  buildup: 0.4,
  relief: 0.75,
  buffer: 0.1,
  dwell: 1,
  inputs: { progress: 0.25, ballots: 0.25, losses: 0.25, threads: 0.25 },
  losses: 2,
  margin: 2,
};

/** One night's reading, kept beside the game for the next one. */
export type Tension = {
  /** The night it was read on. */
  cycle: number;
  /** This night's inputs, each from 0 to 1. */
  inputs: Record<TensionInput, number>;
  /** Their weighted sum. */
  raw: number;
  /** The smoothed level the mode follows. */
  level: number;
  mode: Mode;
  /** The night the mode began; 0 for the mode the game starts in. */
  since: number;
  /** Seats publicly alive when it was read, to count the next losses. */
  living: number;
};

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** What the table has seen, counted from public state only. */
export type TableSigns = {
  /** Seats still at the table. */
  seated: number;
  /** Of them, publicly alive. */
  living: number;
  /** The last day's tallied ballots: yes votes and the threshold. */
  ballots: { count: number; threshold: number }[];
  /** Story threads still open, and how many may be open at once. */
  open: number;
  limit: number;
};

/** The public signs of a game: seats, the living and the last ballots. */
export function signsOf(
  g: Game,
  threads: { open: number; limit: number },
): TableSigns {
  const seated = g.players.filter((p) => !p.departed);
  return {
    seated: seated.length,
    living: seated.filter((p) => p.publicAlive).length,
    ballots: g.ballots.flatMap((b) =>
      b.count === undefined ? [] : [{ count: b.count, threshold: b.threshold }],
    ),
    ...threads,
  };
}

/**
 * The inputs, each from 0 to 1. Progress: how far the living have fallen
 * from a full table toward the last two. Ballots: the closest ballot of
 * the last day, by how many votes it missed or passed its threshold.
 * Losses: players lost since the last reading. Threads: open threads
 * against the number allowed.
 */
export function tensionInputs(
  signs: TableSigns,
  previous: Tension | undefined,
  s: PacingSettings,
): Record<TensionInput, number> {
  const progress = clamp(
    (signs.seated - signs.living) / Math.max(1, signs.seated - 2),
  );
  const ballots = Math.max(
    0,
    ...signs.ballots.map((b) =>
      clamp(1 - Math.abs(b.count - b.threshold) / s.margin),
    ),
  );
  const lost = previous ? Math.max(0, previous.living - signs.living) : 0;
  return {
    progress: round(progress),
    ballots: round(ballots),
    losses: round(clamp(lost / s.losses)),
    threads: round(clamp(signs.open / Math.max(1, signs.limit))),
  };
}

/**
 * The mode after a reading at `level` on night `cycle`. A mode is entered
 * past its threshold and left only once the level has come back by the
 * buffer, and a mode that changed is kept for `dwell` whole cycles, so a
 * level hovering at a threshold cannot switch modes back and forth.
 */
export function modeAfter(
  previous: { mode: Mode; since: number },
  level: number,
  cycle: number,
  s: PacingSettings,
): { mode: Mode; since: number } {
  const kept = { mode: previous.mode, since: previous.since };
  if (cycle - previous.since <= s.dwell) return kept;
  let next: Mode = previous.mode;
  if (previous.mode === 'buildup') {
    if (level >= s.buildup + s.buffer)
      next = level > s.relief ? 'relief' : 'steady';
  } else if (previous.mode === 'relief') {
    if (level <= s.relief - s.buffer)
      next = level < s.buildup ? 'buildup' : 'steady';
  } else if (level < s.buildup) next = 'buildup';
  else if (level > s.relief) next = 'relief';
  return next === previous.mode ? kept : { mode: next, since: cycle };
}

/**
 * The reading for night `cycle`. The first night has no history: the
 * level starts in the middle and the mode is steady. Each later night
 * moves the level toward its raw reading by the smoothing share.
 */
export function readTension(
  signs: TableSigns,
  cycle: number,
  previous: Tension | undefined,
  s: PacingSettings,
): Tension {
  const inputs = tensionInputs(signs, previous, s);
  const raw = round(
    (Object.keys(s.inputs) as TensionInput[]).reduce(
      (sum, k) => sum + s.inputs[k] * inputs[k],
      0,
    ),
  );
  if (!previous)
    return {
      cycle,
      inputs,
      raw,
      level: 0.5,
      mode: 'steady',
      since: 0,
      living: signs.living,
    };
  const level = round(s.smoothing * raw + (1 - s.smoothing) * previous.level);
  return {
    cycle,
    inputs,
    raw,
    level,
    ...modeAfter(previous, level, cycle, s),
    living: signs.living,
  };
}
