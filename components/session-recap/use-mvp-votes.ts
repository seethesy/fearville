'use client';
import { useRef, useState } from 'react';
import type { GameView } from '@/lib/game/view';
import { useTableActions } from '@/hooks/use-table-actions';
import { playSound } from '@/components/hub/sound';
import type { Recap } from './shared.tsx';

/**
 * The viewer's MVP votes on a finished game. A tap shows at once and is sent
 * in the order it was made, so two quick changes end on the last one; a vote
 * the server refuses goes back, with the reason.
 */
export function useMvpVotes(
  game: GameView,
  recap: Recap,
  refresh: () => Promise<void>,
) {
  const limit = game.host ? 3 : 1;
  const actionFetch = useTableActions();
  const [ahead, setAhead] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const queue = useRef<Promise<void>>(Promise.resolve());
  const waiting = useRef(0);
  const picks = ahead ?? recap.myVotes;

  async function send(player: string, withdraw: boolean) {
    try {
      const response = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'mvpVote',
          player,
          withdraw,
          recap: recap.id,
          version: game.version,
          ...(game.sandboxHost && !game.host ? { pov: game.me } : {}),
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw Error(data.error || 'Unable to save. Try again.');
      if (!withdraw) playSound('mvp.vote');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
    }
    waiting.current -= 1;
    if (waiting.current) return;
    await refresh();
    if (!waiting.current) setAhead(null);
  }

  /** Votes for a player, or takes the vote back when they already have it. */
  function choose(player: string) {
    const withdraw = picks.includes(player);
    setError('');
    if (withdraw) setAhead(picks.filter((id) => id !== player));
    else if (limit === 1) setAhead([player]);
    // The server says which of the three to take back first.
    else if (picks.length < limit) setAhead([...picks, player]);
    waiting.current += 1;
    queue.current = queue.current.then(() => send(player, withdraw));
  }
  return { picks, limit, error, choose };
}
