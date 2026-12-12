// Divine Celestials rules. Uses the shared queued night engine.
//
// Order of operations for any death (see resolveDeath):
//   1. Targeting: Dazed and Nightmare redirects are applied when the
//      ability resolves, so a queued death already names the final target.
//   2. Prevention: Extra Life, then the Celestial (day only).
//   3. Fateweaver: may move a remaining death once; the new target is queued
//      again and passes through prevention again.
//   4. Death, then triggers: Constellation link, Zealot, Priest self-revival,
//      Celestial execution, Nightmare execution, Moonshiner.
import { HMS_ROLES, type Game, type NightChoice } from '../types.ts';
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
} from './shared.ts';
export function suggestions(g: Game, t: Task, _choice?: NightChoice | null) {
  const s = hms(g);
  const p = actorOf(g, t.player);
  switch (t.role) {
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
    case 'insomniac': {
      const visitors = s.visits.filter((v) => v.to === p.id && v.from !== p.id);
      const names = [
        ...new Set(
          visitors.map((v) =>
            v.from === ST ? 'an unseen visitor' : nameOf(g, v.from),
          ),
        ),
      ];
      const near = livingNeighbors(g, p);
      const out = near.filter((n) =>
        s.visits.some((v) => v.from === n.id && v.to !== n.id),
      ).length;
      return `Visited by: ${names.join(', ') || 'nobody'}. Neighbors who visited someone: ${out}.`;
    }
  }
  return '';
}
export function astrologistSuggestion(g: Game, ids: string[]) {
  const inPlay = new Set(g.players.map((p) => p.role));
  const owner = g.players.find((p) => ids.includes(p.id));
  const others = HMS_ROLES.filter((r) => !inPlay.has(r.id)).map((r) => r.id);
  return [owner?.role ?? '', others[0] ?? '', others[1] ?? ''];
}
