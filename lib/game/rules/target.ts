// The Executioner's target while a game runs. A target who is executed wins
// the Executioner the game. One who dies any other way, or leaves the table,
// is replaced by the Storyteller, however often it happens, and no morning
// opens before the pick is made.
import type { Command, Field, Game, Player } from '../types.ts';
import { log, nameOf, person, requireThat, tell } from '../engine/shared.ts';
import { checkPick } from '../eligibility.ts';
import { messageCard, playersPart, seated, words } from '../message-card.ts';
import { chargeVerdict } from './picks.ts';
import { clean, hms } from './shared.ts';

/** Tells an Executioner who their target is: the first one or a new one. */
export function tellTarget(g: Game, p: Player, now: number, title: string) {
  tell(
    g,
    p.id,
    `Your target is ${nameOf(g, p.charge!)}. You win if your target is executed.`,
    messageCard(title, [
      playersPart(seated(g, p.charge!)),
      words('You win if your target is executed.'),
    ]),
    now,
  );
}

const atTable = (q: Player | undefined) => !!q?.alive && !q.departed;
/** Who may be an Executioner's new target. */
export const newTargets = (g: Game, p: Player) =>
  g.players.filter((q) => atTable(q) && !chargeVerdict(p, q));

/**
 * Someone died, though not by execution, or left the table: every Executioner
 * whose target they were is owed a new one. A target lost before this rule
 * applied was never noted, so it asks for nothing.
 */
export function loseTarget(g: Game, id: string) {
  for (const p of g.players)
    if (p.role === 'executioner' && p.charge === id) {
      const owed = (hms(g).targetsOwed ??= []);
      if (!owed.includes(p.id)) owed.push(p.id);
    }
}

/**
 * The living Executioners who wait for a new target. One who has won, whose
 * target is alive again or for whom nobody can be picked waits for nothing.
 */
export const awaitingTarget = (g: Game) =>
  g.players.filter(
    (p) =>
      g.hms?.targetsOwed?.includes(p.id) &&
      p.role === 'executioner' &&
      atTable(p) &&
      !atTable(g.players.find((q) => q.id === p.charge)) &&
      !(g.hms.goalsMet ?? g.hms.travelerWins)?.includes(p.id) &&
      newTargets(g, p).length > 0,
  );
/** How an Executioner lost their target, in the Storyteller's words. */
export const lostHow = (g: Game, p: Player) =>
  g.players.find((q) => q.id === p.charge)?.alive === false
    ? 'died'
    : 'left the table';
/** What the next morning waits for, or '' when it waits for no target. */
export function missingTarget(g: Game) {
  const [p] = awaitingTarget(g);
  return p ? `Choose a new target for ${p.name} (Executioner) first.` : '';
}

/** The one pick a new target asks for: nothing is filled in. */
export const targetField = (g: Game, p: Player, value = ''): Field => ({
  key: 'target',
  label: `Who is ${p.name}’s new target?`,
  type: 'select',
  options: newTargets(g, p)
    .sort((a, b) => a.seat - b.seat)
    .map((q) => ({ value: q.id, label: q.name })),
  value,
  required: true,
});

/** Gives an Executioner who waits for one a new target. */
export function giveTarget(g: Game, c: Command, now: number): string {
  const p = person(g, c.player);
  requireThat(
    awaitingTarget(g).includes(p),
    `${p.name} is not waiting for a new target.`,
  );
  const target = person(g, c.target);
  requireThat(atTable(target), 'Choose a living player.');
  checkPick(chargeVerdict(p, target), c);
  p.charge = target.id;
  tellTarget(g, p, now, 'Your new target');
  log(g, `${p.name} (Executioner) has a new target: ${target.name}.`, now);
  return `${p.name}’s new target is ${target.name}. They are told privately.`;
}

/** A target set by hand on a seat: the rules that no override lifts. */
export function checkTarget(g: Game, p: Player, id: string) {
  if (p.role !== 'executioner' || !id || id === p.charge) return;
  const target = person(g, clean(id));
  const verdict = chargeVerdict(p, target);
  requireThat(!verdict || verdict.soft, verdict?.reason ?? '');
  requireThat(atTable(target), 'An Executioner’s target is a living player.');
}
