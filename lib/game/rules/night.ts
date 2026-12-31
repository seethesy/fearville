import { rulesFor } from '../engine/script.ts';
import { uuid, type Game, type DeathItem } from '../types.ts';
import { requireThat } from '../engine/shared.ts';
import { hms, fearedToDawn, forgetClaims } from './shared.ts';
// ---------------------------------------------------------------- night

export function hmsBeginNight(g: Game, now: number) {
  const s = hms(g);
  s.visits = [];
  s.questions = {};
  s.prophetReveal = undefined;
  s.nightStartDead = g.players.filter((p) => !p.alive).map((p) => p.id);
  delete s.medium;
  forgetClaims(g);
  carryFear(g);
  rulesFor(g).beginNight?.(g, now);
}
/** Fear from the day and the night before ends here, unless it lasts longer. */
export function carryFear(g: Game) {
  for (const p of g.players) {
    const carried = !!p.poisonUntil && p.poisonUntil > g.night;
    if (!carried) delete p.poisonUntil;
    p.poisoned = carried || fearedToDawn(g, p, g.night);
  }
}
export function visit(
  g: Game,
  from: string,
  to: string,
  r: string,
  hidden = false,
) {
  const s = hms(g);
  const v = {
    from,
    to,
    role: r,
    night: g.night,
    ...(hidden ? { hidden } : {}),
  };
  s.visits.push(v);
  if (rulesFor(g).keepVisits) (s.history ??= []).push(v);
}
export function enqueueDeath(
  g: Game,
  player: string,
  cause: string,
  opts: Partial<DeathItem> = {},
  front = false,
) {
  const item: DeathItem = {
    id: uuid(),
    player,
    cause,
    ready: g.phase !== 'night' || g.done.includes('deaths'),
    night: g.phase === 'night',
    ...opts,
  };
  const q = hms(g).deathQueue;
  if (front) q.unshift(item);
  else q.push(item);
  return item;
}
export const pendingDeath = (g: Game) =>
  g.hms?.deathQueue.find((d) => d.ready) ?? null;
export function requireNoPendingDeath(g: Game) {
  requireThat(!pendingDeath(g), 'Resolve the pending death first.');
}
