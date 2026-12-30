// The Solar Eclipse: whom it visits at night is feared from the visit until
// they die, in the next Discovery at the Storyteller's word or as it ends.
import { settleDeath } from '../engine/ruling.ts';
import type { ResolveAbilityContext } from '../engine/script.ts';
import { log, person } from '../engine/shared.ts';
import { playersPart } from '../message-card.ts';
import { enqueueDeath, requireNoPendingDeath } from '../rules/night.ts';
import { fearUntilDawn, fearedToDawn, hms } from '../rules/shared.ts';
import type { Command, Game, Player } from '../types.ts';

export function resolveSolarEclipse(
  g: Game,
  { s, fine, send, H, told }: ResolveAbilityContext,
): string {
  if (fine) {
    s.eclipsed = { player: H[0].id, night: g.night };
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

/** The player who dies today, during Discovery. The Storyteller's to know. */
export function eclipsedToday(g: Game): Player | undefined {
  const e = g.hms?.eclipsed;
  if (g.phase !== 'discovery' || e?.night !== g.night) return;
  return g.players.find((p) => p.id === e.player && p.alive);
}

/** Their fear was for this death. Any other they carry goes on. */
function calm(g: Game, p: Player, night: number) {
  const s = hms(g);
  const at = (s.fearUntilDawn ?? []).findIndex(
    (e) => e.player === p.id && e.night === night + 1,
  );
  if (at >= 0) s.fearUntilDawn!.splice(at, 1);
  if (!s.fearUntilDawn?.length) delete s.fearUntilDawn;
  p.poisoned =
    (!!p.poisonUntil && p.poisonUntil > g.night) ||
    fearedToDawn(g, p, g.night + 1);
}

/** One who died in the night dies of nothing more, and fears nothing. */
export function forgetEclipsed(g: Game) {
  const e = g.hms?.eclipsed;
  const p = e && person(g, e.player);
  if (!p || p.alive) return;
  calm(g, p, e.night);
  delete g.hms!.eclipsed;
}

/** The death the Solar Eclipse left for today. The town hears who died. */
export function eclipseFalls(g: Game, c: Command, now: number): string {
  const v = eclipsedToday(g);
  if (!v) return '';
  requireNoPendingDeath(g);
  const { night } = hms(g).eclipsed!;
  delete hms(g).eclipsed;
  log(g, `${v.name} was visited by the Solar Eclipse on Night ${night}.`, now);
  const death = enqueueDeath(g, v.id, 'Solar Eclipse', {
    ready: true,
    quiet: true,
  });
  const told = settleDeath(g, death, v, c, now);
  calm(g, person(g, v.id), night);
  return told.join(' ');
}
