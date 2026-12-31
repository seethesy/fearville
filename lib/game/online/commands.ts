import { UserError } from '../../http/response.ts';
import {
  uuid,
  type Actor,
  type Command,
  type Game,
  type House,
} from '../types.ts';
import {
  channelAccess,
  houseChannel,
  houseOf,
  participant,
  SQUARE,
  type CommsContext,
} from './access.ts';
import {
  addRequest,
  blockedPair,
  cooling,
  declineRequest,
  dropRequest,
  openRequest,
  place,
  placeIn,
  seated,
  shutHouse,
} from './houses.ts';
import { answerListening } from './listening.ts';
import { SET_ONLINE, setOnline } from './setting.ts';
import { closeHouses } from './settle.ts';

// Commands that change who is where in an Online Play table, the
// Storyteller's controls over its conversations and the switch between online
// and in person (`setting.ts`). They are not game
// decisions: they take no rewind snapshot, never enter the decision
// history, the log or a recap, and apply to the table as it is now. A
// command that fails changes nothing; `settleOnline` runs after one that
// succeeds.

type Handler = (
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
  context: CommsContext,
) => string;

function need(ok: unknown, message: string): asserts ok {
  if (!ok) throw new UserError(message);
}

const CLOSED = 'That house has closed.';
const NOT_OWNER = 'Only the owner, inside the house, can do that.';
const SENT_AWAY =
  'The owner sent you back to the Village Square. You need an invitation to return.';
const NO_INVITATION = 'That invitation is no longer open.';
const NO_KNOCK = 'That knock is no longer open.';
const RELEASED = 'Your place is no longer held. You are in the Village Square.';

const MUTED = 'Communication is muted for this account.';
const DISCOVERY_ONLY = 'Houses are open only during Discovery.';
/** Why a player's chat cannot be restricted before the game starts. */
export const RESTRICT_IN_GAME =
  'Chat can be restricted once the game has started. In the lobby, remove the player from the table instead.';
/** Why one player's voice cannot be muted before the game starts. */
export const MUTE_IN_GAME =
  'A player can be muted once the game has started. In the lobby, mute everyone or remove the player from the table.';
const RECALLED =
  'The Storyteller has called everyone to the Village Square. Houses stay closed until the Storyteller opens them again.';
const STORYTELLER_ONLY = 'Only the Storyteller can do that.';
const EARLIER_GAME =
  'That control belongs to an earlier game. Refresh the table.';

const nameOf = (g: Game, seat: string) =>
  seat === 'host'
    ? 'The Storyteller'
    : (g.players.find((p) => p.id === seat)?.name ?? 'A player');

/**
 * A move needs the live connection it is made on: the visit will belong to
 * it. A request over HTTP has none.
 */
function connection(context: CommsContext): string {
  need(
    context.session,
    'Reconnect to the table to move between conversations.',
  );
  return context.session;
}

/** The house whose door the actor holds: its owner, inside, on this connection. */
function ownHouse(g: Game, actor: Actor, context: CommsContext): House {
  const house = houseOf(g, actor.id);
  need(
    house && channelAccess(g, actor, houseChannel(house.id), context).control,
    NOT_OWNER,
  );
  return house;
}

/** Why the owner cannot invite this player now, or '' when they can. */
export function inviteRefusal(
  g: Game,
  house: House,
  player: string,
  now: number,
  context: CommsContext = {},
): string {
  if (!seated(g, player)) return 'That player is not at the table.';
  if (player === house.owner) return 'This is your own house.';
  if (placeIn(g, player) === house.id) return 'Already in your house.';
  const request = openRequest(g, house.id, player, now);
  if (request)
    return request.kind === 'knock'
      ? 'Knocking: answer their knock.'
      : 'Invited: waiting for their answer.';
  if (cooling(g, 'invite', house.id, player, now))
    return 'Declined a moment ago. Wait a minute before asking again.';
  if (blockedPair(context, house.owner, player))
    return 'That invitation cannot be sent.';
  return '';
}

