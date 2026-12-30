import { rulesFor } from './script.ts';
import {
  uuid,
  phaseName,
  type Game,
  type Actor,
  type Command,
  type Phase,
} from '../types.ts';
import { hmsAction } from '../rules/actions.ts';
import { pendingDeath, requireNoPendingDeath } from '../rules/night.ts';
import { dropClaims } from '../rules/claims.ts';
import { takeNextRoles } from '../rules/curses.ts';
import { missingForNight } from '../rules/nightfall.ts';
import { polestarShielded, requireNoWaitingClaim } from '../rules/shared.ts';
import { requireThat, person, enforce, nameOf, log } from './shared.ts';
import { setPhase, automaticWinner, beginNight } from './lifecycle.ts';
import { finishVotingIfReady, candidate, voteThreshold } from './voting.ts';
import { noExecution, settleDay } from './ruling.ts';
import { announceWinner } from './ending.ts';
import { endDiscovery } from './phases.ts';
import { winnerSentence } from '../winner.ts';
import { NIGHT_SKIPPED } from '../dawn-news.ts';
const nightBegun = (g: Game) =>
  g.phase === 'night' ? 'Begin the next night.' : NIGHT_SKIPPED;
/**
 * Ends the day. At a Storyteller's table it begins the next night, once they
 * have ruled on the execution; it never ends the game, which is theirs to
 * announce. A table the server runs executes the leader here: an execution
 * that queues a death returns for that death to be resolved first, and called
 * again it checks for a winner and otherwise begins the next night.
 */
export function finishDay(
  g: Game,
  now: number,
  c: Command = { action: 'finishDay' },
): string {
  requireThat(g.phase === 'dayReview', 'Wait for the execution review.');

  requireNoPendingDeath(g);
  requireNoWaitingClaim(g);
  if (!g.director) {
    settleDay(g, now);
    takeNextRoles(g, c);
    const missing = missingForNight(g);
    requireThat(!missing, missing);
    beginNight(g, now);
    return nightBegun(g);
  }
  // A Magistrate's pardon stops every execution today; so does
  // the Sunlight's shield when its player leads the vote.
  const top = candidate(g).target;
  const shielded = !!top && top === polestarShielded(g);
  const leader = rulesFor(g).pardoned?.(g) || shielded ? '' : top;
  // A declared kill may have removed the leader during review. The
  // ballot never transfers to a runner-up.
  const eligible = g.players.some(
    (p) => p.id === leader && p.alive && !p.departed,
  );
  if (leader && eligible && !g.execution) {
    const result = hmsAction(
      g,
      { id: 'host', host: true },
      { action: 'execute', target: leader },
      now,
    );
    if (pendingDeath(g))
      return `${result ?? `Execute ${nameOf(g, leader)}.`} Resolve the execution death, then confirm the day outcome again.`;
  }
  const winner = automaticWinner(g);
  if (winner) {
    g.winner = winner;
    setPhase(g, 'ended', now);
    return `${winnerSentence(g.winner)}. The rules decided the day and who won.`;
  }
  takeNextRoles(g, c);
  beginNight(g, now);
  return (
    (g.execution
      ? ''
      : rulesFor(g).pardoned?.(g)
        ? 'Pardoned: no execution today. '
        : shielded
          ? 'The Sunlight’s shield holds: no execution today. '
          : 'No execution today. ') + nightBegun(g)
  );
}
export function voteCommand(
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
): string | undefined {
  switch (c.action) {
    case 'nominate': {
      requireThat(g.phase === 'nomination', 'Nominations are not open.');
      if (actor.host) requireThat(c.by, 'Choose a nominator.');
      requireThat(c.target, 'Choose a nominee.');
      const by = person(g, actor.host ? c.by : actor.id);
      const target = person(g, c.target);
      requireThat(
        target.alive && !target.departed,
        'Only living players at the table can be nominated.',
      );
      enforce(
        by.alive,
        'Dead players cannot nominate.',
        actor.host ? c : ({} as Command),
      );
      enforce(
        !g.nominators.includes(by.id),
        'This player has already nominated today.',
        actor.host ? c : ({} as Command),
      );
      enforce(
        !g.nominees.includes(target.id),
        'This player has already been nominated today.',
        actor.host ? c : ({} as Command),
      );
      g.nominators.push(by.id);
      g.nominees.push(target.id);
      g.nominationRemaining = g.deadline
        ? Math.max(0, (g.deadline - now) / 1000)
        : g.remaining;
      g.active = {
        id: uuid(),
        by: by.id,
        target: target.id,
        votes: {},
        threshold: voteThreshold(g),
      };
      setPhase(g, 'defense', now);
      return `${by.name} nominates ${target.name}. Start Defense.`;
    }

    case 'vote': {
      requireThat(g.phase === 'voting' && g.active, 'Voting is not open.');
      if (c.ballot !== undefined)
        requireThat(
          c.ballot === g.active.id,
          'The ballot changed. Reopen voting.',
        );
      const p = person(g, actor.host ? c.player : actor.id);
      requireThat(p.alive || p.ghost, 'Your dead vote has already been spent.');
      requireThat(
        p.id !== g.active.target && !p.departed,
        'This player is not eligible to vote on this nomination.',
      );
      requireThat(
        typeof c.yes === 'boolean' || c.yes === null,
        'Choose yes, no, or abstain.',
      );
      g.active.votes[p.id] = c.yes;
      if (finishVotingIfReady(g, now))
        return 'Vote recorded. Everyone eligible has answered; voting is complete.';
      return c.yes
        ? 'Record a yes vote. If dead, this spends your remaining vote when the ballot closes.'
        : 'Record no. A no vote does not spend a dead vote.';
    }

    case 'finishDay':
      return finishDay(g, now, c);

    case 'noExecution':
      return noExecution(g, now);

    case 'end':
      return announceWinner(g, c, now);

    case 'overridePhase': {
      const phases: Phase[] = [
        'night',
        'discovery',
        'discussion',
        'nomination',
        'dayReview',
      ];
      requireThat(
        phases.includes(c.phase as Phase),
        'Choose a supported phase.',
      );
      if (g.phase === 'discovery' && c.phase !== 'discovery')
        endDiscovery(g, now);
      if (g.active) g.active = null;
      // Back into the day: whether there is an execution is open again.
      if (c.phase !== 'night') delete g.noExecution;
      // The night has no ruling on a declaration made by day.
      else dropClaims(g, now);
      setPhase(g, c.phase as Phase, now);
      log(g, 'Phase changed manually.', now);
      return (
        'Jump to ' +
        phaseName[g.phase] +
        '. Active ballots are discarded. Existing daily nomination history and night tasks are preserved.'
      );
    }
  }
}
