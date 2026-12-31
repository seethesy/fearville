// A Traveler wins by a goal of their own, beside whichever side wins. A goal
// that is met is kept in `travelerWins` and the game goes on; the end of the
// game names the Travelers who won.
import type { Game, Player } from '../types.ts';
import type { TravelerGoal } from '../engine/script.ts';
import { log, nameOf } from '../engine/shared.ts';
import { travelerSuffix, winningSide } from '../winner.ts';
import { hms, roleName, team } from './shared.ts';

/** Records that this Traveler met their goal, once. */
export function winTraveler(g: Game, p: Player, now: number, why: string) {
  const s = hms(g);
  s.travelerWins ??= [];
  if (s.travelerWins.includes(p.id)) return;
  s.travelerWins.push(p.id);
  log(g, `${p.name} (${roleName(p.role)}) meets their goal: ${why}.`, now);
}

/**
 * Every Traveler, and whether they win if the game ends as it stands: their
 * goal is met already, or the end itself meets it. `why` names that second
 * kind, for a script that has any; `alone` marks who can only win alone.
 */
export function travelerGoals(
  g: Game,
  why: (p: Player) => string | undefined = () => undefined,
  alone: (p: Player) => boolean = () => false,
): TravelerGoal[] {
  const s = hms(g);
  return g.players
    .filter((p) => team(p.role) === 'traveler')
    .map((p) => {
      const met = !!(s.goalsMet ?? s.travelerWins)?.includes(p.id);
      const reason = met ? undefined : why(p);
      return {
        id: p.id,
        name: p.name,
        role: roleName(p.role),
        won: met || !!reason,
        ...(reason && { why: reason }),
        ...(alone(p) && { alone: true as const }),
      };
    });
}

/**
 * Adds the Travelers to the team's result when the game ends, unless the
 * Storyteller has named the winning Travelers already or a Jester won alone.
 */
export function finishTravelers(
  g: Game,
  now: number,
  goals: readonly TravelerGoal[],
) {
  if (/Travelers?:/.test(g.winner) || winningSide(g.winner) === 'jester')
    return;
  if (!goals.length) return;
  for (const t of goals)
    if (t.why)
      winTraveler(
        g,
        g.players.find((p) => p.id === t.id)!,
        now,
        t.why,
      );
  g.winner += travelerSuffix(goals.filter((t) => t.won));
}

/** What the Storyteller reads while the game runs. */
export function travelerHints(g: Game) {
  const won = (g.hms?.travelerWins ?? []).map((id) => nameOf(g, id));
  return won.length
    ? [`Travelers who have met their goal: ${won.join(', ')}.`]
    : [];
}
