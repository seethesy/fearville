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
import { ALLEGIANCES } from '../comet.ts';
import { nameOf } from '../engine/shared.ts';
import { checkedAlignment } from '../rules/identity.ts';
import {
  hms,
  type Task,
  actorOf,
  evilDistance,
  ST,
  duskNeighbors,
  astrologistOptions,
  stargazerVisitors,
  registersEvil,
} from '../rules/shared.ts';
/** The Halo's count: the living neighbors of the player visited, and which of
 * them are Evil. */
export function haloReport(g: Game, target: Player) {
  const near = duskNeighbors(g, target);
  return { near, evil: near.filter((q) => registersEvil(g, q)) };
}
/** What the Comet finds out: a Sinful Villager is Evil, a Traveler Neutral. */
const allegianceOf = (g: Game, target: Player) =>
  ALLEGIANCES.find((a) => a.toLowerCase() === checkedAlignment(g, target))!;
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
    case 'halo':
      return target ? String(haloReport(g, target).evil.length) : '';
    case 'comet':
      return target ? allegianceOf(g, target) : '';
    case 'astronaut': {
      const d = evilDistance(g, p);
      return d === Infinity ? 'none' : String(d);
    }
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
