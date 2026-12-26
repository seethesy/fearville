import type { Actor, Command, Game } from '../types.ts';
import { clean, message, nameOf, requireThat } from './shared.ts';

/**
 * The conversations a message goes into. A player writes to the Storyteller,
 * or to the other player in the Medium's channel while it is open. The
 * Storyteller writes to one player, to several (a list of ids) or to `all`.
 */
function recipients(g: Game, actor: Actor, to: unknown): string[] {
  const channel = g.hms?.channel;
  if (
    to === 'channel' &&
    channel &&
    g.phase === 'night' &&
    (actor.id === channel.a || actor.id === channel.b)
  )
    return ['channel:' + channel.id];
  if (!actor.host) return ['host'];
  return Array.isArray(to)
    ? [...new Set(to.map((id) => clean(id)))]
    : [clean(to)];
}

/** One message, kept once in every conversation it goes into. */
export function sendChat(
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
): string {
  const to = recipients(g, actor, c.to);
  const channel = to[0]?.startsWith('channel:');
  const seated = (id: string) =>
    g.players.some((p) => p.id === id && !p.departed);
  requireThat(
    to.length > 1
      ? to.every(seated)
      : channel || to[0] === 'host' || to[0] === 'all' || seated(to[0]),
    'Choose a recipient.',
  );
  // Nobody reads a message to the Storyteller at a table the server
  // runs, so none is taken.
  requireThat(
    !g.automatic || channel,
    'Nobody reads messages to the Storyteller at this table.',
  );
  const text = clean(c.text, 4000);
  requireThat(text, 'Write a message.');
  if (c.messageId !== undefined) {
    requireThat(
      typeof c.messageId === 'string' && /^[a-f0-9-]{36}$/i.test(c.messageId),
      'Invalid message identifier.',
    );
    const previous = g.messages.find((m) => m.id === c.messageId);
    if (previous) {
      requireThat(
        previous.from === actor.id &&
          previous.to === to[0] &&
          previous.text === text,
        'Message identifier already used.',
      );
      return 'Message sent.';
    }
  }
  const first = g.messages.length;
  for (const id of to) message(g, id, text, now, 'chat', actor.id);
  // The client's id makes a retry find this message instead of sending it
  // twice, in the Medium's channel too.
  if (typeof c.messageId === 'string') g.messages[first].id = c.messageId;
  if (channel) return 'Message sent through the Medium’s channel.';
  const names = to.map((id) =>
    id === 'all'
      ? 'everyone'
      : id === 'host'
        ? 'the Storyteller'
        : nameOf(g, id),
  );
  return `Send this message to ${names.join(', ')}:\n${text}`;
}
