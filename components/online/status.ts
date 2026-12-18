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
