// Starting a game at a table the server runs. The organizer asks; the
// server checks the lobby as it stands, deals on copies and hands the dealt
// game to automatic play. Until all of that has succeeded the lobby is
// untouched: no role, pick or message exists anywhere a seat could see it.
import { requireThat, tasks } from '../engine.ts';
import { ratedChoice } from '../rated.ts';
import { INTRODUCTIONS } from '../rules/waking.ts';
import type { Actor, Game } from '../types.ts';
import { DEAL_WEIGHTS, planDeal, type AskedSetup, type Deal } from './deal.ts';
import { enableAutomatic, type DirectorState } from './director.ts';
import { applyStep } from './effects.ts';
import { drawVigils } from './rite.ts';
import type { PolicySpec } from './score.ts';
import { automaticLobbyIssue, ORGANIZER_ONLY, organizes } from './table.ts';

export const DEAL_FAILED =
  'The AI Storyteller could not deal this table. Nothing was dealt. Start the game again.';
export const STARTED =
  'The AI Storyteller dealt every seat its character in private. The first night begins.';

// With every weight at zero all legal arrangements tie, and the secret
// alone picks one.
const UNSCORED = { connection: 0, coverage: 0 };

/** A new match secret: 32 random bytes, never sent to any client. */
export function matchSecret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

/**
 * Deals and starts the game in place and returns the state to keep beside
 * it. `seed` is this match's secret, made by the server for this start and
 * never taken from a request. Throws, leaving `g` exactly as it was, when
 * the asker is not the organizer, the lobby is not startable as it stands
 * now, or no deal passes the setup rules. `scored` is false while scored
 * choices are switched off: the arrangements are then told apart by the
 * secret alone and the game is played with neutral picks. `candidates`
 * replaces the secret's own arrangements; only a check of the last case
 * passes it. `ai` is given for an AI game only, never for a table people
 * sit at: the setup it asks for and the weights its Storyteller scores with.
 */
export function startAutomatic(
  g: Game,
  actor: Actor,
  seed: string,
  now: number,
  scored = true,
  candidates?: readonly Deal[],
  ai?: AskedSetup & { weights?: PolicySpec['weights'] },
): DirectorState {
  requireThat(organizes(g, actor), ORGANIZER_ONLY);
  const issue = automaticLobbyIssue(g);
  requireThat(!issue, issue);
  // The vigils come from the secret and the seats, before any role is
  // dealt, so no deal can move a seat from one vigil to another.
  const lobby = structuredClone(g);
  drawVigils(lobby, seed, now);
  const plan = planDeal(
    lobby,
    seed,
    now,
    scored ? DEAL_WEIGHTS : UNSCORED,
    candidates,
    ai,
  );
  requireThat(plan, DEAL_FAILED);
  const dealt = plan.dealt;
  // From its first moment the game says whether it is rated: nothing said at a
  // rated one may ever weigh in a clue (`mayInfluence`).
  dealt.ranked = ratedChoice(dealt);
  delete dealt.progression;
  const director = enableAutomatic(dealt, seed, scored, ai);
  // Evil meets as the first night falls, before anybody chooses.
  for (const { key } of tasks(dealt))
    if (INTRODUCTIONS.includes(key))
      applyStep(dealt, { kind: 'night-task', task: key, fields: {} }, now);
  for (const key of Object.keys(g))
    delete (g as unknown as Record<string, unknown>)[key];
  Object.assign(g, dealt);
  return director;
}
