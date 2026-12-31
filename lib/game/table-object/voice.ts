import { env } from 'cloudflare:workers';
import { voiceOpen } from '../../flags/catalog.ts';
import { readFlags } from '../../flags/flags';
import { adminAllowlist } from '../../admin/access';
import {
  errorResponse,
  logTableFault,
  requireThat,
} from '../../http/response.ts';
import {
  liveKit,
  voiceConfig,
  type VoiceProvider,
} from '../../voice/provider.ts';
import type {
  VoiceAnswer,
  VoicePlace,
  VoiceRequest,
} from '../../voice/frames.ts';
import { parseVoiceRequest } from '../../voice/frames.ts';
import {
  BROADCAST,
  emptyRoom,
  endedVoice,
  endSessions,
  endVoice,
  joinVoice,
  leaveVoice,
  type VoiceEnd,
} from '../online.ts';
import type { Game, VoiceGrant } from '../types';
import { commsContext, liveSessions } from './comms.ts';
import type { SocketSeat, TableContext } from './context.ts';
import { seated, type SeatCache } from './seats.ts';
import { closeIfKilled } from './square.ts';

// Voice at the table object: it hands a seat's own connection a pass to its
// conversation's room, and ends every right the game takes back at the voice
// service. Sound goes from a player's device to that service and never comes
// here. Nothing in play waits for the service: a pass is signed here, and
// ending one runs beside the table's queue, kept in storage until it is done.

const VOICE_OFF = 'Voice is not available right now. You can still write.';
const MOVED_ON = 'Your conversation has changed. Try again.';
/** How long the service's own answer about ended passes is believed. */
const READY_MS = 10 * 60_000;
const NOT_READY_MS = 10_000;
/** Tries to end one speaker before everyone moves to another room. */
const TRIES_BEFORE_MOVING = 2;
const RETRY_MS = 2_000;
const LONGEST_RETRY_MS = 60_000;
/**
 * Longer than one try at the service can take. While one runs, the alarm only
 * stands by for the case that the table restarts in the middle of it.
 */
const TRY_MS = 15_000;
/** Rounds to wait for views at a table that changes all the time. */
const ROUNDS = 5;
/**
 * After this it is asked no more. The passes ran out long ago, and a service
 * out of reach for this long carries no call.
 */
const GIVE_UP_MS = 6 * 60 * 60_000;
/** Requests to the service at the same time. */
const TOGETHER = 10;

/** A right that has ended here and must end at the service. */
export type PendingEnd = VoiceEnd & { at: number; tries: number; due: number };

/** What the table keeps to talk to the voice service. */
export class VoiceDesk {
  /** Null where this environment has no voice service. */
  provider: VoiceProvider | null;
  private answer?: { ok: boolean; at: number };
  private asking?: Promise<boolean>;
  ending = false;
  constructor(provider: VoiceProvider | null) {
    this.provider = provider;
  }
  /** The service failed an ended right: ask it again before the next pass. */
  doubt() {
    this.answer = undefined;
  }
  /**
   * The service answers and really refuses an ended pass. Without that a
   * removed player could come back with an old one, so there is no voice.
   */
  ready(now = Date.now()): Promise<boolean> {
    const { provider, answer } = this;
    if (!provider) return Promise.resolve(false);
    if (answer && now - answer.at < (answer.ok ? READY_MS : NOT_READY_MS))
      return Promise.resolve(answer.ok);
    return (this.asking ??= provider
      .revokes(now)
      .catch(() => false)
      .then((ok) => {
        this.answer = { ok, at: now };
        this.asking = undefined;
        return ok;
      }));
  }
}
export function voiceDesk(): VoiceDesk {
  const config = voiceConfig(env as unknown as Record<string, unknown>);
  return new VoiceDesk(config && liveKit(config));
}

/** The seats whose account may not communicate now. */
const mutedSeats = (facts: SeatCache, now: number) =>
  facts.rows
    .filter((row) => !!row.muted_until && row.muted_until > now)
    .map((row) => (row.host ? 'host' : row.player));

/** Writes a change of voice as a socket action is: the table first, D1 after. */
async function keep(this: TableContext, next: Game, now: number) {
  const background = this.background;
  this.background = true;
  try {
    await this.commit(next, undefined, 'voice', now);
  } finally {
    this.background = background;
  }
}

/**
 * Every view of the table as it is now has left. A change that comes meanwhile
 * takes the place of a view still waiting, so its own is waited for as well.
 */
async function told(this: TableContext) {
  for (let round = 0; round < ROUNDS; round++) {
    const seen = this.meta?.version;
    await this.queue.run(async () => undefined);
    await this.pushes.run(async () => undefined);
    if (this.meta?.version === seen) return;
  }
}

