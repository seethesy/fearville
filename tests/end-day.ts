import type { Command, Game } from '../lib/game/types.ts';
import { automaticWinner, execute } from '../lib/game/engine.ts';
import { dayLeader, ruledToday } from '../lib/game/engine/ruling.ts';
import { tonightPicks } from '../lib/staging/fixtures.ts';
import { oracleApprovals } from '../lib/staging/oracle-questions.ts';

// The end of a day at a Storyteller's table, as the votes and the rules have
// it: the ruling, then the night or the winners.

const HOST = { id: 'host', host: true };

/** Executes the player the votes name, or nobody. The death then waits. */
export function followVotes(g: Game, at: number, extra: Partial<Command> = {}) {
  if (ruledToday(g)) return;
  const { leader } = dayLeader(g);
  execute(
    g,
    HOST,
    leader
      ? { ...extra, action: 'execute', target: leader }
      : { ...extra, action: 'noExecution' },
    at,
  );
}

/** Approves every Oracle's questions for the coming night. */
export function approveQuestions(g: Game, at: number) {
  for (const c of oracleApprovals(g)) execute(g, HOST, c, at);
}

/** Announces the side that has won by the rules, or begins the next night with
 * these roles for its Fractured players. */
export function nightOrWinner(
  g: Game,
  at: number,
  picks: Record<string, unknown> = tonightPicks(g),
) {
  const winner = automaticWinner(g);
  if (!winner) approveQuestions(g, at);
  execute(
    g,
    HOST,
    winner
      ? { action: 'end', winner: winner.toLowerCase() }
      : { action: 'finishDay', ...picks },
    at,
  );
}
