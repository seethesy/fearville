import type { GameView } from '@/lib/game/view';

// The conversations each side of the table sees, each with its latest message
// and unread count.

type Message = GameView['messages'][number];
type Seat = Pick<
  GameView['players'][number],
  'id' | 'name' | 'avatar' | 'departed' | 'alive'
> & { backdrop?: string } & { role?: string };

export type Conversation = {
  /** `all` for Everyone, otherwise the player's id. */
  id: string;
  name: string;
  seat?: Seat;
  last?: Message;
  unread: number;
  pinned: boolean;
};

/** Whether a message belongs to a conversation, as its thread shows it. */
export const inConversation = (m: Message, id: string) =>
  id === 'all' ? m.to === 'all' : m.to === id || m.from === id;

/**
 * The messages the viewer can open now: a Medium's channel lasts for its own
 * night, and a player sees no chat from somebody they blocked.
 */
export const openMessages = (
  game: Pick<GameView, 'host' | 'phase' | 'channel' | 'blockedChatSenders'>,
  messages: readonly Message[],
) =>
  messages.filter(
    (m) =>
      !(m.kind === 'chat' && game.blockedChatSenders?.includes(m.from)) &&
      (!m.to.startsWith('channel:') ||
        (game.phase === 'night' &&
          (game.host || m.to === 'channel:' + game.channel?.id))),
  );

type Reads = Pick<
  GameView,
  'host' | 'me' | 'messageReads' | 'storyteller' | 'observer'
>;
/**
 * A private conversation between a player and the Storyteller: who the two
 * are, and how far each has read. Nothing for announcements, a Medium's
 * channel, a table the AI Storyteller runs, or an admin looking on.
 */
function privateReads(game: Reads, conversation: string) {
  if (game.storyteller || game.observer) return null;
  if (!game.host && conversation !== 'host') return null;
  const other = conversation;
  const times = game.messageReads?.[game.host ? other : game.me];
  return game.host
    ? { other, mine: times?.host, theirs: times?.player }
    : { other, mine: times?.player, theirs: times?.host };
}

/** The last of the viewer's own messages that the other person has read. */
export function lastSeen(
  game: Reads,
  conversation: string,
  messages: readonly Message[],
): string | undefined {
  const reads = privateReads(game, conversation);
  const theirs = reads?.theirs;
  if (!reads || theirs === undefined) return undefined;
  return messages.findLast(
    (m) => m.from === game.me && m.to === reads.other && m.at <= theirs,
  )?.id;
}

/** The newest message from the other person the table has no mark for yet. */
export function toMarkRead(
  game: Reads,
  conversation: string,
  messages: readonly Message[],
): string | undefined {
  const reads = privateReads(game, conversation);
  const newest =
    reads &&
    messages.findLast((m) => m.from === reads.other && m.to === game.me);
  return newest && newest.at > (reads.mine ?? -1) ? newest.id : undefined;
}

/** Unread messages in all of the viewer's conversations together. */
export const unreadMessages = (
  game: Pick<
    GameView,
    'host' | 'phase' | 'channel' | 'blockedChatSenders' | 'messages' | 'me'
  > & { players: readonly { id: string }[] },
  read: readonly string[],
) =>
  openMessages(game, game.messages).filter(
    (m) =>
      !read.includes(m.id) &&
      // The Storyteller's conversations are with the players at the table.
      (game.host
        ? game.players.some((p) => p.id === m.from)
        : m.from !== game.me),
  ).length;

/**
 * The Storyteller's conversations: Everyone and one per player, unread first
 * and then the most recent. Pinned conversations lead within each of those
 * two groups.
 */
export function conversationRows(
  players: readonly Seat[],
  messages: readonly Message[],
  prefs: { read: readonly string[]; pins: readonly string[] },
): Conversation[] {
  const rows: Conversation[] = [
    { id: 'all', name: 'Everyone' },
    ...players.map((p) => ({ id: p.id, name: p.name, seat: p })),
  ].map((c) => ({
    ...c,
    last: messages.filter((m) => inConversation(m, c.id)).at(-1),
    // Only a player writes into their own conversation.
    unread: messages.filter(
      (m) => m.from === c.id && !prefs.read.includes(m.id),
    ).length,
    pinned: prefs.pins.includes(c.id),
  }));
  return rows
    .map((row, order) => ({ row, order }))
    .sort(
      (a, b) =>
        Number(b.row.unread > 0) - Number(a.row.unread > 0) ||
        Number(b.row.pinned) - Number(a.row.pinned) ||
        (b.row.last?.at ?? 0) - (a.row.last?.at ?? 0) ||
        a.order - b.order,
    )
    .map(({ row }) => row);
}

/** A player's conversations: `host`, `all` and `channel` while it is open. */
export type PlayerConversation = 'host' | 'all' | 'channel';

/** The conversation a message a player received or wrote belongs to. */
export const playerConversation = (m: Message): PlayerConversation =>
  m.to.startsWith('channel:') ? 'channel' : m.to === 'all' ? 'all' : 'host';

/**
 * A player's conversations: the Storyteller, the table's announcements, then
 * the Medium's channel for the two players in it while it is open.
 */
export function playerRows(
  me: string,
  channel: boolean,
  messages: readonly Message[],
  read: readonly string[],
) {
  const ids: PlayerConversation[] = channel
    ? ['host', 'all', 'channel']
    : ['host', 'all'];
  return ids.map((id) => {
    const own = messages.filter((m) => playerConversation(m) === id);
    return {
      id,
      last: own.at(-1),
      unread: own.filter((m) => m.from !== me && !read.includes(m.id)).length,
    };
  });
}

/** The first line of a message, for a conversation's preview. */
export const firstLine = (text: string) => text.split('\n', 1)[0].trim();
