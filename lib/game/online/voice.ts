import { UserError } from '../../http/response.ts';
import { uuid, type Actor, type Game, type VoiceGrant } from '../types.ts';
import {
  channelAccess,
  MUTED,
  participant,
  squareOpen,
  type CommsContext,
} from './access.ts';
import { seated } from './houses.ts';

// Voice as state: who may be in which voice room, on which connection. A
// voice room belongs to one conversation, and a seat has a right to it only
// while it hears that conversation's text. Commands and the clock move seats;
// `settleVoice` then takes back every right the new state no longer allows,
// and the table object ends it at the voice service. The sound itself never
// passes through here.

/** The Storyteller speaking to everyone: a room nobody else may speak in. */
export const BROADCAST = 'broadcast';

/** What a request was refused with when the seat has no such conversation. */
const NOT_THERE = 'You are not in that conversation.';
const NO_BROADCAST = 'The Storyteller is not speaking to everyone right now.';

const actorOf = (seat: string): Actor => ({ id: seat, host: seat === 'host' });
const grantsOf = (g: Game) => g.online?.voice?.grants ?? [];
/** A seat's place in its own conversation's voice, apart from a broadcast. */
const ownGrant = (g: Game, seat: string) =>
  grantsOf(g).find((x) => x.seat === seat && x.channel !== BROADCAST);
const broadcaster = (g: Game) =>
  grantsOf(g).find((x) => x.channel === BROADCAST && x.speak);

/** The Storyteller muted this player, alone or with everyone, for the game. */
export function voiceMuted(g: Game, seat: string): boolean {
  const voice = g.online?.voice;
  return (
    seat !== 'host' &&
    !!voice &&
    (!!voice.quiet || !!voice.muted?.includes(seat))
  );
}

/**
 * What a seat may do in a voice room now. Hearing follows the conversation's
 * text exactly: the same phases, the same visit, the same connection. Only a
 * live connection hears, so a request over HTTP never does.
 */
export function voiceAccess(
  g: Game,
  actor: Actor,
  channel: string,
  context: CommsContext,
): { hear: boolean; speak: boolean } {
  const none = { hear: false, speak: false };
  if (!context.session || !participant(g, actor)) return none;
  if (channel === BROADCAST) {
    if (!squareOpen(g.phase)) return none;
    // The Storyteller speaks into it and hears nobody through it. A player
    // hears it beside their own conversation, once they have joined voice.
    if (actor.host) return { hear: false, speak: !context.muted };
    const own = ownGrant(g, actor.id);
    return {
      hear: !!broadcaster(g) && own?.session === context.session,
      speak: false,
    };
  }
  const hear = channelAccess(g, actor, channel, context).receive;
  return {
    hear,
    speak: hear && !context.muted && !voiceMuted(g, actor.id),
  };
}

/** The right still stands in the state as it is now. */
function stands(g: Game, grant: VoiceGrant): boolean {
  const access = voiceAccess(g, actorOf(grant.seat), grant.channel, {
    session: grant.session,
  });
  return (
    (access.hear || access.speak) &&
    (!grant.speak || access.speak) &&
    grant.visit === visitOf(g, grant.seat, grant.channel)
  );
}
/** A house visit is one conversation; coming back makes another. */
const visitOf = (g: Game, seat: string, channel: string) =>
  channel.startsWith('house:') ? g.online!.visits[seat]?.id : undefined;

/**
 * What holds for voice after every change at the table: a right to a room
 * lasts only as long as the seat hears that conversation on that connection,
 * and a right to speak ends with a mute. An ended right is never mended: the
 * seat asks again and comes back with its microphone off.
 */
export function settleVoice(g: Game) {
  const voice = g.online?.voice;
  if (!voice) return;
  // A broadcast is heard beside a seat's own place, so those go first, and
  // its listeners after the one who speaks.
  for (const part of [
    (x: VoiceGrant) => x.channel !== BROADCAST,
    (x: VoiceGrant) => x.speak,
    () => true,
  ])
    voice.grants = voice.grants.filter((x) => !part(x) || stands(g, x));
  if (voice.muted) {
    voice.muted = voice.muted.filter((seat) => seated(g, seat));
    if (!voice.muted.length) delete voice.muted;
  }
  if (!voice.grants.length && !voice.muted && !voice.quiet)
    delete g.online!.voice;
}

/**
 * Take back the rights of connections that are gone and of accounts that may
 * no longer speak. Returns whether anything changed.
 */
export function endVoice(
  g: Game,
  live: ReadonlySet<string>,
  mutedSeats: readonly string[] = [],
): boolean {
  const voice = g.online?.voice;
  if (!voice) return false;
  const before = voice.grants.length;
  voice.grants = voice.grants.filter(
    (x) => live.has(x.session) && !(x.speak && mutedSeats.includes(x.seat)),
  );
  if (voice.grants.length === before) return false;
  settleVoice(g);
  return true;
}

