// The live count of the vote in progress against the yes votes needed to
// execute. The threshold is the engine's own (the view's `active.threshold`).

export type VoteAnswer = 'yes' | 'no' | 'abstain' | 'waiting';

type Ballot = {
  votes: Readonly<Record<string, boolean | null>>;
  eligible: readonly string[];
  threshold: number;
};

/** One eligible player's answer so far. */
export function voteAnswer(votes: Ballot['votes'], player: string): VoteAnswer {
  if (!Object.hasOwn(votes, player)) return 'waiting';
  const vote = votes[player];
  return vote === true ? 'yes' : vote === false ? 'no' : 'abstain';
}

/**
 * Eligible players grouped by answer, the yes count and how many more yes
 * votes reach the threshold. `scale` is the meter's full length: every
 * eligible vote, or the threshold if that is larger.
 */
export function ballotTally(ballot: Ballot) {
  const groups: Record<VoteAnswer, string[]> = {
    yes: [],
    no: [],
    abstain: [],
    waiting: [],
  };
  for (const id of ballot.eligible)
    groups[voteAnswer(ballot.votes, id)].push(id);
  const yes = groups.yes.length;
  const needed = Math.max(0, ballot.threshold - yes);
  return {
    groups,
    yes,
    threshold: ballot.threshold,
    needed,
    reached: needed === 0,
    scale: Math.max(ballot.eligible.length, ballot.threshold, 1),
  };
}

/** "6 votes to execute", always in words. */
export function votesToExecute(threshold: number) {
  return `${threshold} ${threshold === 1 ? 'vote' : 'votes'} to execute`;
}

/** "2 more needed", or "Enough to execute" once the yes votes reach it. */
export function neededText(needed: number) {
  return needed === 0 ? 'Enough to execute' : `${needed} more needed`;
}
