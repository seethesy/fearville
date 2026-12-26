'use client';
import { useCallback, useEffect, useState } from 'react';
import { SquareTranscript } from '@/components/online/square-transcript';
import { SessionRecaps } from '@/components/session-recap';
import { load } from '@/components/social/api';
import type { GameView } from '@/lib/game/view';

type Kept = Pick<GameView, 'recaps' | 'me' | 'host'>;

/** The recap of one of the player's own games, read as it opens. */
export function HistoryRecap({ id }: { id: string }) {
  const [recap, setRecap] = useState<Kept>();
  const [error, setError] = useState('');
  const read = useCallback(
    () =>
      load<Kept>('/api/social/recap?id=' + encodeURIComponent(id)).then(
        setRecap,
        (e: unknown) =>
          setError(e instanceof Error ? e.message : 'Could not load recap.'),
      ),
    [id],
  );
  useEffect(() => {
    void read();
  }, [read]);
  if (error)
    return (
      <div className="history-recap">
        <p className="error" role="alert">
          {error}
        </p>
        <button
          className="secondary"
          onClick={() => {
            setError('');
            void read();
          }}
        >
          Try again
        </button>
      </div>
    );
  if (!recap) return <output className="muted">Loading the recap…</output>;
  return (
    <div className="history-recap">
      <SessionRecaps game={recap} expanded />
      {/* An Online Play game: what the table said in public, beside it. */}
      {recap.recaps[0]?.square && (
        <SquareTranscript game={id} players={recap.recaps[0].players} />
      )}
    </div>
  );
}
