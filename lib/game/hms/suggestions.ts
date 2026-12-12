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
import { type Game, type NightChoice } from '../types.ts';
import { nameOf } from '../engine.ts';
import {
  hms,
  team,
  type Task,
  actorOf,
  evilDistance,
  roleName,
  ST,
  livingNeighbors,
  seatNeighbors,
  astrologistOptions,
  stargazerVisitors,
  readsVillager,
  registersEvil,
} from './shared.ts';
export function suggestions(g: Game, t: Task, choice?: NightChoice | null) {
  const s = hms(g);
  const p = actorOf(g, t.player);
  const target = g.players.find((q) => q.id === choice?.target);
  switch (t.role) {
    // FEAR-91: the answer for the visited player.
    case 'quasar':
      return target
        ? readsVillager(g, target)
          ? 'Villager'
          : 'not a Villager'
        : '';
    case 'oracle':
      return target ? (registersEvil(g, target) ? 'Evil' : 'Good') : '';
    case 'halo':
      return target
        ? String(
            livingNeighbors(g, target).filter((q) => registersEvil(g, q))
              .length,
          )
        : '';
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
      const visitors = s.visits.filter(
        (v) => v.to === p.id && v.from !== p.id && !v.hidden,
      );
      const names = [
        ...new Set(
          visitors.map((v) =>
            v.from === ST ? 'an unseen visitor' : nameOf(g, v.from),
          ),
        ),
      ];
      // FEAR-97: the adjacent seats, each counted once; hidden visits
      // don't count.
      const near = seatNeighbors(g, p);
      const out = near.filter((n) =>
        s.visits.some((v) => v.from === n.id && v.to !== n.id && !v.hidden),
      ).length;
      return `Visited by: ${names.join(', ') || 'nobody'}. Neighbors who visited someone: ${out}.`;
    }
  }
  return '';
}
// FEAR-89: the first in-play Villager role the Astrologist hasn't seen.
export function astrologistSuggestion(g: Game, t: Task) {
  return astrologistOptions(g, actorOf(g, t.player))[0] ?? '';
}
