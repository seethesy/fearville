import { type Game } from '../types.ts';
import { requireThat } from '../engine/shared.ts';
import type { Task } from './shared.ts';
import { moveRiteLock } from '../../rite/engine/lock.ts';
// The Storyteller's clock at night: the time every player still has to
// choose. A pause remembers the moment it began, so each deadline keeps what
// it had left, however many there are, and resuming moves them all on by the
// length of the pause. A table the server runs stops and renews its choices
// its own way (./choices.ts) and never comes through here.

/** Whether a deadline was still ahead when the Storyteller paused the night. */
export function heldInPause(g: Game, deadline: number) {
  return (
    g.phase === 'night' &&
    g.nightChoicePausedAt !== undefined &&
    deadline > g.nightChoicePausedAt
  );
}
// A timed Night Rite's view-only lock caps the usual night-choice window. A
// choice that opens on its own timer mid-night (a Fractured player told their
// role, a player the Medium reached, a renewed window) keeps that timer, so
// one that opens after the lock still gets its full time.
export function setDeadline(g: Game, t: Pick<Task, 'key'>) {
  return g.nightChoiceDeadlines?.[t.key] ?? sharedDeadline(g);
}
/** When the choices everybody makes together close. */
export function sharedDeadline(g: Game) {
  const deadline = g.nightChoiceDeadline ?? 0;
  return g.rite?.config.enabled &&
    g.rite.status === 'open' &&
    g.phase === 'night'
    ? Math.min(deadline, g.rite.lockUntil ?? deadline)
    : deadline;
}
/**
 * When a task's choice closes. It never does in a sandbox, nor while the
 * Storyteller has the night choices paused with time still left on it.
 */
export function nightChoiceDeadlineFor(g: Game, t: Pick<Task, 'key'>) {
  const deadline = setDeadline(g, t);
  return g.sandbox || heldInPause(g, deadline)
    ? Number.MAX_SAFE_INTEGER
    : deadline;
}
/**
 * Moves every deadline that is still ahead of `from`, and never to before it.
 * One that has already run out stays run out.
 */
function moveDeadlines(g: Game, from: number, by: number) {
  const move = (deadline: number) =>
    deadline > from ? Math.max(from, deadline + by) : deadline;
  if (g.nightChoiceDeadline !== undefined)
    g.nightChoiceDeadline = move(g.nightChoiceDeadline);
  for (const [key, deadline] of Object.entries(g.nightChoiceDeadlines ?? {}))
    g.nightChoiceDeadlines![key] = move(deadline);
  moveRiteLock(g, from, by);
}
export function pauseNightChoices(g: Game, now: number) {
  requireThat(
    !g.director && g.nightChoicePausedAt === undefined,
    'No running timer.',
  );
  g.nightChoicePausedAt = now;
}
export function resumeNightChoices(g: Game, now: number) {
  const from = g.nightChoicePausedAt;
  if (from === undefined) return;
  moveDeadlines(g, from, now - from);
  delete g.nightChoicePausedAt;
}
/** More time to choose, or less: `seconds` below zero takes time off. */
export function moveNightChoices(g: Game, seconds: number, now: number) {
  requireThat(!g.director, 'This phase has no timer.');
  moveDeadlines(g, g.nightChoicePausedAt ?? now, seconds * 1000);
}
