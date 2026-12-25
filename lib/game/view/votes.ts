// Nominations and votes in a viewer's view. Votes are public; only the
// Storyteller sees which ones the count left out.
import { type Game, type Actor } from '../types.ts';
import { candidate, eligibleVoters, nameOf, voteThreshold } from '../engine.ts';
/** The live vote, the day's finished ones and who they would execute. */
export function voteFields(g: Game, a: Actor) {
  const leader = candidate(g);
  return {
    active: g.active
      ? {
          id: g.active.id,
          by: g.active.by,
          target: g.active.target,
          // The tally's own threshold, so it follows deaths during the vote.
          threshold: voteThreshold(g),
          myVote: g.active.votes[a.id] ?? null,
          myVoteSubmitted: Object.hasOwn(g.active.votes, a.id),
          votes: g.active.votes,
          eligible: eligibleVoters(g).map((p) => p.id),
        }
      : null,
    ballots: g.ballots.map((b) => ({
      id: b.id,
      by: b.by,
      target: b.target,
      count: b.count,
      threshold: b.threshold,
      votes: b.votes,
      correctable:
        a.host &&
        !g.active &&
        ['nomination', 'dayReview'].includes(g.phase) &&
        b.id === g.ballots.at(-1)?.id &&
        !!b.voterState,
      eligible:
        b.voterState
          ?.filter(
            (p) => p.id !== b.target && !p.departed && (p.alive || p.ghost),
          )
          .map((p) => p.id) ?? [],
      ...(a.host ? { invalid: b.invalid } : {}),
    })),
    leader: { ...leader, name: leader.target ? nameOf(g, leader.target) : '' },
  };
}
