import type { GameView } from '@/lib/game/view';

// The Storyteller's conversations: Everyone and one per player, each with
// its latest message and unread count, unread first and then the most
// recent. Pinned conversations lead within each of those two groups.

type Message = GameView['messages'][number];
type Seat = Pick<
  GameView['players'][number],
  'id' | 'name' | 'avatar' | 'departed' | 'alive'
> & { role?: string };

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

/** The first line of a message, for a conversation's preview. */
export const firstLine = (text: string) => text.split('\n', 1)[0].trim();
