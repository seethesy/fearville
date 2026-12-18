import type { OnlineView } from '@/lib/game/online';

/**
 * One line that tells a seat where its conversation is at an Online Play
 * table, and why it cannot speak when it cannot.
 */
export function squareStatus(online: OnlineView): string {
  if (online.place === 'house')
    return online.reservation
      ? 'Your place in a house is held. The Village Square stays closed to you until you leave the house or the 30 seconds pass.'
      : 'You are in a house. The Village Square is closed to you until you leave it.';
  if (online.place === 'none')
    return online.square.history
      ? 'The Village Square is quiet for the night. What was said stays readable, and it opens again at dawn.'
      : 'The Village Square is closed to this seat.';
  if (online.restricted)
    return 'The Storyteller has restricted your chat for this game. You can still read the Village Square.';
  if (!online.square.send)
    return 'Chat is muted for this account. You can still read the Village Square.';
  return 'The whole table talks here. Everything said in the Village Square is public to the table.';
}

/** The words that tell a seat who reads what it writes in a conversation. */
export type ChatWords = {
  /** Names the message log for screen readers. */
  log: string;
  /** The composer's label: where the message goes. */
  label: string;
  /** Who reads it, under the composer. */
  audience: string;
  /** The send button. */
  send: string;
  empty: string;
};

/** The Village Square is public, and its composer says so. */
export const SQUARE_WORDS: ChatWords = {
  log: 'Village Square messages',
  label: 'Message the Village Square',
  audience: 'Everyone at the table reads this.',
  send: 'Send to everyone',
  empty: 'Nothing has been said in the Village Square yet.',
};

/** A house is private to those inside now, and its composer says so. */
export function houseWords(place: string): ChatWords {
  return {
    log: `Messages in ${place}`,
    label: `Message ${place}`,
    audience:
      'Only the people in this house right now read this. Nothing is kept once you leave, unless someone reports a message: that one message is kept for moderators.',
    send: 'Send to this house',
    empty:
      'Nothing has been said since you came in. A visit starts blank: nothing from before it is shown.',
  };
}

/** Said before the button that reports a house message. */
export const HOUSE_REPORT_WARNING =
  'Sending this report keeps this one message for moderators after everyone has left the house. Only this message: nothing else said in the house is kept.';

/** Said before the button that reports a seat's conduct. */
export const CONDUCT_REPORT_NOTE =
  'This report is your own account of what happened. Nothing is recorded: no message, voice or other content is attached to it.';

/** The other seats at the table, to pick who a conduct report is about. */
export function reportableSeats(game: {
  me: string;
  host: boolean;
  hostName: string;
  players: readonly { id: string; name: string; departed?: boolean }[];
}): { value: string; label: string }[] {
  return [
    ...(game.host
      ? []
      : [{ value: 'host', label: `${game.hostName} (Storyteller)` }]),
    ...game.players
      .filter((p) => p.id !== game.me && !p.departed)
      .map((p) => ({ value: p.id, label: p.name })),
  ];
}

/**
 * The house conversation a tab shows, or null when it shows none. A visit
 * belongs to one connection (`session`), so the seat's other tabs, a tab
 * whose connection is down and a seat whose place is only held show no
 * conversation. `visit` is the conversation's key: another visit, also to
 * the same house, is another conversation, which starts blank with no
 * draft. `muted` is the table's word on the account's mute.
 */
export function housePane(
  online: OnlineView,
  me: string,
  session: string | undefined,
  muted: boolean,
) {
  const visit = online.visit;
  if (!visit || !session || visit.session !== session) return null;
  const house = online.directory?.houses.find((h) => h.id === visit.house);
  if (!house) return null;
  return {
    visit: visit.id,
    house: house.id,
    words: houseWords(house.owner.id === me ? 'your house' : house.name),
    /** Why this seat reads the house and cannot speak in it. */
    status: online.restricted
      ? 'The Storyteller has restricted your chat for this game. You can still read what is said in this house.'
      : muted
        ? 'Chat is muted for this account. You can still read what is said in this house.'
        : undefined,
  };
}

/**
 * The knocks a tab offers to answer: those at the house this very
 * connection is in. The table takes an answer only from the owner on the
 * visit's own connection, so the seat's other tabs and a seat whose place
 * is only held are offered none.
 */
export function answerableKnocks(
  online: OnlineView,
  session: string | undefined,
) {
  const visit = online.visit;
  return visit && session && visit.session === session
    ? (online.directory?.knocks ?? [])
    : [];
}

/** How a seat is named beside what it said. */
export function speakerName(
  players: readonly { id: string; name: string }[],
  seat: string,
) {
  return seat === 'host'
    ? 'Storyteller'
    : (players.find((p) => p.id === seat)?.name ?? 'Former player');
}

/**
 * What the Village Square pane shows a seat: whether it reads the
 * conversation, whether it gets the composer, and the status line. A seat
 * that reads but cannot speak (night, a muted account, a restricted seat)
 * finds the line where the composer would be. `muted` is the table's word
 * on the account's mute, which the view does not carry.
 */
export function squarePane(online: OnlineView, muted: boolean) {
  const seat = muted
    ? { ...online, square: { ...online.square, send: false } }
    : online;
  return {
    status: squareStatus(seat),
    reading: seat.square.history,
    speaking: seat.place === 'square' && seat.square.send,
  };
}
