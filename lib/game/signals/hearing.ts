// Whether what is said to everyone may be listened to at this moment, and
// under which agreement. Worked out from the game and the server's own state
// alone.
import { channelAccess, listens, SQUARE } from '../online.ts';
import type { DirectorState } from '../storyteller/director.ts';
import type { Game } from '../types.ts';
import type { Hearing, Scope } from './observe.ts';

type State = Pick<DirectorState, 'round' | 'consent'>;

/** The agreement this game is being listened to under, or null. */
export const listeningScope = (
  g: Game | undefined,
  d: State | undefined,
): Scope | null =>
  g?.online && d && listens(g)
    ? {
        round: d.round,
        transcript: g.online.transcript,
        consent: d.consent,
      }
    : null;

/**
 * The moment as a listener has it: null when not everybody agreed, by night,
 * or while a player is where the Village Square cannot be heard.
 */
export function hearingNow(
  g: Game | undefined,
  d: State | undefined,
): Hearing | null {
  const scope = listeningScope(g, d);
  if (!scope || !g || g.phase === 'lobby' || g.phase === 'ended') return null;
  const agreed = g.online!.listening!.seats!;
  const audience = g.players
    .map((p) => p.id)
    .filter((id) => agreed.includes(id));
  return audience.every(
    (id) => channelAccess(g, { id, host: false }, SQUARE).receive,
  )
    ? { ...scope, phase: g.phase, day: g.day, audience }
    : null;
}

export const sameMoment = (a: Hearing | null, b: Hearing | null) =>
  JSON.stringify(a) === JSON.stringify(b);
