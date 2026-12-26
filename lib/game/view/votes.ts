// Nominations and votes in a viewer's view. Votes are public; only the
// Storyteller sees which ones the count left out.
import { type Game, type Actor } from '../types.ts';
import { candidate, eligibleVoters, nameOf, voteThreshold } from '../engine.ts';
import { ruledToday } from '../engine/ruling.ts';
import { rulesFor } from '../engine/script.ts';
/** What the open vote will count, when a role replaces an answer. */
function counting(g: Game) {
  const b = g.active!;
  const sway = rulesFor(g).sway?.(g, b) ?? null;
  const yes = eligibleVoters(g).filter(
    (p) => (p.id === sway?.player ? sway.counts : b.votes[p.id]) === true,
  ).length;
  return { counted: yes, sway };
}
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
          // Only the Storyteller learns that a role changes the count.
          ...(a.host ? counting(g) : {}),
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
        (g.phase === 'nomination' ||
          (g.phase === 'dayReview' && !ruledToday(g))) &&
        b.id === g.ballots.at(-1)?.id &&
        !!b.voterState,
      eligible:
        b.voterState
          ?.filter(
            (p) => p.id !== b.target && !p.departed && (p.alive || p.ghost),
          )
          .map((p) => p.id) ?? [],
      ...(a.host ? { invalid: b.invalid, sway: b.sway ?? null } : {}),
    })),
    leader: { ...leader, name: leader.target ? nameOf(g, leader.target) : '' },
  };
}
