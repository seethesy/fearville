import type { Actor, Command, Game } from '../types.ts';
import { clean, requireThat } from './shared.ts';

/**
 * How far each side has read a player's conversation with the Storyteller:
 * the time of the newest message from the other side they had open. Everyone
 * else at the table, and an admin watching it, never learns that anyone read
 * anything.
 */
export type ReadTimes = { host?: number; player?: number };

/** The conversation, side and time a `readMessages` command names. */
function readUpTo(g: Game, actor: Actor, c: Command) {
  // The AI Storyteller reads nothing, so its tables keep no read times.
  requireThat(
    !g.automatic && !g.director,
    'Nobody reads messages at this table.',
  );
  const player = actor.host ? clean(c.player) : actor.id;
  const read = g.messages.find(
    (m) =>
      m.id === c.message &&
      (actor.host
        ? m.from === player && m.to === 'host'
        : m.from === 'host' && m.to === player),
  );
  // Announcements and a Medium's channel are not private messages between a
  // player and the Storyteller, and nobody marks their own message.
  requireThat(
    read && g.players.some((p) => p.id === player),
    'That message is not here to read.',
  );
  return {
    player,
    side: actor.host ? ('host' as const) : ('player' as const),
    at: read!.at,
  };
}

/** Whether the table already holds what this command would mark as read. */
export function alreadyRead(g: Game, actor: Actor, c: Command): boolean {
  const { player, side, at } = readUpTo(g, actor, c);
  return (g.messageReads?.[player]?.[side] ?? -1) >= at;
}

/** Marks a private conversation as read up to one message. Never goes back. */
export function readMessages(g: Game, actor: Actor, c: Command): string {
  const { player, side, at } = readUpTo(g, actor, c);
  const times = ((g.messageReads ??= {})[player] ??= {});
  times[side] = Math.max(times[side] ?? 0, at);
  return 'Read.';
}

/**
 * The read times one viewer may see: a player's own conversation, or every
 * player's for the Storyteller.
 */
export function visibleReads(g: Game, a: Actor): Record<string, ReadTimes> {
  if (a.observer || g.automatic || g.director) return {};
  if (a.host) return g.messageReads ?? {};
  const own = g.messageReads?.[a.id];
  return own ? { [a.id]: own } : {};
}
