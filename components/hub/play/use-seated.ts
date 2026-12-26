'use client';
import { useCallback, useEffect, useState } from 'react';
import type { SeatedTable } from '@/lib/session-client';

/** Undefined when nobody can say: offline, or the server is in trouble. */
async function readSeat(): Promise<SeatedTable | null | undefined> {
  try {
    const r = await fetch('/api/session', { cache: 'no-store' });
    if (r.ok) return (await r.json()) as SeatedTable;
    // No seat, or its table was closed.
    return r.status < 500 ? null : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The table this device sits at, while it is open and not over: null for
 * none, undefined until the answer is here. It is read again when the
 * browser brings the page back whole, which `onReturn` hears too.
 */
export function useSeated(onReturn: () => void) {
  const [session, setSession] = useState<SeatedTable | null>();
  const load = useCallback(
    () =>
      readSeat().then((seat) => {
        // Otherwise keep what is known.
        if (seat !== undefined) setSession(seat);
      }),
    [],
  );
  useEffect(() => {
    void load();
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      onReturn();
      void load();
    };
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, [load, onReturn]);
  return {
    table: session && session.phase === 'ended' ? null : session,
    reload: load,
  };
}
