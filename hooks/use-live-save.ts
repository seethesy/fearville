'use client';
// A setting without a Save button. Each change shows at once and is sent
// whole, one at a time and in order, so quick taps always end on the last
// one. A change the server refuses goes back to what is saved, with the
// reason. One still waiting its turn when the page closes is sent then.
import { useEffect, useRef, useState } from 'react';

export function useLiveSave<T>({
  saved,
  send,
  refresh,
}: {
  /** What the server holds. */
  saved: T;
  /** Sends the value; throws the reason when the server refuses it. */
  send: (value: T) => Promise<void>;
  /** Brings `saved` up to date. */
  refresh: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<{ value: T } | null>(null);
  const [error, setError] = useState('');
  const waiting = useRef<{ value: T } | null>(null);
  const running = useRef(false);
  const latest = useRef({ send, refresh });
  useEffect(() => {
    latest.current = { send, refresh };
  });
  useEffect(() => {
    const flush = () => {
      const last = waiting.current;
      waiting.current = null;
      if (last) latest.current.send(last.value).catch(() => {});
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);

  async function run() {
    running.current = true;
    let refused = '';
    while (waiting.current) {
      const { value } = waiting.current;
      waiting.current = null;
      try {
        await latest.current.send(value);
        refused = '';
      } catch (e) {
        refused = e instanceof Error ? e.message : 'Could not save. Try again.';
      }
      // A newer change replaces this one, refused or not.
      if (!waiting.current) await latest.current.refresh();
    }
    running.current = false;
    setError(refused);
    setDraft(null);
  }

  return {
    /** The last change made here, or what is saved. */
    value: draft ? draft.value : saved,
    save: (value: T) => {
      setDraft({ value });
      setError('');
      waiting.current = { value };
      if (!running.current) void run();
    },
    saving: draft !== null,
    /** Why the last change was refused, until the next one. */
    error,
  };
}

/** Posts a table action and throws the server's reason when it refuses. */
export async function postAction(
  actionFetch: (url: string, init: RequestInit) => Promise<Response>,
  body: Record<string, unknown>,
  failed: string,
) {
  const response = await actionFetch('/api/game', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as { error?: string };
  if (!response.ok) throw Error(data.error || failed);
}