/** Gives the seat its place in voice, and its pass once everyone was told. */
async function join(
  this: TableContext,
  seat: SocketSeat,
  code: string,
  request: VoiceRequest,
): Promise<VoicePlace> {
  requireThat(voiceOpen(await readFlags()), VOICE_OFF);
  const { voice } = this;
  requireThat(await voice.ready(), VOICE_OFF);
  const now = Date.now();
  const grant = await this.queue.run(async (): Promise<VoiceGrant> => {
    const next = structuredClone(await this.current(code, seat.actor));
    const facts = await this.tableFacts(code, seat.actor.credentialHash);
    requireThat(next.online, 'Online Play is off at this table.');
    requireThat(
      request.transcript === next.online!.transcript,
      'That conversation belongs to an earlier game.',
    );
    const live = liveSessions(this.ctx);
    // It may have closed while the service was asked. Its own end has run by
    // now, so nothing would take this place back.
    requireThat(!!seat.session && live.has(seat.session), MOVED_ON);
    endSessions(next, live, now);
    const given = joinVoice(
      next,
      seat.actor,
      request.channel,
      commsContext(facts, seat.actor, seat.session, now),
    );
    await keep.call(this, next, now);
    return given;
  });
  // Every view that shows the arrival has left before the pass does, so
  // nobody is heard, and nobody listens, before they are seen to be there.
  await told.call(this);
  // The game may have moved on meanwhile. The pass carries the time of the
  // right it belongs to, so one that ends now is refused by the service too.
  requireThat(
    this.game?.online?.voice?.grants.some((x) => x.speaker === grant.speaker),
    MOVED_ON,
  );
  return {
    url: voice.provider!.url,
    pass: await voice.provider!.pass(
      {
        room: grant.room,
        speaker: grant.speaker,
        publish: grant.speak,
        // The Storyteller's broadcast brings no sound back.
        listen: grant.channel !== BROADCAST || !grant.speak,
      },
      now,
    ),
    channel: grant.channel,
    speaker: grant.speaker,
    speak: grant.speak,
  };
}

async function leave(
  this: TableContext,
  seat: SocketSeat,
  code: string,
  request: VoiceRequest,
): Promise<void> {
  await this.queue.run(async () => {
    const next = structuredClone(await this.current(code, seat.actor));
    if (leaveVoice(next, seat.actor, seat.session, request.channel))
      await keep.call(this, next, Date.now());
  });
}

/**
 * A `voice` frame from a socket: join the voice of the seat's conversation, or
 * leave it. The answer, with the pass, goes to this connection alone.
 */
export async function voiceMethod(
  this: TableContext,
  socket: WebSocket,
  frame: unknown,
): Promise<void> {
  const request = parseVoiceRequest(frame);
  if (!request) {
    socket.close(1008, 'Invalid table message.');
    return;
  }
  const { id } = request;
  let answer: VoiceAnswer;
  try {
    const seat = socket.deserializeAttachment() as SocketSeat;
    requireThat(seat.actor.credentialHash && !seat.actor.observer, 'AUTH');
    this.voiceLimiter.count(seat.actor.credentialHash!);
    const code = seat.code ?? this.meta?.code ?? this.parts.load()?.meta.code;
    requireThat(code, 'AUTH');
    if (request.leave) {
      await leave.call(this, seat, code!, request);
      answer = { type: 'voice', id, ok: true, left: true };
    } else {
      await closeIfKilled.call(this, code!);
      const given = await join.call(this, seat, code!, request);
      answer = { type: 'voice', id, ok: true, ...given };
    }
  } catch (error) {
    const response = errorResponse(error, 'GameTable.voice');
    const body = (await response.json()) as { error: string };
    answer = { type: 'voice', id, ok: false, error: body.error };
  }
  try {
    socket.send(JSON.stringify(answer));
  } catch {
    /* The connection is gone, and its place in voice goes with it. */
  }
}

/**
 * Ends the voice of whoever may no longer have it by the table's records: a
 * connection that is closed or whose seat was taken back, and an account that
 * may not communicate. `notify` and the alarm ask; the game's own rules have
 * already run. Never throws: play does not stop over voice.
 */
export async function endVoiceByRecords(
  this: TableContext,
  now: number,
): Promise<boolean> {
  if (!this.game?.online?.voice?.grants.length) return false;
  try {
    const { code } = this.game;
    const facts = await this.tableFacts(code),
      allowlist = adminAllowlist();
    const live = new Set<string>();
    for (const socket of this.ctx.getWebSockets()) {
      const seat = socket.deserializeAttachment() as SocketSeat | null;
      if (
        seat?.session &&
        seated(facts.rows, seat.actor, this.game, now, allowlist)
      )
        live.add(seat.session);
    }
    const next = structuredClone(this.game);
    if (!endVoice(next, live, mutedSeats(facts, now))) return false;
    await keep.call(this, next, now);
    return true;
  } catch (error) {
    logTableFault(error, 'GameTable.voice', this.game?.code);
    return false;
  }
}

