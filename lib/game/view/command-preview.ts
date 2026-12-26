// What a previewed night command would tell its players, or the dawn its
// choices lead to. Host only: a player has no command to preview, and a
// preview is never kept.
import { nameOf } from '../engine.ts';
import { dawnChoices, dawnPlan } from '../engine/announce.ts';
import type { DawnPlan } from '../dawn-plan.ts';
import type { Actor, Command, Game } from '../types.ts';

export type CommandPreview = {
  /** The private messages it would send, word for word. */
  messages?: { to: string; name: string; text: string }[];
  /** It would tell the player something that is not true. */
  untrue?: boolean;
  /** The dawn its choices lead to, with what they still have to settle. */
  dawn?: DawnPlan | null;
};

export function commandPreview(
  before: Game,
  after: Game,
  viewer: Actor,
  c: Command,
  now: number,
): CommandPreview {
  if (viewer.host && c.action === 'announceDawn')
    return { dawn: dawnPlan(before, dawnChoices(c), now) };
  if (!viewer.host || c.action !== 'night') return {};
  const sent = new Set(before.messages.map((m) => m.id));
  return {
    messages: after.messages
      .filter((m) => !sent.has(m.id))
      .map((m) => ({ to: m.to, name: nameOf(after, m.to), text: m.text })),
    untrue: !!after.nightResults?.[String(c.task)]?.untrue,
  };
}
