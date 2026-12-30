import { rulesFor } from '../engine/script.ts';
import type { Game } from '../types.ts';
import { requireThat } from '../engine/shared.ts';
import { hms, team, fearedToDawn, forgetClaims } from './shared.ts';

/** The morning's changes. Returns what else the town is told with the deaths.
 * After a night nobody `played`, what the last night left stays as it was. */
export function hmsDawn(g: Game, now: number, played = true) {
  const s = hms(g);
  requireThat(!s.deathQueue.length, 'Resolve every queued death before dawn.');
  // What was true of the night, for questions asked on the next one.
  if (played)
    s.lastNight = {
      feared: g.players
        .filter((p) => team(p.role) === 'townsfolk' && (p.poisoned || p.feared))
        .map((p) => p.id),
      visits: s.visits,
      dead: s.nightStartDead,
    };
  for (const { kind, player } of s.dawnChanges)
    if (kind === 'revive' && !s.revived?.includes(player))
      (s.revived ??= []).push(player);
  // The role a Fractured player was given lasts through the day.
  if (played) {
    delete s.dayRoles;
    delete s.lateStart;
  }
  forgetClaims(g);
  for (const p of g.players)
    if (p.fracturedTonight) (s.dayRoles ??= {})[p.id] = p.fracturedTonight;
  const news = rulesFor(g).dawn?.(g, now);
  // Fear that lasts until this dawn ends now.
  const ending = (s.fearUntilDawn ?? []).filter((e) => e.night <= g.night);
  s.fearUntilDawn = (s.fearUntilDawn ?? []).filter((e) => e.night > g.night);
  if (!s.fearUntilDawn.length) delete s.fearUntilDawn;
  for (const e of ending) {
    const q = g.players.find((x) => x.id === e.player);
    if (q)
      q.poisoned =
        (!!q.poisonUntil && q.poisonUntil > g.night) ||
        fearedToDawn(g, q, g.night + 1);
  }
  // A Fractured player's role for tonight ends at dawn (both scripts).
  for (const p of g.players) delete p.fracturedTonight;
  return news;
}
export function hmsWinHints(g: Game) {
  const alive = g.players.filter((p) => p.alive);
  const travelers = rulesFor(g).winHints?.(g) ?? [];
  const horror = alive.some((p) => team(p.role) === 'demon');
  const hints: string[] = [];
  if (!horror) hints.push('No living Horror: good wins.');
  if (alive.length <= 2 && horror)
    hints.push('Two or fewer living players with a living Horror: evil wins.');
  return [...hints, ...travelers];
}
