import { rulesFor } from '../engine/script.ts';
import type { Game } from '../types.ts';
import { nightChoiceDeadlineFor, sharedDeadline } from './choice-clock.ts';
// The Medium's choice wakes a dead player at once, while everybody still
// chooses, so nobody waits for that player's choice later in the night.

/** The least time a woken player gets to choose, in seconds. */
export const WAKE_SECONDS = 30;

/** What Evil learns of each other as the first night falls. */
export const INTRODUCTIONS = ['minioninfo', 'demoninfo'];
/** Steps told as the night begins: none of them waits for a choice. */
export const OPENING_STEPS = [...INTRODUCTIONS, 'fractured'];
/** Whether a step of tonight's order after the choices is finished. What an
 * impaired Vayu's list shows is picked before their choice. */
export const nightUnderWay = (g: Game) =>
  g.done.some(
    (key) => ![...OPENING_STEPS, 'vayulist'].includes(key.split(':')[0]),
  );

/**
 * Wakes whoever a sent Medium's choice reaches. They choose until the shared
 * timer ends, and never for less than `WAKE_SECONDS`. A choice whose outcome
 * still hangs on another player's waits until that one is final: its own time
 * is over, or `closed` says that everybody has answered. One waking is known
 * at a time, so a second Medium's waits for its own step of the night.
 */
export function wakeChosen(g: Game, now: number, closed = false): boolean {
  const medium = rulesFor(g).medium;
  if (!medium || g.phase !== 'night' || nightUnderWay(g)) return false;
  let woke = false;
  for (const t of g.nightChoiceTasks?.slice() ?? []) {
    const choice = g.nightChoices?.[t.key];
    const p = g.players.find((q) => q.id === t.player);
    if (t.role !== medium.role || !p || !choice || choice.pass) continue;
    if (g.done.includes(t.key) || g.players.some((q) => medium.woke(g, q)))
      continue;
    const target = medium.reaches(
      g,
      p,
      choice,
      (x) => closed || now >= nightChoiceDeadlineFor(g, x),
    );
    if (!target) continue;
    medium.wake(g, p, target, now, ownDeadline(g, now, WAKE_SECONDS));
    woke = true;
  }
  return woke;
}
/** When a player whose choice opens now has to have chosen: as the shared time
 * ends, and never in less than `seconds`. */
export function ownDeadline(g: Game, now: number, seconds: number) {
  // A paused clock has stood still since the pause began.
  const from = g.nightChoicePausedAt ?? now;
  return Math.max(sharedDeadline(g), from + seconds * 1000);
}
