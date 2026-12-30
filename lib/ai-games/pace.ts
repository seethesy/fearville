// How long AI games take at each speed, as their pages say it beforehand.
import type { Speed } from './settings.ts';

/**
 * The table time of a game in minutes, by how many play: averages over games
 * of both versions with players of every kind. One game can take a third of it
 * or twice as long. tests/ai-pace.test.ts plays some to see that it still holds.
 */
const MINUTES = [
  [5, 27],
  [7, 38],
  [10, 50],
  [13, 81],
  [16, 115],
  [20, 172],
] as const;
/** What a game takes besides: it is saved, and the next is dealt. */
const BESIDES = 1500;

/** The table time of an average game, in milliseconds. */
export function tableTimeOf(players: number): number {
  const at = MINUTES.findIndex(([n]) => n >= players);
  const [most, long] = MINUTES.at(at)!;
  const [least, short] = MINUTES[Math.max(0, at - 1)];
  const share = most > least ? (players - least) / (most - least) : 1;
  return (short + (long - short) * share) * 60_000;
}

/** About how long games take in real time, one after another. */
export const takes = (set: { players: number; games: number; speed: Speed }) =>
  set.games * (tableTimeOf(set.players) / set.speed + BESIDES);

/** What is left of a set while its game `place` is at table time `at`. */
export function takesStill(set: {
  players: number;
  games: number;
  place: number;
  /** Null between two games. */
  at: number | null;
  speed: Speed;
  /** The speed from the next game on, when it is another one. */
  next: Speed | null;
}): number {
  const { players, speed } = set;
  const rest = set.games - set.place;
  const later = takes({ players, games: rest, speed: set.next ?? speed });
  // A game longer than most is taken to be near its end.
  const table = tableTimeOf(players);
  const left = Math.max(table - (set.at ?? 0), table / 10);
  return later + left / speed + BESIDES;
}

const halves = (n: number) => Math.round(n * 2) / 2;
/** "about 40 seconds", "about 25 minutes", "about 2.5 hours". */
export function roughly(ms: number): string {
  const minutes = ms / 60_000;
  if (minutes < 1.5)
    return `about ${Math.max(1, Math.round(minutes * 6)) * 10} seconds`;
  if (minutes < 90)
    return `about ${minutes < 10 ? Math.round(minutes) : Math.round(minutes / 5) * 5} minutes`;
  const hours = halves(minutes / 60);
  return hours < 48
    ? `about ${hours} hours`
    : `about ${halves(hours / 24)} days`;
}
