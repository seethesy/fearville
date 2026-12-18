'use client';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { useState } from 'react';
import { VoteChoices } from './vote-choices';
export function StorytellerVote({
  player,
  name,
  ballot,
  vote,
  version,
  completed,
  refresh,
  compact = false,
}: {
  player: string;
  name: string;
  ballot: string;
  vote: boolean | null | undefined;
  version: number;
  completed: boolean;
  refresh: () => Promise<void>;
  /** The vote grid's one-row Y, N, A control. */
  compact?: boolean;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  // The tapped choice shows as pressed until its ack.
  const [sending, setSending] = useState<string | null>(null);
  const busy = sending !== null || !online;
  const [error, setError] = useState('');
  return (
    <div className="storyteller-vote" aria-busy={sending !== null || undefined}>
      <VoteChoices
        label={`Change vote for ${name}`}
        compact={compact}
        disabled={busy}
        value={sending ?? (vote === undefined ? '' : String(vote))}
        onChange={async (yes) => {
          setSending(yes);
          setError('');
          try {
            const r = await actionFetch('/api/game', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: completed ? 'correctVote' : 'vote',
                player,
                ballot,
                yes,
                version,
              }),
            });
            const d = (await r.json()) as { error?: string };
            if (!r.ok) throw Error(d.error || 'Unable to change vote.');
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Try again.');
          } finally {
            await refresh();
            setSending(null);
          }
        }}
      />
      {error && (
        <span role="alert" className="error">
          {error}
        </span>
      )}
    </div>
  );
}
