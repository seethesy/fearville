import { eligibleVoters, execute, tick } from '../lib/game/engine.ts';
import { dayStep, type Game } from '../lib/game/types.ts';

// A Storyteller who never lets the table wait: they start the next phase the
// moment its time is up, and close a vote the moment everyone has answered.

const HOST = { id: 'host', host: true };

/** Brings the table to `now`, with every phase started on time. */
export function onTime(g: Game, now: number) {
  tick(g, now);
  while (g.phase in dayStep && g.deadline !== null && g.deadline <= now)
    execute(g, HOST, { action: 'advance' }, g.deadline);
}

/** Closes the open vote if nobody is left to answer. */
export function closeFullVote(g: Game, now: number) {
  if (
    g.phase === 'voting' &&
    g.active &&
    eligibleVoters(g).every((p) => Object.hasOwn(g.active!.votes, p.id))
  )
    execute(g, HOST, { action: 'advance' }, now);
}
