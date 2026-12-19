import {
  newGame,
  newOnline,
  role,
  type Game,
  type SessionRecap,
} from './types.ts';
import { assignAvatars } from './avatars.ts';

export function recapOf(g: Game, ended: number): SessionRecap {
  const endedAt =
    g.gameEndedAt ??
    g.log.findLast((l) => l.text.startsWith('Game ended'))?.at ??
    ended;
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
        alive: p.alive,
        notebook: g.notebooks?.[p.id],
      })),
    decisions: g.decisions ?? [],
    messages: g.messages,
    votes: g.mvpVotes ?? {},
    ...(g.hms?.travelerWins?.length
      ? { travelerWins: [...g.hms.travelerWins] }
      : {}),
    ...(g.online ? { square: g.online.transcript } : {}),
  };
}

export function returnToLobby(g: Game, now: number) {
  const recap = recapOf(g, now);
  const fresh = newGame(g.code, g.hostName);
  // A table the server runs stays one, with the same organizer.
  if (g.automatic) fresh.automatic = { ...g.automatic };
  fresh.sandbox = g.sandbox;
  fresh.script = g.script;
  fresh.ranked = g.ranked;
  // Online Play stays on for the table; the next game's Village Square
  // starts a transcript of its own, with no restrictions carried over.
  if (g.online) fresh.online = newOnline();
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

/**
 * Ends a game that cannot go on. Everyone returns to the lobby with their
 * seats, and nothing of the game is kept: no winner, no recap and nothing
 * for a result to be worked out from.
 */
export function abandonGame(g: Game, now: number) {
  const recaps = g.recaps ?? [];
  const number = g.sessionNumber ?? recaps.length + 1;
  returnToLobby(g, now);
  g.recaps = recaps;
  g.sessionNumber = number;
  g.messages.push({
    id: crypto.randomUUID(),
    from: 'host',
    to: 'all',
    text: 'The game was stopped and could not go on. Nobody won. You are back in the lobby.',
    at: now,
    kind: 'info',
  });
}
