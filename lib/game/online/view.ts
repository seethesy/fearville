import type { Actor, Game } from '../types.ts';
import { channelAccess, houseChannel, participant, SQUARE } from './access.ts';
import { discoveryWarning } from './settle.ts';
import { claimsOpen } from './claims.ts';
import { listeningView } from './listening.ts';
import { houseDirectory, type HouseDirectory } from './directory.ts';
import { voiceView } from './voice.ts';

/**
 * Online Play as one seat sees it: where its conversation is and what it
 * may do there. Null at a table played in person.
 */
export function onlineView(g: Game, a: Actor, now: number) {
  const online = g.online;
  if (!online) return null;
  const member = participant(g, a);
  const square = channelAccess(g, a, SQUARE);
  const visit = member ? online.visits[a.id] : undefined;
  const hold = member ? online.reserved?.[a.id] : undefined;
  const directory: HouseDirectory | undefined =
    member && g.phase === 'discovery' ? houseDirectory(g, a, now) : undefined;
  const listening = member && !a.host ? listeningView(g, a.id) : undefined;
  const channel = visit
    ? houseChannel(visit.house)
    : square.join
      ? SQUARE
      : null;
  return {
    /** The Village Square transcript of the game in progress. */
    transcript: online.transcript,
    /** The viewer's one conversation: `none` at night and for an observer. */
    place: (visit || hold ? 'house' : square.join ? 'square' : 'none') as
      | 'square'
      | 'house'
      | 'none',
    square: {
      send: square.send,
      history: square.history,
      /** The viewer can make a deliberate claim to everyone now. */
      ...(square.send && claimsOpen(g, a) && { claims: true }),
    },
    /** The viewer's visit and the connection it belongs to. */
    visit: visit
      ? { id: visit.id, house: visit.house, session: visit.session }
      : null,
    /**
     * The viewer's place is held in a house after its connection was lost:
     * the connection it was on, and until when it can return.
     */
    ...(hold && {
      reservation: {
        house: hold.house,
        session: hold.session,
        until: hold.until,
      },
    }),
    /** The Storyteller restricted the viewer's chat for this game. */
    restricted: member && !!online.restricted?.includes(a.id),
    /** A timed Discovery has 30 seconds or less left. */
    warning: member && discoveryWarning(g, now),
    /** Discovery only: who is where, and the requests at the doors. */
    ...(directory && { directory }),
    /**
     * Whether the AI Storyteller may read what is said to everyone: the
     * viewer's own answer, and in the lobby how many have agreed.
     */
    ...(listening && { listening }),
    /** The voice of the viewer's own conversation. */
    ...(member && { voice: voiceView(g, a, channel) }),
    /**
     * The Storyteller alone: the players whose chat is restricted for this
     * game, each with a way to lift it. No other seat is told who they are.
     */
    ...(member &&
      a.host && {
        control: {
          restricted: g.players
            .filter((p) => online.restricted?.includes(p.id))
            .map((p) => ({ id: p.id, name: p.name })),
        },
      }),
  };
}
export type OnlineView = NonNullable<ReturnType<typeof onlineView>>;