/**
 * Give a seat its right to a conversation's voice on one connection. The seat
 * has one place in voice, so any it had ends: a second tab takes it over. The
 * caller has checked which game the request belongs to.
 */
export function joinVoice(
  g: Game,
  actor: Actor,
  channel: string,
  context: CommsContext,
): VoiceGrant {
  const access = voiceAccess(g, actor, channel, context);
  const casts = channel === BROADCAST && actor.host;
  if (casts && context.muted) throw new UserError(MUTED);
  if (!access.hear && !access.speak)
    throw new UserError(channel === BROADCAST ? NO_BROADCAST : NOT_THERE);
  const online = g.online!;
  const voice = (online.voice ??= { grants: [] });
  const broadcast = channel === BROADCAST;
  // A new broadcast is a new room. Whoever listened to one before asks again,
  // or they would sit in the old room while the Storyteller speaks in this.
  const kept = voice.grants.filter(
    (x) =>
      (x.channel === BROADCAST) !== broadcast ||
      (!casts && x.seat !== actor.id),
  );
  const room = kept.find((x) => x.channel === channel)?.room;
  const visit = visitOf(g, actor.id, channel);
  const grant: VoiceGrant = {
    seat: actor.id,
    session: context.session!,
    channel,
    ...(visit && { visit }),
    room: room ?? uuid(),
    speaker: uuid(),
    speak: access.speak,
  };
  voice.grants = [...kept, grant];
  settleVoice(g);
  return grant;
}

/**
 * Give up a seat's place in its conversation's voice on one connection, or in
 * the broadcast. Whoever leaves their conversation hears no broadcast either.
 */
export function leaveVoice(
  g: Game,
  actor: Actor,
  session: string | undefined,
  channel: string,
): boolean {
  const voice = g.online?.voice;
  if (!voice) return false;
  const before = voice.grants.length;
  voice.grants = voice.grants.filter(
    (x) =>
      x.seat !== actor.id ||
      x.session !== session ||
      (channel === BROADCAST) !== (x.channel === BROADCAST),
  );
  if (voice.grants.length === before) return false;
  settleVoice(g);
  return true;
}

/** Everyone in one room leaves it, and the next to join opens another. */
export function emptyRoom(g: Game, room: string): boolean {
  const voice = g.online?.voice;
  if (!voice?.grants.some((x) => x.room === room)) return false;
  voice.grants = voice.grants.filter((x) => x.room !== room);
  settleVoice(g);
  return true;
}

/** Nobody is in voice any more. The Storyteller's mutes stay. */
export function silenceVoice(g: Game): boolean {
  if (!grantsOf(g).length) return false;
  g.online!.voice!.grants = [];
  settleVoice(g);
  return true;
}

/** One speaker's right to a room, when it has ended. */
export type VoiceEnd = { room: string; speaker: string };

/**
 * What must end at the voice service because of a change from one state of
 * the table to the next, whatever made it. Every write of the table compares
 * the two, so nothing that moves a seat has to remember its voice.
 */
export function endedVoice(before?: Game, after?: Game): VoiceEnd[] {
  const left = new Set((after ? grantsOf(after) : []).map((x) => x.speaker));
  return (before ? grantsOf(before) : [])
    .filter((x) => !left.has(x.speaker))
    .map(({ room, speaker }) => ({ room, speaker }));
}

/** The Storyteller's mutes, kept while a table meets in person. */
export const keptVoice = (g: Game) => {
  const { muted, quiet } = g.online?.voice ?? {};
  return muted || quiet
    ? { grants: [], ...(muted && { muted }), ...(quiet && { quiet }) }
    : undefined;
};

/**
 * Voice as one seat sees it: who is in the voice of its own conversation, by
 * the id each has there, and whether it may speak. No other conversation's
 * voice is in it, nor who is muted: only the Storyteller sees that.
 */
export function voiceView(g: Game, a: Actor, channel: string | null) {
  const voice = g.online?.voice;
  const own = channel ? grantsOf(g).filter((x) => x.channel === channel) : [];
  const speaking = squareOpen(g.phase) ? broadcaster(g) : undefined;
  return {
    /** A microphone may be turned on, as far as the Storyteller goes. */
    speak: !voiceMuted(g, a.id),
    /** Everyone in this conversation's voice, by seat and speaker id. */
    here: own.map(({ seat, speaker }) => ({ seat, speaker })),
    /** The Storyteller is speaking to everyone, under this speaker id. */
    ...(speaking && { broadcast: speaking.speaker }),
    /** The Storyteller alone: who is muted for this game. */
    ...(a.host && {
      control: {
        everyone: !!voice?.quiet,
        muted: g.players
          .filter((p) => voice?.muted?.includes(p.id))
          .map((p) => ({ id: p.id, name: p.name })),
        /** Players in voice anywhere at the table, never where. */
        joined: [
          ...new Set(
            grantsOf(g)
              .filter((x) => x.channel !== BROADCAST && x.seat !== 'host')
              .map((x) => x.seat),
          ),
        ],
      },
    }),
  };
}
