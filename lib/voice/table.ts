import { houseChannel, SQUARE } from '../game/online/access.ts';
import type { GameView } from '../game/view.ts';
import type { VoiceTable } from './call.ts';

/**
 * What a seat's view says about its voice, for the open connection `session`.
 * A house visit belongs to one connection, so another tab of the same seat
 * hears nothing of it. Null at a table without voice.
 */
export function voiceTable(
  game: Pick<GameView, 'me' | 'host' | 'online' | 'blockedChatSenders'>,
  session: string | undefined,
): VoiceTable | null {
  const { online } = game;
  if (!online?.voice) return null;
  const { voice, visit, place, transcript } = online;
  const here = !!visit && visit.session === session;
  return {
    me: game.me,
    host: game.host,
    transcript,
    session,
    channel: here
      ? houseChannel(visit.house)
      : place === 'square'
        ? SQUARE
        : null,
    ...(here && { visit: visit.id }),
    speak: voice.speak,
    here: voice.here,
    broadcast: voice.broadcast,
    blocked: game.blockedChatSenders ?? [],
  };
}