const HANDLERS: Record<string, Handler> = {
  // A player opens a house of their own. It starts locked and is theirs
  // until they leave it.
  enterOwnHouse(g, actor, _c, now, context) {
    need(!actor.host, 'The Storyteller visits houses and never owns one.');
    const session = connection(context);
    const online = g.online!;
    const visit = online.visits[actor.id];
    let house = online.houses.find((h) => h.owner === actor.id);
    need(
      !(house && visit?.house === house.id && visit.session === session),
      'You are already in your house.',
    );
    if (!house) {
      house = { id: uuid(), owner: actor.id, locked: true, created: now };
      online.houses.push(house);
    }
    place(g, actor.id, house, session, now);
    return 'You are in your house. Its door is locked.';
  },
  // Walk into a house: an open one, the actor's own, or any for the
  // Storyteller, who is listed inside from the same change that admits them.
  enterHouse(g, actor, c, now, context) {
    const session = connection(context);
    const online = g.online!;
    const house = online.houses.find((h) => h.id === c.house);
    need(house, CLOSED);
    const visit = online.visits[actor.id];
    need(
      !(visit?.house === house.id && visit.session === session),
      'You are already in that house.',
    );
    // A held place opens the door only while its time lasts.
    const hold = online.reserved?.[actor.id];
    need(!(hold?.house === house.id && hold.until <= now), RELEASED);
    if (!channelAccess(g, actor, houseChannel(house.id), context).join)
      throw new UserError(
        house.removed?.includes(actor.id)
          ? SENT_AWAY
          : 'That house is locked. Knock to ask its owner.',
      );
    place(g, actor.id, house, session, now);
    return `You are in ${nameOf(g, house.owner)}’s house.`;
  },
  // Back to the Village Square, from any of the seat's live connections.
  // It gives up a held place too.
  leaveHouse(g, actor, _c, now, context) {
    connection(context);
    need(placeIn(g, actor.id), 'You are not in a house.');
    place(g, actor.id, null, '', now);
    return 'You are back in the Village Square.';
  },
  // Come back after a lost connection, on a new one: to the place held for
  // the seat, or over the seat's own visit when the table has not yet
  // noticed that its connection is gone. `was` names the connection the
  // caller is coming back from; left out, any tab of the seat may ask. The
  // lock does not matter. The new visit is another one: nothing carries over.
  returnToHouse(g, actor, c, now, context) {
    const session = connection(context);
    const online = g.online!;
    const hold = online.reserved?.[actor.id];
    const from = hold
      ? hold.until > now
        ? hold
        : undefined
      : online.visits[actor.id];
    need(from, RELEASED);
    need(
      from.session !== session,
      hold
        ? 'Reconnect to the table to return to the house.'
        : 'You are already in that house.',
    );
    need(
      c.was === undefined || c.was === from.session,
      'Your place has moved to another connection.',
    );
    const house = online.houses.find((h) => h.id === from.house);
    need(house, CLOSED);
    place(g, actor.id, house, session, now);
    return `You are back in ${nameOf(g, house.owner)}’s house.`;
  },
  // The owner locks or unlocks the door. Everyone inside stays.
  lockHouse(g, actor, c, _now, context) {
    const house = ownHouse(g, actor, context);
    need(typeof c.locked === 'boolean', 'Choose locked or unlocked.');
    house.locked = c.locked;
    return c.locked ? 'The door is locked.' : 'The door is unlocked.';
  },
  // The owner invites one or several players. Nobody moves until they accept.
  inviteToHouse(g, actor, c, now, context) {
    const house = ownHouse(g, actor, context);
    need(!context.muted, MUTED);
    const players = Array.isArray(c.players)
      ? [...new Set(c.players.filter((p) => typeof p === 'string'))]
      : [];
    need(players.length && players.length <= 20, 'Choose who to invite.');
    const refusals = players.map((player) =>
      inviteRefusal(g, house, player, now, context),
    );
    const invited = players.filter((_, i) => !refusals[i]);
    need(
      invited.length,
      players.length === 1
        ? refusals[0]
        : 'None of those players can be invited right now.',
    );
    for (const player of invited)
      addRequest(
        g,
        { kind: 'invite', house: house.id, player, owner: actor.id },
        now,
      );
    return `Invited ${invited.map((p) => nameOf(g, p)).join(', ')}.`;
  },
  // The invited player accepts, and moves on the connection that answered,
  // or declines and stays where they are.
  answerInvite(g, actor, c, now, context) {
    const online = g.online!;
    const request = online.requests?.find(
      (r) => r.id === c.request && r.kind === 'invite' && r.player === actor.id,
    );
    const house = online.houses.find((h) => h.id === request?.house);
    need(
      request &&
        house &&
        house.owner === request.owner &&
        request.expires > now,
      NO_INVITATION,
    );
    if (c.accept !== true) {
      declineRequest(g, request, now);
      return 'Invitation declined.';
    }
    const session = connection(context);
    need(!blockedPair(context, request.owner, actor.id), NO_INVITATION);
    dropRequest(g, request.id);
    if (house.removed)
      house.removed = house.removed.filter((seat) => seat !== actor.id);
    place(g, actor.id, house, session, now);
    return `You are in ${nameOf(g, house.owner)}’s house.`;
  },
  // Ask the owner of a locked house to be let in.
  knockAtHouse(g, actor, c, now, context) {
    need(!actor.host, 'The Storyteller can enter any house.');
    const session = connection(context);
    need(!context.muted, MUTED);
    const online = g.online!;
    const house = online.houses.find((h) => h.id === c.house);
    need(house, CLOSED);
    need(
      placeIn(g, actor.id) !== house.id,
      online.visits[actor.id]
        ? 'You are already in that house.'
        : 'Your place in that house is held. Continue there instead.',
    );
    need(house.owner !== actor.id, 'This is your own house.');
    need(!house.removed?.includes(actor.id), SENT_AWAY);
    need(house.locked, 'That house is unlocked. You can walk in.');
    const request = openRequest(g, house.id, actor.id, now);
    need(
      !request,
      request?.kind === 'invite'
        ? 'You are invited to that house. Answer the invitation.'
        : 'You already knocked. Wait for the answer.',
    );
    need(
      !cooling(g, 'knock', house.id, actor.id, now),
      'Your knock was declined. Wait a minute before knocking again.',
    );
    need(
      !blockedPair(context, house.owner, actor.id),
      'You cannot knock at that house.',
    );
    addRequest(
      g,
      {
        kind: 'knock',
        house: house.id,
        player: actor.id,
        owner: house.owner,
        session,
        origin: online.visits[actor.id]?.id ?? '',
      },
      now,
    );
    return `You knocked at ${nameOf(g, house.owner)}’s house.`;
  },
  // The owner lets a knocker in or turns them away. Someone who has moved
  // since knocking is asked again instead of being pulled in.
  answerKnock(g, actor, c, now, context) {
    const house = ownHouse(g, actor, context);
    const online = g.online!;
    const request = online.requests?.find(
      (r) => r.id === c.request && r.kind === 'knock' && r.house === house.id,
    );
    need(
      request && request.owner === actor.id && request.expires > now,
      NO_KNOCK,
    );
    const name = nameOf(g, request.player);
    if (c.accept !== true) {
      declineRequest(g, request, now);
      return `${name} was turned away.`;
    }
    need(
      seated(g, request.player) &&
        !house.removed?.includes(request.player) &&
        !blockedPair(context, actor.id, request.player),
      NO_KNOCK,
    );
    const moved =
      request.moved ||
      (online.visits[request.player]?.id ?? '') !== request.origin;
    dropRequest(g, request.id);
    if (moved) {
      addRequest(
        g,
        {
          kind: 'invite',
          house: house.id,
          player: request.player,
          owner: actor.id,
        },
        now,
      );
      return `${name} has moved since knocking and was asked to confirm.`;
    }
    place(g, request.player, house, request.session!, now);
    return `${name} is in your house.`;
  },
  // The owner sends a guest to the Village Square. They need a new
  // invitation to come back, also while the door is unlocked.
  sendToSquare(g, actor, c, now, context) {
    const house = ownHouse(g, actor, context);
    const online = g.online!;
    const guest = c.player;
    need(typeof guest === 'string' && guest !== actor.id, 'Choose a guest.');
    need(guest !== 'host', 'The Storyteller may visit any house.');
    need(placeIn(g, guest) === house.id, 'That player is not in your house.');
    place(g, guest, null, '', now);
    house.removed = [...new Set([...(house.removed ?? []), guest])];
    online.requests = online.requests?.filter(
      (r) => !(r.house === house.id && r.player === guest),
    );
    return `${nameOf(g, guest)} is back in the Village Square.`;
  },
};

