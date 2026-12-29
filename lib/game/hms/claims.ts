// The declaration of Divine Celestials: the Polestar's shield. Who may make
// one and whether it is true is in rules/claims.ts.
import type { ClaimRule } from '../engine/script.ts';
import { log, message, nameOf } from '../engine/shared.ts';
import { hms } from '../rules/shared.ts';

const shield: ClaimRule = {
  action: 'polestar',
  what: 'shield',
  does: 'Shield a player from execution today',
  says: (target) => `${target} can’t be executed today`,
  closed: (g) =>
    g.phase === 'dayReview' ? 'Declare before the day’s votes close.' : '',
  targets: (g, by) =>
    g.players.filter((q) => q.publicAlive && !q.departed && q.id !== by),
  lost: (target) => !target.alive,
  result: (g, target) => `${nameOf(g, target)} is not executed today.`,
  works(g, { player, target }, _c, now) {
    hms(g).polestar = { player, target, day: g.day };
    const text = `${nameOf(g, target)} is not executed today.`;
    message(g, 'all', text, now);
    log(g, text, now, true);
    return text;
  },
};

export const celestialClaims = { polestar: shield };
