'use client';
import type { GameView } from '@/lib/game/view';
import { useMessagePreferences } from './message-preferences';
import { unreadMessages } from './message-threads';
export function MessageBadge({ game }: { game: GameView }) {
  const { prefs } = useMessagePreferences(game.code, game.me);
  const count = unreadMessages(game, prefs.read);
  return count ? (
    <span className="message-badge" aria-label={`${count} unread messages`}>
      {count}
    </span>
  ) : null;
}
