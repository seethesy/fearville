// Divine Celestials rules. Uses the shared queued night engine.
//
// Order of operations for any death (see resolveDeath):
//   1. Targeting: the Nightmare's redirect is applied when the ability
//      resolves, so a queued death already names the final target.
//   2. Prevention: Extra Life, then the Celestial (day only).
//   3. Death, then triggers: Priest self-revival, Celestial execution,
//      Nightmare execution, the Vengeful curse.
// Retired roles (Fateweaver, Constellation, Zealot, Moonshiner) keep their
// death handling only for tables saved mid-game.
import { uuid, type Game, type DeathItem } from '../types.ts';
import { isHof, hofBeginNight } from '../hof.ts';
import { requireThat } from '../engine.ts';
import { hms, fearedToDawn } from './shared.ts';
// ---------------------------------------------------------------- night

export function hmsBeginNight(g: Game) {
  const s = hms(g);
  s.visits = [];
  s.questions = {};
  s.prophetReveal = undefined;
  s.nightStartDead = g.players.filter((p) => !p.alive).map((p) => p.id);
  delete s.medium;
  for (const p of g.players) {
    const carried = !!p.poisonUntil && p.poisonUntil > g.night;
    if (!carried) delete p.poisonUntil;
    p.poisoned = carried || fearedToDawn(g, p, g.night);
  }
  // FEAR-99: an infection on a player who has since died expires.
  if (
    s.infected &&
    !g.players.some((p) => p.id === s.infected!.target && p.alive)
  )
    delete s.infected;
  // FEAR-97: an invoked Prophet and their neighbor face death tonight. Each
  // is a night death attempt, resolved with the night's other deaths.
  if (s.prophecy && s.prophecy.night <= g.night) {
    for (const id of s.prophecy.players)
      if (g.players.some((p) => p.id === id && p.alive))
        enqueueDeath(g, id, 'the prophecy', { night: true, ready: false });
    delete s.prophecy;
  }
  if (isHof(g)) hofBeginNight(g);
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
  if (isHof(g)) (s.history ??= []).push(v);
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
