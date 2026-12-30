// The Aurora: their execution tells everyone how many Evil players voted for
// it. It names them as the Aurora, the one announcement that ever does.
import { candidate, healthy, log } from '../engine/shared.ts';
import { roleNow } from '../rules/identity.ts';
import { clean, hms, registersEvil } from '../rules/shared.ts';
import type { Command, DeathItem, Game, Player } from '../types.ts';

/**
 * What a death sets off: nothing, their ability, or an ability that fails
 * because they are impaired, or have the role only as a Fractured player's
 * other one. It works at every execution, a later one after a revival too.
 */
export function auroraDeath(
  g: Game,
  v: Player,
  d: DeathItem,
): '' | 'works' | 'fails' {
  if (roleNow(g, v) !== 'aurora' || d.cause !== 'execution') return '';
  return v.role === 'aurora' && healthy(v) ? 'works' : 'fails';
}

/** Who said yes in the vote that put them on the block. Nobody did when they
 * are executed without one. */
function yesVoters(g: Game, v: Player): Player[] {
  if (candidate(g).target !== v.id) return [];
  const { votes, invalid } = g.ballots.findLast((b) => b.target === v.id)!;
  return g.players.filter(
    (p) => votes[p.id] === true && !invalid?.includes(p.id),
  );
}
/** How many said yes, and how many of those are Evil to an ability. */
export function auroraCount(g: Game, v: Player) {
  const yes = yesVoters(g, v);
  return {
    yes: yes.length,
    evil: yes.filter((p) => registersEvil(g, p)).length,
  };
}

/** The death form's number, which an impaired Aurora's Storyteller picks. */
export const AURORA_FIELD = 'auroraVotes';
/** Why their death can't be settled yet, or ''. A vote nobody said yes to
 * leaves nothing to pick. */
export function missingNumber(g: Game, v: Player, d: DeathItem, c: Command) {
  const { yes } = auroraCount(g, v);
  if (auroraDeath(g, v, d) !== 'fails' || !yes) return '';
  const picked = clean(c[AURORA_FIELD]);
  return /^\d+$/.test(picked) && Number(picked) <= yes
    ? ''
    : 'Choose how many Evil players the Aurora’s number shows.';
}

/** Tells everyone, the moment they are dead. */
export function auroraDied(
  g: Game,
  v: Player,
  d: DeathItem,
  c: Command,
  now: number,
) {
  const how = auroraDeath(g, v, d);
  if (!how) return;
  const { yes, evil } = auroraCount(g, v);
  const told = how === 'works' ? evil : yes && Number(clean(c[AURORA_FIELD]));
  hms(g).aurora = { player: v.id, day: g.day, evil: told };
  log(g, auroraLine(v.name, told), now, true);
  if (how === 'fails')
    log(
      g,
      `The Aurora is impaired: the Storyteller’s number is ${told}, and ${evil} Evil players voted for them.`,
      now,
    );
}
const auroraLine = (name: string, evil: number) =>
  `The Aurora lights up the sky: ${evil} Evil player${evil === 1 ? '' : 's'} voted for ${name}.`;

/** What everyone reads beside today's execution until the next dawn, or ''. */
export function auroraNews(g: Game): string {
  const shown = g.hms?.aurora;
  const v = g.players.find((p) => p.id === shown?.player);
  return shown?.day === g.day && v ? auroraLine(v.name, shown.evil) : '';
}
