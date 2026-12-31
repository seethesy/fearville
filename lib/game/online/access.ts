import { UserError } from '../../http/response.ts';
import type { Actor, Game, House, Phase } from '../types.ts';

// Online Play has two kinds of conversation: the Village Square, which every
// seat at the table shares, and Discovery houses, which only their current
// occupants read. `channelAccess` is the one decision of who may do what in
// which; every transport (socket, HTTP, history reads) asks it.

/** The Village Square's channel name. A house's is `house:<id>`. */
export const SQUARE = 'square';
export const houseChannel = (id: string) => 'house:' + id;

/** Phases in which the Village Square is open for live conversation. */
const SQUARE_PHASES: readonly Phase[] = [
  'lobby',
  'discovery',
  'discussion',
  'nomination',
  'defense',
  'voting',
  'dayReview',
  'ended',
];
export const squareOpen = (phase: Phase) => SQUARE_PHASES.includes(phase);

/** What someone is told whose account may not communicate now. */
export const MUTED = 'Communication is muted for this account.';

/** What the server knows about a request beyond its seat. */
export type CommsContext = {
  /** The live connection the request arrived on. Unset over HTTP. */
  session?: string;
  /** The account behind the seat is muted from communicating. */
  muted?: boolean;
  /** Block pairs at this table: `viewer` hides what `player` says. */
  blocks?: { viewer: string; player: string }[];
};

export type ChannelAccess = {
  /** Be in the conversation now (enter it, or stay in it). */
  join: boolean;
  /** Get what is said in it as it is said. */
  receive: boolean;
  send: boolean;
  /** Read what was said before. Only the Village Square keeps any. */
  history: boolean;
  /**
   * In the Village Square: the Storyteller's controls over the table's
   * conversations, theirs in every phase and wherever their own
   * conversation is. In a house: its door, the owner's alone.
   */
  control: boolean;
};

const NONE: ChannelAccess = {
  join: false,
  receive: false,
  send: false,
  history: false,
  control: false,
};

/**
 * A seat that may use Online Play at all: the Storyteller or a player still
 * at the table, living or dead. An admin observer never is: there are no
 * spectators.
 */
export function participant(g: Game, actor: Actor) {
  return (
    !!g.online &&
    !actor.observer &&
    (actor.host || g.players.some((p) => p.id === actor.id && !p.departed))
  );
}

/** The house a seat is visiting, if any. */
export function houseOf(g: Game, seat: string): House | undefined {
  const visit = g.online?.visits[seat];
  return visit && g.online!.houses.find((h) => h.id === visit.house);
}

/** The Storyteller restricted this seat's ordinary chat for the game. */
const restricted = (g: Game, seat: string) =>
  !!g.online?.restricted?.includes(seat);

export function channelAccess(
  g: Game,
  actor: Actor,
  channel: string,
  context: CommsContext = {},
): ChannelAccess {
  if (!participant(g, actor)) return NONE;
  const online = g.online!;
  const maySpeak = !context.muted && !restricted(g, actor.id);
  if (channel === SQUARE) {
    // The table's controls never depend on where the Storyteller is.
    const closed = { ...NONE, control: actor.host };
    // At night nobody talks, and the day's transcript stays readable.
    if (g.phase === 'night') return { ...closed, history: true };
    if (!squareOpen(g.phase)) return closed;
    // A seat has one conversation: inside a house the Square is shut,
    // with no delivery, posting or history until the seat returns. A
    // place held after a lost connection is still a place in the house.
    if (online.visits[actor.id] || online.reserved?.[actor.id]) return closed;
    return {
      join: true,
      receive: true,
      send: maySpeak,
      history: true,
      control: actor.host,
    };
  }
  if (!channel.startsWith('house:') || g.phase !== 'discovery') return NONE;
  const house = online.houses.find((h) => houseChannel(h.id) === channel);
  if (!house) return NONE;
  const visit = online.visits[actor.id];
  const inside = visit?.house === house.id;
  // A visit belongs to one live connection; another tab, another device
  // or a request over HTTP is not in the conversation.
  const live = inside && !!context.session && visit.session === context.session;
  return {
    // The Storyteller may enter through any lock, always visibly. A guest
    // the owner sent away needs an invitation, also while the door is open.
    // A seat whose place is held after a lost connection may come back.
    join:
      inside ||
      online.reserved?.[actor.id]?.house === house.id ||
      actor.host ||
      house.owner === actor.id ||
      (!house.locked && !house.removed?.includes(actor.id)),
    receive: live,
    send: live && maySpeak,
    // A house keeps nothing: every visit starts blank.
    history: false,
    // The door belongs to the owner alone, never to a visiting Storyteller.
    control: live && house.owner === actor.id,
  };
}

/** What a transport was asked for: a channel, in a named game. */
export type ChannelRequest = { channel?: unknown; transcript?: unknown };

const DENIED: Record<keyof ChannelAccess, string> = {
  join: 'You cannot enter that conversation right now.',
  receive: 'You are not in that conversation.',
  send: 'You cannot speak there right now.',
  history: 'There is nothing to read there for this seat.',
  control: 'Only the one in charge of that conversation can do that.',
};

/**
 * The gate every transport passes a request through before acting on it.
 * A request names the game it was made in, so one left over from an
 * earlier game at the same table (or made for another table) fails
 * however the seat is connected. Returns the seat's access to the channel.
 */
export function requireAccess(
  g: Game,
  actor: Actor,
  request: ChannelRequest,
  need: keyof ChannelAccess,
  context: CommsContext = {},
): ChannelAccess {
  if (!g.online) throw new UserError('Online Play is off at this table.');
  if (request.transcript !== g.online.transcript)
    throw new UserError('That conversation belongs to an earlier game.');
  const access =
    typeof request.channel === 'string'
      ? channelAccess(g, actor, request.channel, context)
      : NONE;
  if (!access[need]) throw new UserError(DENIED[need]);
  return access;
}
