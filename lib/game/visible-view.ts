import { hiddenChatSenders } from '../social/reports';
import { view } from './view';
import { withoutHiddenChat } from './blocked-chat.ts';
import type { Actor, Game } from './types';
// Block filtering precedes paging and hashing, for HTTP and socket views alike.
export async function visibleGame(game: Game, viewer: string) {
  return withoutHiddenChat(game, await hiddenChatSenders(game.code, viewer));
}
export async function tableView(
  game: Game,
  actor: Actor,
  version: number,
  now: number,
  sandboxHost = false,
  credentialViewer = actor.id,
  compactRecaps = false,
  /** The table object passes its cached blocks; others read D1. */
  blocked?: string[],
) {
  const hidden =
    blocked ?? (await hiddenChatSenders(game.code, credentialViewer));
  return {
    ...view(
      withoutHiddenChat(game, hidden),
      actor,
      version,
      now,
      sandboxHost,
      compactRecaps,
    ),
    blockedChatSenders: hidden,
  };
}
