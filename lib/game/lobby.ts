import {
  newGame,
  newOnline,
  role,
  roleNameNow,
  type Game,
  type SessionRecap,
} from './types.ts';
import { assignAvatars, hostBackdrop, hostPicture } from './avatars.ts';
import { askListening } from './online/listening.ts';
import { squareTranscript } from './online/setting.ts';

export function recapOf(g: Game, ended: number): SessionRecap {
  const endedAt =
    g.gameEndedAt ??
    g.log.findLast((l) => l.text.startsWith('Game ended'))?.at ??
    ended;
  const square = squareTranscript(g);
  return {
    progression: g.progression,
    ranked: !!g.ranked,
    id: `${g.code}:${g.gameStartedAt ?? endedAt}`,
    ended: endedAt,
    started: g.gameStartedAt,
    number: g.sessionNumber ?? (g.recaps?.length ?? 0) + 1,
    winner: g.winner,
    script: g.script ?? ('horrors' as const),
    players: g.players
      .slice()
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({
        id: p.id,
        name: p.name,
        role: role(p.role)?.name ?? p.role,
        shown: role(p.shown)?.name ?? p.shown,
        roleId: p.role,
        team: role(p.role)?.team,
        seat: p.seat,
        avatar: p.avatar,
        ...(p.backdrop && { backdrop: p.backdrop }),
        alive: p.alive,
        notebook: g.notebooks?.[p.id],
      })),
    decisions: g.decisions ?? [],
    // The recap lists messages as text, so it doesn't keep their cards.
    messages: g.messages.map(({ card: _, ...m }) => m),
    votes: g.mvpVotes ?? {},
    hostName: g.hostName,
    hostAvatar: hostPicture(g),
    ...(hostBackdrop(g) && { hostBackdrop: hostBackdrop(g) }),
    ...(g.hms?.travelerWins?.length
      ? { travelerWins: [...g.hms.travelerWins] }
      : {}),
    ...(square ? { square } : {}),
    ...(g.automatic ? { storyteller: 'ai' as const } : {}),
    ...(g.automatic && g.phase === 'ended' && g.storyNotes?.length
      ? { storyNotes: structuredClone(g.storyNotes) }
      : {}),
  };
}

/** A kept recap, with each role under the name it goes by now. */
export const namedNow = (recap: SessionRecap): SessionRecap => ({
  ...recap,
  players: recap.players.map((p) => ({
    ...p,
    role: roleNameNow(p.role),
    ...(p.shown && { shown: roleNameNow(p.shown) }),
  })),
});

/**
 * The finished game whose MVP votes can still change: the last one, until
 * the next game starts. Returning to the lobby keeps it open.
 */
export function openVote(g: Game, now: number): string | undefined {
  if (g.phase === 'ended') return recapOf(g, now).id;
  return g.phase === 'lobby' ? g.recaps?.at(-1)?.id : undefined;
}

export function returnToLobby(g: Game, now: number) {
  const recap = recapOf(g, now);
  const fresh = newGame(g.code, g.hostName, {
    avatar: g.hostAvatar,
    backdrop: g.hostBackdrop,
  });
  // A table the server runs stays one, with the same organizer.
  if (g.automatic) fresh.automatic = { ...g.automatic };
  fresh.sandbox = g.sandbox;
  fresh.script = g.script;
  if (g.unrated) fresh.unrated = true;
  // The table stays online or in person; the next game's Village Square
  // starts a transcript of its own, with no restrictions carried over. An
  // offer to have public claims read stays, and every player is asked anew,
  // under the notice they were asked under before.
  if (g.online)
    fresh.online = {
      ...newOnline(),
      ...(g.online.listening && {
        listening: askListening(g.online.listening.terms),
      }),
    };
  if (g.rite)
    fresh.rite = {
      ...structuredClone(g.rite),
      status: 'dormant',
      squads: [],
      prepared: undefined,
      preparing: undefined,
      pendingRedeal: undefined,
      resolvedNight: 0,
      completedNight: undefined,
      infoNight: undefined,
      rewardApplied: undefined,
      refreshPlayers: undefined,
      lockUntil: undefined,
      windowEnd: undefined,
      seed: crypto.randomUUID(),
      epoch: crypto.randomUUID(),
    };
  fresh.timers = { ...g.timers };
  fresh.recaps = [...(g.recaps ?? []), structuredClone(recap)];
  fresh.sessionNumber = (recap.number ?? fresh.recaps.length) + 1;
  fresh.players = g.players
    .filter((p) => !p.departed)
    .sort((a, b) => a.seat - b.seat)
    // A seat keeps who sits in it and how they look. Everything a game
    // writes on a player starts again, including fields added later.
    .map((p) => ({
      id: p.id,
      name: p.name,
      seat: p.seat,
      ...(p.avatar === undefined ? {} : { avatar: p.avatar }),
      ...(p.backdrop === undefined ? {} : { backdrop: p.backdrop }),
      ...(p.deathEffect === undefined ? {} : { deathEffect: p.deathEffect }),
      ...(p.dummy === undefined ? {} : { dummy: p.dummy }),
      role: '',
      shown: '',
      alive: true,
      publicAlive: true,
      ghost: true,
      poisoned: false,
      protected: false,
      master: '',
      used: false,
      nightDeath: 0,
      notes: '',
    }));
  assignAvatars(fresh.players);
  for (const key of Object.keys(g))
    delete (g as unknown as Record<string, unknown>)[key];
  Object.assign(g, fresh);
  return 'Return everyone to the lobby. Seats and access are preserved for the next game.';
}

export const ROUND_ABANDONED =
  'The game was stopped and could not go on. Nobody won. You are back in the lobby.';
export const ROUND_CANCELLED =
  'The organizer cancelled this round because it could not go on. Nobody won and nothing was recorded. You are back in the lobby.';
export const CANCEL_STALE =
  'This round cannot be cancelled now. Look at the table again.';
export const CANCEL_UNCONFIRMED =
  'Tick the box to confirm that the round ends for everyone with no result.';

/**
 * Throws a round away. Everyone returns to the lobby with their seats and
 * nothing of the round is kept: no winner, no recap, no role, choice,
 * note or message, and nothing for a result to be worked out from. The
 * recaps of earlier games and the session count stay exactly as they
 * were. `text` is the one message the new lobby begins with; it says
 * nothing of who or what the round was waiting for.
 */
function discardRound(g: Game, now: number, text: string) {
  const recaps = g.recaps ?? [];
  const number = g.sessionNumber ?? recaps.length + 1;
  returnToLobby(g, now);
  g.recaps = recaps;
  g.sessionNumber = number;
  g.messages.push({
    id: crypto.randomUUID(),
    from: 'host',
    to: 'all',
    text,
    at: now,
    kind: 'info',
  });
}
/** Ends a game that stood stopped for its whole bound. */
export const abandonGame = (g: Game, now: number) =>
  discardRound(g, now, ROUND_ABANDONED);
/** Ends a round the organizer gave up once no retry was left. */
export const cancelRound = (g: Game, now: number) =>
  discardRound(g, now, ROUND_CANCELLED);
