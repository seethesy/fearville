// Horrors of Fearville roles that turn on votes and executions:
// the Succubus takes a player's votes, the Magistrate pardons the player
// about to be executed, and the Juror wins by voting players out. The Revenant's
// second kill reads g.execution (see targetCount in rules/shared.ts).
import {
  type Game,
  type Player,
  type Nomination,
  type Sway,
} from '../types.ts';
import {
  nameOf,
  log,
  message,
  tell,
  candidate,
  eligibleVoters,
  healthy,
} from '../engine/shared.ts';
import { answerPart, messageCard, playersPart } from '../message-card.ts';
import { ruledToday } from '../engine/ruling.ts';
import { hms, actsAs } from '../rules/shared.ts';
import { isHof, isDay, roleName, isWoken } from './shared.ts';
import { winTraveler } from './traveler.ts';
// ---------------------------------------------------------------- Succubus

// The Succubus's working visit for today, if any.
export function succubusToday(g: Game) {
  const sc = isHof(g) ? g.hms?.succubus : undefined;
  return sc && sc.day === g.day ? sc : undefined;
}
// Whose vote the Succubus's replaces on this nomination, and with what. If the
// Succubus didn't vote, couldn't vote or is the nominee, the target's vote
// doesn't count. Only eligible voters have a vote to replace, so a dead target
// with no ghost vote adds nothing; a dead target's replaced yes spends their
// ghost vote like any other yes. An answer still missing counts as no vote.
export function succubusSway(g: Game, b: Nomination): Sway | undefined {
  const sc = succubusToday(g);
  if (!sc || sc.target === b.target) return;
  if (
    b.voterState
      ? !Object.hasOwn(b.votes, sc.target)
      : !eligibleVoters(g).some((p) => p.id === sc.target)
  )
    return;
  return {
    player: sc.target,
    by: sc.player,
    own: b.votes[sc.target] ?? null,
    counts: sc.player === b.target ? null : (b.votes[sc.player] ?? null),
  };
}
// At the tally, the visited player's vote becomes a copy of the Succubus's.
// The target is never told; only the Storyteller's private log and the vote's
// `sway` record it. `corrected` is a voter whose vote the Storyteller just
// corrected: a correction to the target's vote stands.
export function succubusVote(
  g: Game,
  b: Nomination,
  at: number,
  corrected = '',
) {
  const sway = succubusSway(g, b);
  if (!sway) return;
  if (corrected === sway.player) {
    delete b.sway;
    return;
  }
  // A correction to another vote copies again; the player's own answer is
  // the one they gave before the first copy.
  const before = b.sway;
  if (before?.player === sway.player) sway.own = before.own;
  b.votes[sway.player] = sway.counts;
  b.sway = sway;
  const word = (v: boolean | null | undefined) =>
    v === true ? 'yes' : v === false ? 'no' : 'no vote';
  log(
    g,
    `Succubus: ${nameOf(g, sway.player)}’s vote on ${nameOf(g, b.target)} (${word(sway.own)}) counts as ${nameOf(g, sway.by)}’s (${word(sway.counts)}).`,
    at,
  );
}
// ---------------------------------------------------------------- Magistrate

// Whether a player can still pardon: the Magistrate's alive and once-per-game
// checks live here only.
// A dead Magistrate the Medium woke may pardon too.
export const canPardon = (g: Game, p: Player) =>
  actsAs(p) === 'magistrate' &&
  (p.alive || isWoken(g, p)) &&
  !p.departed &&
  !p.used;
// A working pardon today: nobody is executed for the rest of the day.
export const pardonedToday = (g: Game) =>
  isHof(g) && g.hms?.pardon?.day === g.day;
