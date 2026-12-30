// A Divine Celestials table dealt while the script still had the roles it no
// longer deals. Such a table keeps loading and playing, so tests can start one
// although the setup rules refuse those roles now.
import {
  HMS_LEFT_ROLES,
  HMS_RETIRED_ROLES,
  HMS_ROLES,
  type Game,
} from '../lib/game/types.ts';

const LEFT = new Set(HMS_LEFT_ROLES.map((r) => r.id));

/** Runs `start` with the left roles on the roster when a seat holds one, and
 * leaves the game as it was saved then: without its number at the start. */
export function startFormer(g: Game, start: () => void) {
  if (
    !g.players.some((p) =>
      [p.role, p.shown, p.fractured].some((id) => id && LEFT.has(id)),
    )
  )
    return start();
  const now = HMS_ROLES.length;
  HMS_ROLES.push(...HMS_LEFT_ROLES);
  const retired = HMS_RETIRED_ROLES.splice(0);
  HMS_RETIRED_ROLES.push(...retired.filter((r) => !LEFT.has(r.id)));
  // The Quasar was a Standard role then.
  const quasar = HMS_ROLES.find((r) => r.id === 'quasar')!;
  const { plus } = quasar;
  delete quasar.plus;
  try {
    start();
  } finally {
    HMS_ROLES.length = now;
    quasar.plus = plus;
    HMS_RETIRED_ROLES.splice(0, Infinity, ...retired);
  }
  delete g.hms?.startPlayers;
}