/** The ends still owed after a write: those kept, and those it brings. */
export function owedEnds(
  owed: readonly PendingEnd[] = [],
  before: Game | undefined,
  after: Game | undefined,
  now: number,
): PendingEnd[] | undefined {
  const ended = endedVoice(before, after).map((end) => ({
    ...end,
    at: now,
    tries: 0,
    // Asked at once; the alarm asks again should the table restart first.
    due: now + RETRY_MS,
  }));
  const all = [...owed, ...ended];
  return all.length ? all : undefined;
}

/** When the table must wake to try again, if it owes the service an end. */
export function nextEnd(
  owed: readonly PendingEnd[] = [],
  trying: boolean,
  now: number,
): number | undefined {
  if (!owed.length) return undefined;
  const due = Math.min(...owed.map((end) => end.due));
  return trying ? Math.max(due, now + TRY_MS) : due;
}

/** One request for one end; whether the service confirmed it. */
async function endOne(
  provider: VoiceProvider,
  end: VoiceEnd,
): Promise<boolean> {
  try {
    await provider.end(end.room, end.speaker, Date.now());
    return true;
  } catch {
    // The reason is the service's own and changes nothing: it is asked again.
    return false;
  }
}

/** What is kept of the ends just tried. */
function settled(
  owed: readonly PendingEnd[],
  tried: readonly { end: VoiceEnd; done: boolean }[],
  now: number,
): PendingEnd[] {
  return owed.flatMap((end) => {
    const result = tried.find((x) => x.end.speaker === end.speaker);
    if (!result) return [end];
    if (result.done || now - end.at > GIVE_UP_MS) return [];
    const tries = end.tries + 1;
    const pause = Math.min(LONGEST_RETRY_MS, RETRY_MS * 2 ** (tries - 1));
    return [{ ...end, tries, due: now + pause }];
  });
}

/**
 * Tells the voice service about every right that has ended, beside the
 * table's queue. What it does not confirm stays in the table's storage and is
 * tried again by the alarm. While one speaker cannot be put out of a room,
 * the others are moved to a new one, which that speaker has no pass for.
 */
export function flushVoiceMethod(this: TableContext): void {
  const { voice } = this;
  const due = (now: number) =>
    (this.meta?.voiceEnds ?? []).filter((end) => !end.tries || end.due <= now);
  if (voice.ending || !due(Date.now()).length) return;
  voice.ending = true;
  const run = async () => {
    for (let more = true; more;) {
      const batch = due(Date.now()).slice(0, TOGETHER);
      // Where voice was taken out of the environment nothing can be told.
      const tried = await Promise.all(
        batch.map(async (end) => ({
          end,
          done: !voice.provider || (await endOne(voice.provider, end)),
        })),
      );
      if (tried.some((end) => !end.done)) voice.doubt();
      await this.queue.run(async () => {
        const now = Date.now();
        // Gone meanwhile: `endAllVoice` has whatever was left.
        more = voice.ending = false;
        if (!this.meta || !this.game) return;
        const left = settled(this.meta.voiceEnds ?? [], tried, now);
        this.meta = { ...this.meta, voiceEnds: left.length ? left : undefined };
        this.parts.save(this.game, this.meta);
        // Known before the alarm is set below, which goes by it, and before a
        // write that ends another right, which starts anew.
        more = voice.ending = due(now).length > 0;
        const next = structuredClone(this.game);
        const stuck = left.filter((end) => end.tries >= TRIES_BEFORE_MOVING);
        if (stuck.filter((end) => emptyRoom(next, end.room)).length)
          await keep.call(this, next, now);
        else await this.schedule();
      });
    }
  };
  this.ctx.waitUntil(
    run().catch((error) => {
      voice.ending = false;
      logTableFault(error, 'GameTable.voice', this.meta?.code);
    }),
  );
}

/**
 * The table is going, and its storage with it: every right to its voice ends
 * now, with a few tries and nothing kept.
 */
export function endAllVoice(
  provider: VoiceProvider | null,
  game: Game | undefined,
  owed: readonly PendingEnd[] = [],
): Promise<unknown> {
  const ends = [...owed, ...endedVoice(game, undefined)];
  if (!provider) return Promise.resolve();
  return Promise.all(
    ends.map(async (end) => {
      for (let tries = 0; tries < 3; tries++)
        if (await endOne(provider, end)) return;
    }),
  );
}
