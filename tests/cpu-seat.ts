// One CPU player at a table set up by hand: who holds what, what has been
// said so far, and what that player would do about it.
import { countsFor, type AiScript } from '../lib/ai-games/role-sets.ts';
import { startMatch, step } from '../lib/ai-games/match.ts';
import { sightOf } from '../lib/ai-games/moment.ts';
import { whisper } from '../lib/ai-games/rooms.ts';
import type { Match } from '../lib/ai-games/state.ts';
import type {
  Claim,
  CpuSettings,
  Sight,
  TellKind,
} from '../lib/game/cpu/types.ts';
import { aiSettings } from './ai-table.ts';

/** A match with seat 1 holding the first role, seat 2 the second and so on. */
export function dealt(
  script: AiScript,
  roles: string[],
  seed: string,
  cpu: Partial<CpuSettings> = {},
): Match {
  return startMatch(
    aiSettings(script, roles.length, seed, {
      cpu: { skill: 'Skilled', archetype: 'Leader', hunches: 0, ...cpu },
      roles: {
        from: 'picked',
        roles,
        // The curse of an AI game that plays most like none.
        curses: ['sinful', 'vengeful', 'drunk'].slice(
          0,
          countsFor(script, roles.length)!.curses,
        ),
      },
      seats: Object.fromEntries(roles.map((role, i) => [i + 1, { role }])),
    }),
  );
}
/** Plays on until `when` holds. */
export function until(m: Match, when: (m: Match) => boolean): Match {
  while (!when(m)) {
    if (m.ending) throw Error('The game ended first.');
    step(m);
  }
  return m;
}
/** The same table with nothing said, voted or known from play. */
export function forget(m: Match): Match {
  m.open.spoken = [];
  m.open.ballots = [];
  for (const mind of m.minds) {
    mind.results = [];
    mind.heard = [];
  }
  return m;
}
export const says = (
  m: Match,
  by: string,
  claim: Claim,
  tell?: TellKind,
): void => {
  m.open.spoken.push({
    n: m.open.spoken.length + 1,
    day: Math.max(1, m.game.day),
    by,
    claim,
    ...(tell && { tell }),
  });
};
/** Says something in private: `to` hear it, and nobody else. */
export const whispers = (
  m: Match,
  by: string,
  to: string[],
  claim: Claim,
): void => {
  const room = { id: m.events + 1, seats: [by, ...to] };
  whisper(m, room, { day: Math.max(1, m.game.day), by, claim });
};
/** What `seat` sees as its view, with the vote on `target` open. */
export function votingOn(m: Match, seat: string, target: string): Sight {
  const sight = sightOf(m, seat);
  const eligible = m.game.players.map((p) => p.id);
  return {
    ...sight,
    view: {
      ...sight.view,
      active: {
        ...sight.view.active,
        id: 'b1',
        by: 's2',
        target,
        eligible,
        votes: {},
        threshold: Math.floor(eligible.length / 2) + 1,
        myVoteSubmitted: false,
      } as unknown as Sight['view']['active'],
    },
  };
}
export { sightOf };
