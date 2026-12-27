'use client';
import { useEffect, useRef } from 'react';
import type { useMessagePreferences } from '@/components/message-preferences';
import { toMarkRead } from '@/components/message-threads';
import { useTableActions } from '@/hooks/use-table-actions';
import type { GameView } from '@/lib/game/view';

type Message = GameView['messages'][number];

/**
 * Marks the open conversation's messages as read while it is on screen: not
 * while another page shows, and not while the app is in the background. This
 * device keeps which ones, for the unread counts. The table is told how far a
 * private conversation was read, for the mark the other person sees.
 */
export function useMarkRead({
  game,
  open,
  messages,
  prefs,
  update,
}: {
  game: GameView;
  /** The conversation on screen, or empty. */
  open: string;
  messages: Message[];
} & ReturnType<typeof useMessagePreferences>) {
  const actionFetch = useTableActions();
  const me = game.me;
  const last = messages.at(-1)?.id;
  const newest = open ? toMarkRead(game, open, messages) : undefined;
  const told = useRef('');
  useEffect(() => {
    if (!open) return;
    const mark = () => {
      if (document.hidden) return;
      const unread = messages
        .filter((m) => m.from !== me && !prefs.read.includes(m.id))
        .map((m) => m.id);
      if (unread.length)
        update((old) => ({
          ...old,
          read: [...new Set([...old.read, ...unread])],
        }));
      if (!newest || told.current === newest) return;
      told.current = newest;
      // Nobody waits for this. A try that didn't get through is made again
      // when the table next changes or the app comes back.
      void actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'readMessages',
          message: newest,
          ...(game.host && { player: open }),
        }),
      })
        .then((r) => {
          if (r.status === 429 || r.status >= 500) throw Error();
        })
        .catch(() => {
          if (told.current === newest) told.current = '';
        });
    };
    const frame = requestAnimationFrame(mark);
    document.addEventListener('visibilitychange', mark);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', mark);
    };
  }, [
    open,
    last,
    messages,
    me,
    prefs.read,
    update,
    newest,
    game.host,
    actionFetch,
  ]);
}
