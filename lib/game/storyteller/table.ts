// A table the server runs: who its organizer is, what the organizer may
// ask for and what the lobby still needs before a game can start. Nothing
// here reads a role, a choice or anything else a seat may not know.
import { assignAvatars, availableAvatar } from '../avatars.ts';
import type { DeathEffectId } from '../cosmetics.ts';
import { ratedChoice } from '../rated.ts';
import {
  minPlayers,
  seatLimit,
  newGame,
  newPlayer,
  type Actor,
  type Game,
} from '../types.ts';
import { automaticRiteIssue } from './rite.ts';

/** The name players see where a human table shows its Storyteller. */
export const AUTOMATIC_HOST_NAME = 'AI Storyteller';
/** Public lobbies always start on Standard. */
export const AUTOMATIC_SCRIPT = 'horrors';
export const automaticScript = (g: Game) =>
  g.automatic?.plus ? 'horrorsPlus' : AUTOMATIC_SCRIPT;

/**
 * Everything the organizer may ask for that another seat may not: turn the
 * Night Rite on or off for the next game, say whether it is rated, ask the
 * players whether the server may read public claims in it, start a game from
 * a ready lobby, ask the server to try again after it stopped itself, cancel
 * a round whose missing choice never came, and take a finished group back to
 * the lobby.
 * None of them reads or changes a role, a choice or a result.
 */
export const ORGANIZER_ACTIONS: readonly string[] = [
  'automaticRite',
  'setRanked',
  'automaticListening',
  'startAutomatic',
  'directorRetry',
  'cancelRound',
  'returnLobby',
];
export const ORGANIZER_ONLY = 'Only the table’s organizer can do that.';
export const NO_STORYTELLER =
  'The table runs itself in this game. That is not available.';

/**
 * Whether `actor` is the organizer of a table the server runs. The
 * organizer is a seat, never the Storyteller's credential or an observer,
 * and only while they still sit at the table.
 */
export function organizes(g: Game, actor: Actor): boolean {
  return (
    !actor.host &&
    !actor.observer &&
    !!g.automatic?.organizer &&
    g.automatic.organizer === actor.id &&
    g.players.some((p) => p.id === actor.id && !p.departed)
  );
}

/** The organizer's name, for everyone at the table, or '' once they left. */
export const organizerName = (g: Game) =>
  g.players.find((p) => p.id === g.automatic?.organizer && !p.departed)?.name ??
  '';

/**
 * A new lobby the server will run. Its maker joins it as an ordinary
 * player, with no seat yet, and is its organizer. `account` is the signed-in
 * account the organizer's rights stay bound to.
 */
export function newAutomaticGame(
  code: string,
  name: string,
  account: string,
  defaults?: { avatar: string; backdrop?: string; deathEffect: string },
) {
  const game = newGame(code, AUTOMATIC_HOST_NAME);
  game.script = AUTOMATIC_SCRIPT;
  const player = newPlayer(name, 0);
  if (defaults) {
    player.avatar = availableAvatar(defaults.avatar, game.players);
    if (defaults.backdrop) player.backdrop = defaults.backdrop;
    player.deathEffect = defaults.deathEffect as DeathEffectId;
  }
  game.players.push(player);
  assignAvatars(game.players);
  game.automatic = { organizer: player.id, account };
  return { game, player };
}

/** What a person is told about a table the server runs before they join. */
export type TableNotice = {
  storyteller: 'ai';
  /** The next game is not rated: it changes nobody's Elo. */
  casual: boolean;
  /** The most players a game is played with. */
  seats: number;
  /** The fewest players a game is played with. */
  minSeats: number;
  /** The table meets in the app (Online Play) and not in person. */
  online: boolean;
  /** The next game plays the Night Rite. */
  rite?: boolean;
  /** Players are asked whether the server may read their public claims. */
  asksToRead?: boolean;
};

/** The notice for a table the server runs; null at a table people run. */
export function tableNotice(g: Game): TableNotice | null {
  return g.automatic
    ? {
        storyteller: 'ai',
        casual: !ratedChoice(g),
        seats: seatLimit(g),
        minSeats: minPlayers(automaticScript(g)),
        online: !!g.online,
        ...(g.rite?.config.enabled && { rite: true }),
        ...(g.online?.listening && { asksToRead: true }),
      }
    : null;
}

/**
 * Why a lobby the server runs cannot start a game yet, in words every seat
 * may read, or '' when it can. Public tables use Standard. Controlled
 * Plus fixtures must opt in separately and have no Night Rite.
 */
export function automaticLobbyIssue(g: Game): string {
  if (!g.automatic) return 'This table has a Storyteller.';
  if (g.phase !== 'lobby') return 'The game has already started.';
  if (g.sandbox) return 'A Sandbox table cannot be run by the AI Storyteller.';
  if (g.script !== automaticScript(g))
    return 'The AI Storyteller runs Horrors of Fearville only.';
  if (g.roleDistribution || g.cursed !== undefined)
    return 'The AI Storyteller uses the standard role counts.';
  if (!organizerName(g))
    return 'The organizer has left, so no game can start at this table.';
  const players = g.players.filter((p) => !p.departed);
  if (players.some((p) => p.dummy)) return 'Every seat needs a real player.';
  const here = `${players.length} ${players.length === 1 ? 'is' : 'are'} here`;
  const min = minPlayers(g.script),
    max = seatLimit(g);
  if (players.length < min)
    return `At least ${min} players are needed: ${here}.`;
  if (players.length > max) return `At most ${max} players can play: ${here}.`;
  if (players.length !== g.players.length && g.script === 'horrorsPlus')
    return 'A seat has left the table.';
  const seats = players.map((p) => p.seat).sort((a, b) => a - b);
  if (seats.some((seat, i) => seat !== i + 1))
    return `Everyone needs a seat from 1 to ${players.length}, with no empty seat between.`;
  return automaticRiteIssue(g, players.length);
}
