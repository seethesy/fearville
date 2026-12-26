'use client';
import { useRef, useState } from 'react';
import { playSound } from '@/components/hub/sound';
import { useTableActions } from '@/hooks/use-table-actions';

/**
 * What the viewer is writing in each conversation, and sending it. A draft is
 * kept under its conversation's id until it was sent, so it survives another
 * page, an incoming message and a failed try. A retry carries the same
 * message id, so the table keeps the message once.
 */
export function useSendMessage(refresh: () => Promise<void>) {
  const actionFetch = useTableActions();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<{ draft: string; why: string } | null>(
    null,
  );
  const retry = useRef<{ key: string; id: string } | null>(null);
  // Counts the viewer's own sent messages.
  const [sent, setSent] = useState(0);
  return {
    sending,
    sent,
    draft: (id: string) => drafts[id] ?? '',
    write: (id: string, text: string) =>
      setDrafts((old) => ({ ...old, [id]: text })),
    /** Why the last try in this conversation failed. */
    error: (id: string) => (failed?.draft === id ? failed.why : ''),
    /** Whether the draft was sent, to one conversation or a list of players. */
    async send(id: string, to: string | string[] = id): Promise<boolean> {
      const text = (drafts[id] ?? '').trim();
      if (!text || sending) return false;
      setSending(true);
      setFailed(null);
      const key = JSON.stringify([to, text]);
      if (retry.current?.key !== key)
        retry.current = { key, id: crypto.randomUUID() };
      try {
        const r = await actionFetch('/api/game', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'chat',
            to,
            text,
            messageId: retry.current.id,
          }),
        });
        const data = (await r.json()) as { error?: string };
        if (!r.ok)
          throw Error(data.error || 'Message was not sent. Try again.');
        retry.current = null;
        setDrafts((old) => ({ ...old, [id]: '' }));
        setSent((n) => n + 1);
        await refresh();
        return true;
      } catch (e) {
        // A sent message makes no sound (the room must not hear who writes);
        // a failed one does, on the sender's device.
        playSound('error.action');
        setFailed({
          draft: id,
          why:
            e instanceof Error
              ? e.message
              : 'Could not send. Your draft is saved; try again.',
        });
        return false;
      } finally {
        setSending(false);
      }
    },
  };
}