/**
 * The Storyteller's controls over the table's conversations. Each changes
 * who may be where or who may speak, in view of the table: none reads a
 * conversation, joins one or gives the Storyteller anything said in one.
 * A table-wide announcement is not here: it is the Storyteller's message
 * to everyone (`chat`), a game message outside every channel.
 */
const CONTROLS: Record<string, Handler> = {
  // Everyone back to the Village Square at once: every house ends with its
  // visits, held places, invitations, knocks and cooldowns, the
  // Storyteller's own visit included. The phase and its timer do not move,
  // and no house opens until the Storyteller says so or Discovery ends.
  recallToSquare(g) {
    need(g.phase === 'discovery', DISCOVERY_ONLY);
    closeHouses(g);
    g.online!.recalled = true;
    return 'Everyone is in the Village Square. Houses stay closed until you open them again.';
  },
  // The end of a recall. Nothing comes back: every house is opened anew.
  reopenHouses(g) {
    need(g.phase === 'discovery', DISCOVERY_ONLY);
    delete g.online!.recalled;
    return 'Houses are open again.';
  },
  // One house ends, with everything at its door. The others are untouched,
  // and its owner may open a house again as any player can.
  closeHouse(g, _actor, c) {
    need(g.phase === 'discovery', DISCOVERY_ONLY);
    const house = g.online!.houses.find((h) => h.id === c.house);
    need(house, CLOSED);
    const name = nameOf(g, house.owner);
    shutHouse(g, house);
    return `${name}’s house is closed. Everyone who was inside is in the Village Square.`;
  },
  // One player reads the Village Square and houses and cannot write in
  // them, for the rest of the game. Messages to the Storyteller, role
  // actions, votes and night choices are not conversation text and stay.
  restrictChat(g, _actor, c) {
    const online = g.online!;
    // In the lobby a player who leaves and joins again is a new seat, so a
    // restriction there would hold nobody. It is a tool for a game in play.
    need(g.phase !== 'lobby', RESTRICT_IN_GAME);
    need(
      typeof c.player === 'string' && seated(g, c.player),
      'Choose a player at the table.',
    );
    online.restricted = [...new Set([...(online.restricted ?? []), c.player])];
    return `${nameOf(g, c.player)} can read and cannot write in the Village Square or a house until you lift the restriction.`;
  },
  // Lifting needs only the seat to be on the list, so a restriction on a
  // player who has left the table can still be taken off.
  unrestrictChat(g, _actor, c) {
    const online = g.online!;
    need(typeof c.player === 'string', 'Choose a player.');
    const left = (online.restricted ?? []).filter((seat) => seat !== c.player);
    if (left.length) online.restricted = left;
    else delete online.restricted;
    return `${nameOf(g, c.player)} can write again.`;
  },
  // One player stays in voice and cannot be heard, in any conversation and on
  // any connection, for the rest of the game. As with chat, a player in the
  // lobby who leaves and joins again is a new seat.
  muteVoice(g, _actor, c) {
    need(g.phase !== 'lobby', MUTE_IN_GAME);
    need(
      typeof c.player === 'string' && seated(g, c.player),
      'Choose a player at the table.',
    );
    const voice = (g.online!.voice ??= { grants: [] });
    voice.muted = [...new Set([...(voice.muted ?? []), c.player])];
    return `${nameOf(g, c.player)} can listen and cannot speak until you lift the mute.`;
  },
  // Lifting a mute turns nobody's microphone on: each player does that.
  unmuteVoice(g, _actor, c) {
    need(typeof c.player === 'string', 'Choose a player.');
    const voice = g.online!.voice;
    if (voice?.muted)
      voice.muted = voice.muted.filter((seat) => seat !== c.player);
    return voice?.quiet
      ? `${nameOf(g, c.player)} stays muted with everyone until you lift that.`
      : `${nameOf(g, c.player)} can turn their microphone on again.`;
  },
  // Every player at once, those who join later too. Mutes set one by one are
  // apart from it and stay when it is lifted.
  muteEveryone(g) {
    (g.online!.voice ??= { grants: [] }).quiet = true;
    return 'Every player is muted until you lift it.';
  },
  unmuteEveryone(g) {
    delete g.online!.voice?.quiet;
    return 'Players can turn their microphones on again.';
  },
};

