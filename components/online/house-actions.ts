'use client';
import { useCallback, useState } from 'react';
import { useTableActions } from '@/hooks/use-table-actions';
import type { Command } from '@/lib/game/types';

const FAILED = 'That did not go through. Try again.';

/**
 * Sends the Online Play commands that move a seat between conversations
 * and answer the requests at a door, and the Storyteller's controls over
 * the conversations. A move belongs to the connection it is made on, so
 * these go over the table socket; the changed directory arrives by push.
 * `pending` names the control waiting for the server.
 */
export function useHouseAction() {
  const actionFetch = useTableActions();
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  /** Resolves with the server's summary, or null when it refused. */
  const run = useCallback(
    async (command: Command, control: string = command.action) => {
      setPending(control);
      setError('');
      try {
        const response = await actionFetch('/api/game', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(command),
        });
        const result = (await response.json()) as {
          error?: string;
          summary?: string;
        };
        if (!response.ok) throw Error(result.error || FAILED);
        return result.summary ?? '';
      } catch (e) {
        setError(e instanceof Error ? e.message : FAILED);
        return null;
      } finally {
        setPending('');
      }
    },
    [actionFetch],
  );
  return { run, pending, error, clearError: () => setError('') };
}

/** "Ada", "Ada and Ben", "Ada, Ben and Cy". */
export function nameList(names: readonly string[]): string {
  return names.length > 1
    ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1)
    : (names[0] ?? '');
}
