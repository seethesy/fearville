// The declarations of Divine Celestials: the Polestar's shield and the Dying
// Star's supernova. Who may make one and whether it is true is in
// rules/claims.ts.
import { setPhase } from '../engine/phase.ts';
import { settleDeath } from '../engine/ruling.ts';
import type { ClaimRule } from '../engine/script.ts';
import { log, message, nameOf, person } from '../engine/shared.ts';
import { listed } from '../listed.ts';
import { NOTHING } from '../rules/claims.ts';
import { preventedBy } from '../rules/death.ts';
import { enqueueDeath } from '../rules/night.ts';
import { hms } from '../rules/shared.ts';
import type { Command, Game } from '../types.ts';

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

/** Fewer living players than this, and nobody can declare a supernova. */
const SUPERNOVA_LEAST = 5;
const SUPERNOVA = 'supernova';
/** "Wren and Silas die.", or whom of them something saves. */
const dying = (names: string[]) =>
  names.length > 1
    ? `${listed(names)} die.`
    : names.length
      ? `${names[0]} dies.`
      : NOTHING;

const supernova: ClaimRule = {
  action: 'dyingStar',
  what: 'supernova',
  does: 'Die together with a player you choose',
  says: (target) => `I die with ${target} in a supernova`,
  closed: (g) =>
    g.players.filter((q) => q.publicAlive && !q.departed).length <
    SUPERNOVA_LEAST
      ? 'You can’t do this with 4 or fewer living players.'
      : '',
  targets: (g, by) =>
    g.players.filter((q) => q.publicAlive && !q.departed && q.id !== by),
  lost: (target) => !target.alive,
  result(g, target, player) {
    const falls = (id: string) =>
      !preventedBy(g, {
        id: '',
        player: id,
        cause: SUPERNOVA,
        ready: true,
        night: false,
      });
    return dying([
      ...(!player || falls(player)
        ? [player ? nameOf(g, player) : '{who}']
        : []),
      ...(falls(target) ? [nameOf(g, target)] : []),
    ]);
  },
  works: explode,
};
/** Both deaths join the queue before either is settled, so they are one event:
 * the game is judged with both players gone. */
function explode(
  g: Game,
  { player, target }: { player: string; target: string },
  c: Command,
  now: number,
) {
  const both = [player, target].map((id) => person(g, id));
  const voted = g.ballots.map((b) => b.id);
  const [first] = both.map((p) =>
    enqueueDeath(g, p.id, SUPERNOVA, {
      ready: true,
      act: `${SUPERNOVA} ${player}`,
    }),
  );
  settleDeath(g, first, both[0], { ...c, outcome: undefined }, now);
  const dead = both.filter((p) => !p.alive);
  hms(g).supernova = { day: g.day, dead: dead.map((p) => p.id), voted };
  if (dead.some((p) => p.id === g.active?.target)) {
    // Nobody is left to vote on: the town may name somebody else.
    g.active = null;
    setPhase(g, 'nomination', now, g.timers.nomination);
  }
  const text = dying(dead.map((p) => p.name));
  message(g, 'all', text, now);
  return text;
}

export const celestialClaims = { polestar: shield, dyingstar: supernova };
