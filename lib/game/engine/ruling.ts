import { rulesFor } from './script.ts';
import type { Command, DeathItem, Game, Player } from '../types.ts';
import { fateweaverFor, preventedBy, resolveDeath } from '../rules/death.ts';
import { deathControl } from '../rules/death-fields.ts';
import {
  enqueueDeath,
  pendingDeath,
  requireNoPendingDeath,
} from '../rules/night.ts';
import { hms, polestarShielded } from '../rules/shared.ts';
import {
  candidate,
  clean,
  enforce,
  log,
  nameOf,
  person,
  requireThat,
} from './shared.ts';
// The end of a day at a Storyteller's table: whom the votes would execute,
// and the Storyteller's ruling, one execution or none. A table the server
// runs has no ruling: `finishDay` executes the leader there.

/** Why the votes execute nobody. '' when they name somebody. */
export type NoLeader = '' | 'none' | 'tied' | 'pardoned' | 'shielded' | 'dead';

/**
 * Whom today's votes execute: the one player with the most, among those with
 * enough. Nobody once a pardon worked, while the Polestar shields that
 * player, or when they have died since: it never passes to a runner-up.
 * `about` is the player a reason is about.
 */
export function dayLeader(g: Game): {
  leader: string;
  why: NoLeader;
  about: string;
} {
  const top = candidate(g);
  const nobody = (why: NoLeader, about = '') => ({ leader: '', why, about });
  if (rulesFor(g).pardoned?.(g))
    return nobody('pardoned', g.hms?.pardon?.target);
  if (top.tied) return nobody('tied');
  if (!top.target) return nobody('none');
  if (top.target === polestarShielded(g)) return nobody('shielded', top.target);
  if (!g.players.some((p) => p.id === top.target && p.alive))
    return nobody('dead', top.target);
  return { leader: top.target, why: '', about: top.target };
}
/** The Storyteller has said that today has no execution. */
export const noExecutionToday = (g: Game) =>
  !!g.noExecution && g.noExecution.day === g.day;
/** What was decided about today's execution, '' while nothing is. */
export const ruledToday = (g: Game): '' | 'execution' | 'none' =>
  g.execution ? 'execution' : noExecutionToday(g) ? 'none' : '';

function requireOpenRuling(g: Game) {
  requireThat(
    g.phase === 'dayReview' && !ruledToday(g),
    'Execution is decided once, in the day review.',
  );
  requireNoPendingDeath(g);
}
/**
 * Executes a player. With `resolve`, their death is settled in the same step
 * with the picks that came with it, so one Undo takes the whole ruling back;
 * without it the death waits to be resolved.
 */
export function executePlayer(g: Game, c: Command, now: number): string {
  requireOpenRuling(g);
  requireThat(
    !rulesFor(g).pardonPending?.(g),
    'Resolve the Magistrate’s pardon before executing.',
  );
  enforce(
    !rulesFor(g).pardoned?.(g),
    'The Magistrate pardoned today’s execution: nobody is executed today.',
    c,
  );
  const p = person(g, clean(c.target));
  requireThat(p.alive, 'Choose a living player.');
  // The Polestar's player can't be executed today, and if they
  // lead the vote nobody is.
  const shielded = polestarShielded(g);
  enforce(
    !shielded || (shielded !== p.id && candidate(g).target !== shielded),
    `The Polestar shielded ${nameOf(g, shielded)} today: ${shielded === p.id ? 'they can’t be executed' : 'they lead the vote, so nobody is executed'}.`,
    c,
  );
  const voted = dayLeader(g).leader === p.id;
  g.execution = p.id;
  const death = enqueueDeath(g, p.id, 'execution');
  log(g, `${p.name} is executed.`, now, true);
  if (c.resolve !== true) return `Execute ${p.name}. Resolve the death now.`;
  return [
    `Execute ${p.name}.`,
    ...(voted ? [] : ['The votes did not decide it.']),
    ...settle(g, death, p, c, now),
  ].join(' ');
}
/**
 * Resolves the executed player's death, then every death that follows from
 * it and asks for nothing. One that needs a pick of its own waits for it.
 */
function settle(
  g: Game,
  death: DeathItem,
  victim: Player,
  c: Command,
  now: number,
): string[] {
  if (!preventedBy(g, death)) {
    const guardian = rulesFor(g).guardian?.(g, victim);
    requireThat(
      !guardian || typeof c.guardian === 'boolean',
      `Choose who dies: ${victim.name} or their Guardian ${guardian?.name}.`,
    );
    const weaver = fateweaverFor(g, victim);
    requireThat(
      !weaver || typeof c.fateweaver === 'string',
      `Choose whether ${weaver?.name}, the Fateweaver, moves this death.`,
    );
  }
  const told = [resolveDeath(g, { ...c, death: death.id }, now)];
  for (
    let next = pendingDeath(g);
    next && !asksForPicks(g, next);
    next = pendingDeath(g)
  )
    told.push(resolveDeath(g, { action: 'resolveDeath', death: next.id }, now));
  return told;
}
/** Whether a waiting death has anything for the Storyteller to choose. */
function asksForPicks(g: Game, d: DeathItem) {
  if (preventedBy(g, d)) return false;
  const dying = new Set(hms(g).deathQueue.map((q) => 'link_' + q.player));
  const options = g.players.map((p) => ({ value: p.id, label: p.name }));
  return deathControl(g, options)!.fields.some(
    (f) => !['death', 'outcome'].includes(f.key) && !dying.has(f.key),
  );
}
/** The day ends with nobody executed. The table is told that and no more:
 * only the Storyteller, and the recap, know whom they spared. */
export function noExecution(g: Game, now: number): string {
  requireOpenRuling(g);
  requireThat(
    !rulesFor(g).pardonPending?.(g),
    'Resolve the Magistrate’s pardon before confirming the day outcome.',
  );
  const { leader } = dayLeader(g);
  g.noExecution = { day: g.day, ...(leader && { spared: leader }) };
  log(g, 'No one was executed today.', now, true);
  return leader
    ? `No execution. The Storyteller spared ${nameOf(g, leader)}, who had enough votes.`
    : 'No execution.';
}
/**
 * The day at a Storyteller's table can end: the ruling is made, or the votes
 * execute nobody, which is then said for them.
 */
export function settleDay(g: Game, now: number) {
  if (ruledToday(g)) return;
  const { leader } = dayLeader(g);
  requireThat(
    !leader,
    `Execute ${nameOf(g, leader)} or choose “No execution” first.`,
  );
  noExecution(g, now);
}
