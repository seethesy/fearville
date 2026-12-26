import type { Game } from '../../game/types.ts';
// A timed Night Rite is shown but closed while the players make their night
// choices. The Storyteller's clock moves that lock with the choices: a lock
// still running when they pause stands still, and the Rite's whole window
// moves with it.

/** The Rite's own time: stopped while the lock is held by a pause. */
export function riteNow(g: Game, now: number) {
  const paused = g.nightChoicePausedAt;
  return riteHeld(g) ? paused! : now;
}
export function riteHeld(g: Game) {
  const paused = g.nightChoicePausedAt;
  return (
    g.phase === 'night' &&
    g.rite?.status === 'open' &&
    paused !== undefined &&
    (g.rite.lockUntil ?? 0) > paused
  );
}
/** Moves a lock still ahead of `from`, never to before it, and all after it. */
export function moveRiteLock(g: Game, from: number, by: number) {
  const r = g.rite;
  if (
    g.phase !== 'night' ||
    r?.status !== 'open' ||
    r.lockUntil === undefined ||
    r.lockUntil <= from
  )
    return;
  const shift = Math.max(from - r.lockUntil, by);
  r.lockUntil += shift;
  // The Storyteller may have closed the window early; that stands.
  if (r.windowEnd !== undefined && r.windowEnd > from) r.windowEnd += shift;
  for (const { state } of r.squads) {
    const turn =
      state.type === 'board' || state.type === 'lab' ? state.turn : undefined;
    if (!turn) continue;
    turn.start += shift;
    if (turn.deadline > 0) turn.deadline += shift;
  }
}
