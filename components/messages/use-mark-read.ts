'use client';
import { useEffect } from 'react';
import type { useMessagePreferences } from '@/components/message-preferences';
import type { GameView } from '@/lib/game/view';

type Message = GameView['messages'][number];

/**
 * Marks the open conversation's messages as read while it is on screen: not
 * while another page shows, and not while the app is in the background. This
 * device keeps which ones, for the unread counts.
 */
export function useMarkRead({
  open,
  messages,
  me,
  prefs,
  update,
}: {
  /** The conversation on screen, or empty. */
  open: string;
  messages: Message[];
  me: string;
} & ReturnType<typeof useMessagePreferences>) {
  const last = messages.at(-1)?.id;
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
    };
    const frame = requestAnimationFrame(mark);
    document.addEventListener('visibilitychange', mark);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', mark);
    };
  }, [open, last, messages, me, prefs.read, update]);
}
