// The Jester wins alone, by dying at an execution: the game ends there.
import type { Game, Player } from '../types.ts';
import { hms } from '../rules/shared.ts';
import { setPhase } from '../engine/phase.ts';
import { jesterLabel } from '../winner.ts';

export const isJester = (p: { role?: string }) => p.role === 'jester';
/** The Jester an execution has killed, whom the rules let win. */
export const executedJester = (g: Game) =>
  g.players.find((p) => isJester(p) && !p.alive && p.executed);
/** Who wins as the Jester: the one executed, else the one in play. */
export const jesterOf = (g: Game) =>
  executedJester(g) ?? g.players.find(isJester);

/** Makes `p` the only winner. The goals other Travelers had met are kept
 * aside, for a Storyteller who corrects the winner. */
export function crownJester(g: Game, p: Player) {
  const s = hms(g);
  s.goalsMet ??= s.travelerWins ?? [];
  s.travelerWins = [p.id];
  g.winner = jesterLabel(p.name);
}

/** An execution has killed `p`, a Jester: the game ends at once. */
export function jesterExecuted(g: Game, p: Player, now: number) {
  hms(g).deathQueue = [];
  crownJester(g, p);
  setPhase(g, 'ended', now);
}
