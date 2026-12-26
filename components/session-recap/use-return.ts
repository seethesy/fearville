'use client';
import { useState } from 'react';
import type { GameView } from '@/lib/game/view';
import { useTableActions } from '@/hooks/use-table-actions';
import { goFromHere } from '@/lib/page-change';
import type { Ending } from './use-ending';

/** The two ways on from a finished game: back to the lobby, or away. */
export function useReturn(
  game: GameView,
  ending: Ending,
  refresh: () => Promise<void>,
  onReturn: () => void,
) {
  // The return is a table action: it goes the way every other one does, and
  // waits for the table connection like them.
  const actionFetch = useTableActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function act(action: 'returnLobby' | 'leaveLobby') {
    const go = goFromHere();
    setBusy(true);
    setError('');
    try {
      const leaving = action === 'leaveLobby';
      const init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: leaving && game.host ? 'leave' : action,
          recap: ending.recap!.id,
          version: game.version,
          ...(game.sandboxHost && !game.host ? { pov: game.me } : {}),
        }),
      };
      const response = leaving
        ? await fetch('/api/session', init)
        : await actionFetch('/api/game', init);
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw Error(data.error || 'Unable to save. Try again.');
      ending.close();
      if (leaving) {
        go('/');
        return;
      }
      onReturn();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    error,
    back: () => void act('returnLobby'),
    leave: () => void act('leaveLobby'),
  };
}
