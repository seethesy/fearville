// Whether what is said to everyone may be listened to at this moment, and
// under which agreement. Worked out from the game and the server's own state
// alone.
import { channelAccess, listens, SQUARE } from '../online.ts';
import type { DirectorState } from '../storyteller/director.ts';
import type { Game } from '../types.ts';
import { nameOf, type Hearing, type Scope } from './observe.ts';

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
 * The moment as a listener has it: null when not everybody agreed, or when
 * no game is being played. The audience leaves out a player who is where the
 * Village Square cannot be heard, and holds nobody by night.
 */
export function hearingNow(
  g: Game | undefined,
  d: State | undefined,
): Hearing | null {
  const scope = listeningScope(g, d);
  if (!scope || !g || g.phase === 'lobby' || g.phase === 'ended') return null;
  const agreed = g.online!.listening!.seats!;
  const seats = g.players.map((p) => p.id).filter((id) => agreed.includes(id));
  const audience = seats.filter(
    (id) => channelAccess(g, { id, host: false }, SQUARE).receive,
  );
  return { ...scope, phase: g.phase, day: g.day, seats, audience };
}

/**
 * The moment of a message that was said at `a` and kept at `b`: null when
 * the agreement it was said under is over. When anything else moved on in
 * between, nobody counts as having heard it.
 */
export function heardAt(a: Hearing | null, b: Hearing | null): Hearing | null {
  if (!a || !b || nameOf(a) !== nameOf(b)) return null;
  return JSON.stringify(a) === JSON.stringify(b) ? a : { ...a, audience: [] };
}
