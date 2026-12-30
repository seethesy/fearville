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
import { type Game, type NightChoice, type Player } from '../types.ts';
import { nameOf } from '../engine/shared.ts';
import {
  hms,
  team,
  type Task,
  actorOf,
  evilDistance,
  roleName,
  ST,
  duskNeighbors,
  astrologistOptions,
  stargazerVisitors,
  readsVillager,
  registersEvil,
} from '../rules/shared.ts';
/** The Halo's count: the living neighbors of the player visited, and which of
 * them are Evil. */
export function haloReport(g: Game, target: Player) {
  const near = duskNeighbors(g, target);
  return { near, evil: near.filter((q) => registersEvil(g, q)) };
}
/** Who visited the Insomniac tonight, their living neighbors, and which of
 * those went out. Hidden visits don't count. */
export function insomniacReport(g: Game, p: Player) {
  const { visits } = hms(g);
  const near = duskNeighbors(g, p);
  return {
    visitors: [
      ...new Set(
        visits
          .filter((v) => v.to === p.id && v.from !== p.id && !v.hidden)
          .map((v) => v.from),
      ),
    ],
    near,
    out: near.filter((n) =>
      visits.some((v) => v.from === n.id && v.to !== n.id && !v.hidden),
    ),
  };
}
export function suggestions(g: Game, t: Task, choice?: NightChoice | null) {
  const p = actorOf(g, t.player);
  const target = g.players.find((q) => q.id === choice?.target);
  switch (t.role) {
    // The answer for the visited player.
    case 'quasar':
      return target
        ? readsVillager(g, target)
          ? 'Villager'
          : 'not a Villager'
        : '';
    case 'oracle':
      return target ? (registersEvil(g, target) ? 'Evil' : 'Good') : '';
    case 'halo':
      return target ? String(haloReport(g, target).evil.length) : '';
    case 'comet':
      return target ? (registersEvil(g, target) ? 'Evil' : 'not Evil') : '';
    case 'astronaut': {
      const d = evilDistance(g, p);
      return d === Infinity ? 'none' : String(d);
    }
    case 'prophet':
      return (
        g.players
          .filter((q) => ['minion', 'demon'].includes(team(q.role)))
          .map((q) => roleName(q.role))
          .join(', ') || 'none'
      );
    case 'stargazer': {
      const names = stargazerVisitors(g, p);
      return names === null ? 'none' : names.join(', ') || 'nobody';
    }
    case 'insomniac': {
      const { visitors, out } = insomniacReport(g, p);
      const names = visitors.map((id) =>
        id === ST ? 'an unseen visitor' : nameOf(g, id),
      );
      return `Visited by: ${names.join(', ') || 'nobody'}. Living neighbors who visited someone: ${out.length}.`;
    }
  }
  return '';
}
// The first in-play Villager role the Astrologist hasn't seen.
export function astrologistSuggestion(g: Game, t: Task) {
  return astrologistOptions(g, actorOf(g, t.player))[0] ?? '';
}
