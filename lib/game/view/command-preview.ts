// What a previewed night command would tell its players. Host only: a player
// has no command to preview, and a preview is never kept.
import { nameOf } from '../engine.ts';
import type { Actor, Command, Game } from '../types.ts';

export type CommandPreview = {
  /** The private messages it would send, word for word. */
  messages?: { to: string; name: string; text: string }[];
  /** It would tell the player something that is not true. */
  untrue?: boolean;
};

export function commandPreview(
  before: Game,
  after: Game,
  viewer: Actor,
  c: Command,
): CommandPreview {
  if (!viewer.host || c.action !== 'night') return {};
  const sent = new Set(before.messages.map((m) => m.id));
  return {
    messages: after.messages
      .filter((m) => !sent.has(m.id))
      .map((m) => ({ to: m.to, name: nameOf(after, m.to), text: m.text })),
    untrue: !!after.nightResults?.[String(c.task)]?.untrue,
  };
}
