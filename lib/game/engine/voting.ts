import { rulesFor } from './script.ts';
export { candidate, eligibleVoters } from './shared.ts';
import { type Game } from '../types.ts';
import { requireThat, log, nameOf, eligibleVoters } from './shared.ts';
import { snapshot, setPhase } from './phase.ts';
/**
 * Yes votes a nominee needs to qualify for execution: half the living
 * players, rounded up. The tally applies it when voting closes, so a death
 * during the vote changes it.
 */
export function voteThreshold(g: Game) {
  return Math.ceil(g.players.filter((p) => p.alive).length / 2);
}
/**
 * Closes the vote once everyone eligible has answered, unless the Storyteller
 * has been entering answers: then it is theirs to close, or the clock's.
 * `last` is a player's own first answer, which closes the vote it completes
 * whoever gave the others.
 */
export function finishVotingIfReady(g: Game, at: number, last = false) {
  if (g.phase !== 'voting' || !g.active) return false;
  if (g.active.entered && !last) return false;
  if (!eligibleVoters(g).every((p) => Object.hasOwn(g.active!.votes, p.id)))
    return false;
  snapshot(g, 'All eligible votes received', at);
  tally(g, at);
  return true;
}
export function tally(g: Game, at: number) {
  const b = g.active;
  requireThat(b, 'No active ballot.');
  b.voterState = g.players.map(
    ({ id, alive, ghost, departed, role, poisoned, master }) => ({
      id,
      alive,
      ghost,
      departed,
      role,
      poisoned,
      master,
    }),
  );
  for (const p of eligibleVoters(g))
    if (!Object.hasOwn(b.votes, p.id)) b.votes[p.id] = null;
  // Horrors of Fearville Plus: the Succubus's target votes as the Succubus.
  rulesFor(g).tally?.(g, b, at);
  b.invalid = [];
  b.spentGhosts = [];
  b.threshold = voteThreshold(g);
  const valid = new Set(
    g.players
      .filter(
        (p) =>
          p.id !== b.target &&
          !p.departed &&
          b.votes[p.id] === true &&
          (p.alive || p.ghost),
      )
      .map((p) => p.id),
  );
  b.count = valid.size;
  for (const p of g.players) {
    if (!p.alive && valid.has(p.id)) {
      p.ghost = false;
      b.spentGhosts.push(p.id);
    }
  }
  g.ballots.push(b);
  g.active = null;
  log(
    g,
    `${nameOf(g, b.target)} received ${b.count} yes votes (threshold ${b.threshold}).`,
    at,
    true,
  );
  // Every finished vote restarts nominations at the full time.
  g.nominationRemaining = g.timers.nomination;
  setPhase(g, 'nomination', at, g.nominationRemaining);
  if (g.nominationRemaining <= 0) setPhase(g, 'dayReview', at);
}