/** A player's own answers about their conversations, in any phase. */
const ANSWERS: Record<string, Handler> = {
  // Whether the AI Storyteller may read what this player says to everyone.
  // Agreeing counts for the game it was asked for, and the table object has
  // checked the player's account. Taking it back is never refused as late:
  // it always ends the reading.
  agreeListening(g, actor, c) {
    need(!actor.host && participant(g, actor), 'Only a player can answer.');
    need(typeof c.agree === 'boolean', 'Choose yes or no.');
    if (c.agree) need(c.transcript === g.online!.transcript, EARLIER_GAME);
    return answerListening(g, actor.id, c.agree);
  },
};

export const isOnlineAction = (action: unknown): action is string =>
  typeof action === 'string' &&
  (action === SET_ONLINE ||
    [HANDLERS, CONTROLS, ANSWERS].some((map) => Object.hasOwn(map, action)));

/**
 * Run an Online Play command, or return undefined for any other. The
 * table attaches `comms` (the connection, account mute and blocks) to the
 * command itself; a client cannot supply it.
 */
export function onlineCommand(
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
): string | undefined {
  if (!isOnlineAction(c.action)) return undefined;
  if (c.action === SET_ONLINE) return setOnline(g, actor, c, now);
  if (!g.online) throw new UserError('Online Play is off at this table.');
  const context = (c.comms as CommsContext | undefined) ?? {};
  if (Object.hasOwn(CONTROLS, c.action)) {
    // The seat's authority first, so nobody else learns anything from the
    // answer; then the game the control was made in, so one left over from
    // an earlier game at the table changes nothing in this one.
    need(channelAccess(g, actor, SQUARE, context).control, STORYTELLER_ONLY);
    need(c.transcript === g.online.transcript, EARLIER_GAME);
    return CONTROLS[c.action](g, actor, c, now, context);
  }
  if (Object.hasOwn(ANSWERS, c.action))
    return ANSWERS[c.action](g, actor, c, now, context);
  need(g.phase === 'discovery' && participant(g, actor), DISCOVERY_ONLY);
  need(!g.online.recalled, RECALLED);
  return HANDLERS[c.action](g, actor, c, now, context);
}
