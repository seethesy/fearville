import type { Game, Message } from './types.ts';
// Drops chat from blocked senders, in the live feed and in every earlier
// game's recap. System and public messages stay.
export function withoutHiddenChat(game: Game, hidden: string[]): Game {
  if (!hidden.length) return game;
  const keep = (m: Message) => !(m.kind === 'chat' && hidden.includes(m.from));
  return {
    ...game,
    messages: game.messages.filter(keep),
    ...(game.recaps
      ? {
          recaps: game.recaps.map((r) =>
            r.messages ? { ...r, messages: r.messages.filter(keep) } : r,
          ),
        }
      : {}),
  };
}
