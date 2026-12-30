// The Solar Eclipse: whom it visits at night is feared from the visit until
// they die, in the next Discovery at the Storyteller's word or as it ends.
import { asksForPicks, settleDeath } from '../engine/ruling.ts';
import type { ResolveAbilityContext } from '../engine/script.ts';
import { healthy, log, person } from '../engine/shared.ts';
import { playersPart } from '../message-card.ts';
import { enqueueDeath, requireNoPendingDeath } from '../rules/night.ts';
import { clean, fearUntilDawn, hms } from '../rules/shared.ts';
import type { Command, Game, Player } from '../types.ts';

export function resolveSolarEclipse(
  g: Game,
  { s, fine, send, H, told }: ResolveAbilityContext,
): string {
  if (fine) {
    (s.eclipsed ??= []).push({ player: H[0].id, night: g.night });
    // Longer than they have to live: the death takes it away.
    fearUntilDawn(g, H[0], g.night + 1);
  }
  send(`You darken the sun over ${told[0].name}.`, [
    playersPart([told[0]], 'You darken the sun over'),
  ]);
  return fine
    ? `${H[0].name} is feared until they die in tomorrow’s Discovery.`
    : `Solar Eclipse chose ${H[0].name}. Impaired: no fear and no death.`;
}

/** Who dies today, during Discovery. The Storyteller's to know. */
export const eclipsedToday = (g: Game): Player[] =>
  g.phase === 'discovery'
    ? g.players.filter(
        (p) => p.alive && visitsTo(g, p).some((e) => e.night === g.night),
      )
    : [];
const visitsTo = (g: Game, p: Player) =>
  (g.hms?.eclipsed ?? []).filter((e) => e.player === p.id);

/** Everybody's fear, but for what those visits left on this player, and
 * whether they are still feared then on night `from`. */
function withoutVisits(g: Game, p: Player, from: number) {
  const fears = [...(g.hms?.fearUntilDawn ?? [])];
  for (const { night } of visitsTo(g, p)) {
    const at = fears.findIndex(
      (e) => e.player === p.id && e.night === night + 1,
    );
    if (at >= 0) fears.splice(at, 1);
  }
  const feared =
    (!!p.poisonUntil && p.poisonUntil > g.night) ||
    fears.some((e) => e.player === p.id && e.night >= from);
  return { fears, feared };
}
/** The visits are over. Their fear was for this death; any other the player
 * carries goes on. */
function calm(g: Game, p: Player) {
  const s = hms(g);
  const { fears, feared } = withoutVisits(g, p, g.night + 1);
  if (fears.length) s.fearUntilDawn = fears;
  else delete s.fearUntilDawn;
  p.poisoned = feared;
  s.eclipsed = s.eclipsed?.filter((e) => e.player !== p.id);
  if (!s.eclipsed?.length) delete s.eclipsed;
}
/** Whether nothing impairs them but the Solar Eclipse, whose fear never stops
 * what its own kill sets off. */
export function wellButEclipsed(g: Game, p: Player) {
  if (!visitsTo(g, p).length) return healthy(p);
  return healthy({ ...p, poisoned: withoutVisits(g, p, g.night).feared });
}

/** One who died in the night dies of nothing more, and fears nothing. */
export function forgetEclipsed(g: Game) {
  for (const p of g.players) if (!p.alive && visitsTo(g, p).length) calm(g, p);
}

/** The death the Solar Eclipse left for today. The town hears who died. One
 * that leaves the Storyteller something to pick waits for that. */
export function eclipseFalls(g: Game, c: Command, now: number): string {
  const due = eclipsedToday(g);
  const v = due.find((p) => p.id === clean(c.player)) ?? due[0];
  if (!v) return '';
  requireNoPendingDeath(g);
  const { night } = visitsTo(g, v)[0];
  log(g, `${v.name} was visited by the Solar Eclipse on Night ${night}.`, now);
  const death = enqueueDeath(g, v.id, 'Solar Eclipse', {
    ready: true,
    quiet: true,
  });
  if (asksForPicks(g, death)) {
    calm(g, v);
    return `${v.name} dies of the Solar Eclipse. Resolve the death now.`;
  }
  const told = settleDeath(g, death, v, c, now);
  calm(g, person(g, v.id));
  return told.join(' ');
}
