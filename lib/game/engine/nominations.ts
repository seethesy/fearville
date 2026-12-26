import type { Command, Game, Player } from '../types.ts';
import { clean, eligibleVoters, log, person, requireThat } from './shared.ts';
import { setPhase } from './phase.ts';
// What the Storyteller does with an open nomination beside running it: take
// it back, take back an answer, and answer for everyone still waiting. Each
// names the nomination it was pressed for, so a tap that arrives after the
// vote has closed does nothing.

const STALE = 'This nomination is over. Look at the table again.';

function open(g: Game, c: Command) {
  const b = g.active;
  requireThat(b && c.ballot === b.id, STALE);
  return b;
}
/** Takes the last `id` out of a list that can hold it more than once. */
function takeBack(list: string[], id: string) {
  const at = list.lastIndexOf(id);
  if (at >= 0) list.splice(at, 1);
}
/** Living players who may answer and have not. A dead player's last vote is
 * never answered for them unasked. */
export function stillWaiting(g: Game): Player[] {
  const b = g.active;
  if (g.phase !== 'voting' || !b) return [];
  return eligibleVoters(g).filter(
    (p) => p.alive && !Object.hasOwn(b.votes, p.id),
  );
}
export function nominationCommand(
  g: Game,
  c: Command,
  now: number,
): string | undefined {
  switch (c.action) {
    case 'withdrawNomination': {
      const b = open(g, c);
      const [by, target] = [person(g, b.by), person(g, b.target)];
      takeBack(g.nominators, b.by);
      takeBack(g.nominees, b.target);
      g.active = null;
      g.nominationRemaining = g.timers.nomination;
      setPhase(g, 'nomination', now);
      log(g, `The nomination of ${target.name} was withdrawn.`, now, true);
      return `Withdraw ${by.name}’s nomination of ${target.name}. Both have their nomination back today.`;
    }
    case 'clearVote': {
      requireThat(g.phase === 'voting', 'Voting is not open.');
      const b = open(g, c);
      const p = person(g, clean(c.player));
      requireThat(
        Object.hasOwn(b.votes, p.id),
        'This player has not answered yet.',
      );
      delete b.votes[p.id];
      b.entered = true;
      return `Clear ${p.name}’s answer on ${person(g, b.target).name}. They are waiting again.`;
    }
    case 'fillVotes': {
      requireThat(g.phase === 'voting', 'Voting is not open.');
      const b = open(g, c);
      requireThat(
        c.yes === false || c.yes === null,
        'Choose no or abstain for everyone waiting.',
      );
      const waiting = stillWaiting(g);
      requireThat(waiting.length, 'Nobody is waiting.');
      for (const p of waiting) b.votes[p.id] = c.yes;
      b.entered = true;
      return `Everyone waiting ${c.yes === null ? 'abstains' : 'votes no'} on ${person(g, b.target).name}: ${waiting.map((p) => p.name).join(', ')}.`;
    }
  }
}