// A pardon declared but not yet ruled on holds the day's execution.
export const pardonPending = (g: Game) => isHof(g) && !!g.hms?.magistrate;
// The player about to be executed: today's ballot leader, once no ballot is
// open and nobody has been executed or pardoned.
export function aboutToBeExecuted(g: Game) {
  if (!isHof(g) || !isDay(g) || g.active || ruledToday(g)) return '';
  if (pardonedToday(g) || pardonPending(g)) return '';
  const target = candidate(g).target;
  if (
    g.director &&
    g.script === 'horrorsPlus' &&
    (g.phase !== 'dayReview' ||
      !g.deadline ||
      !g.players.some((p) => p.id === target && p.alive && !p.departed))
  )
    return '';
  return target;
}
// The public words of a pardon. An Amnesiac never names their role.
export const pardonWords = (p: Player, target: string) =>
  `${p.name}: “${p.curse === 'amnesiac' ? 'I' : 'I am the Magistrate and I'} pardon ${target}.”`;
// Rules on a pardon. A feared or Drunk Magistrate's pardon does nothing and
// the execution goes ahead; the ability is spent either way.
export function rulePardon(
  g: Game,
  p: Player,
  target: string,
  pardon: boolean,
  now: number,
) {
  const s = hms(g);
  p.used = true;
  delete s.magistrate;
  if (pardon) {
    s.pardon = { player: p.id, target, day: g.day };
    log(
      g,
      `${nameOf(g, target)} is pardoned and is not executed today. Nobody else is executed today.`,
      now,
      true,
    );
    message(
      g,
      'all',
      `${nameOf(g, target)} is pardoned. Nobody is executed today.`,
      now,
    );
    return `${nameOf(g, target)} is pardoned: nobody is executed today.`;
  }
  log(
    g,
    `The pardon of ${nameOf(g, target)} has no effect. The execution goes ahead.`,
    now,
    true,
  );
  message(g, 'all', `The pardon of ${nameOf(g, target)} has no effect.`, now);
  return 'No effect: the execution goes ahead.';
}
// Whether a Magistrate's pardon would work now.
export const pardonWorks = (p: Player | undefined) =>
  !!p && actsAs(p) === 'magistrate' && healthy(p);
// ---------------------------------------------------------------- Juror

// After an execution, each Juror who voted yes on the executed player's
// nomination counts it; two other players win the Juror's goal. The recorded
// vote counts (a dead Juror's ghost vote included), so a Juror whose vote the
// Succubus replaced counts the replaced vote. A tie or a pardon executes
// nobody, so it never counts.
export function jurorExecution(g: Game, v: Player, now: number) {
  const s = hms(g);
  const ballot = g.ballots.findLast((b) => b.target === v.id);
  if (!ballot) return;
  for (const q of g.players) {
    if (q.role !== 'juror' || q.id === v.id || ballot.votes[q.id] !== true)
      continue;
    const list = ((s.juror ??= {})[q.id] ??= []);
    if (list.includes(v.id)) continue;
    list.push(v.id);
    const count = `${Math.min(list.length, 2)} of 2`;
    tell(
      g,
      q.id,
      `${v.name} was executed after you voted yes (${count}).`,
      messageCard('Executed after you voted yes', [
        playersPart([v]),
        answerPart(count),
      ]),
      now,
    );
    if (list.length >= 2)
      winTraveler(
        g,
        q,
        now,
        `voted yes on the executions of ${list
          .slice(0, 2)
          .map((id) => nameOf(g, id))
          .join(' and ')}`,
      );
  }
}
// Death-form note: whether this execution would count for a Juror.
export function jurorNotes(g: Game, v: Player) {
  const ballot = g.ballots.findLast((b) => b.target === v.id);
  return g.players
    .filter(
      (q) =>
        q.role === 'juror' && q.id !== v.id && ballot?.votes[q.id] === true,
    )
    .map((q) => {
      const n = (g.hms?.juror?.[q.id]?.length ?? 0) + 1;
      return `${q.name} (${roleName(q.role)}) voted yes: this is their execution ${Math.min(n, 2)} of 2${n >= 2 ? ', so they win' : ''}.`;
    });
}
