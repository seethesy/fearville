'use client';
// Taking a player out of the lobby, after a question. On the Storyteller's
// Lobby tab only.
import { useState } from 'react';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog';
import { useTableActions } from '@/hooks/use-table-actions';
import type { GameView } from '@/lib/game/view';

export function RemovePlayer({
  game,
  player,
  onClose,
  refresh,
}: {
  game: GameView;
  /** Who would leave; null while nobody is being removed. */
  player: GameView['players'][number] | null;
  onClose: () => void;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A Sandbox dummy seat leaves with the Sandbox's own command, which keeps
  // the seats whole; anyone else leaves through membership.
  const dummy =
    game.sandbox && player?.dummy
      ? game.controls.find((c) => c.action === 'removeDummy')
      : undefined;

  async function remove(id: string) {
    setBusy(true);
    setError('');
    try {
      const response = dummy
        ? await actionFetch('/api/game', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'removeDummy',
              player: id,
              version: game.version,
              phaseToken: dummy.fields.find((f) => f.key === 'phaseToken')
                ?.value,
            }),
          })
        : await fetch('/api/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'remove', player: id }),
          });
      const data = (await response.json()) as { error?: string };
      if (!response.ok)
        throw Error(data.error || 'Unable to update the table.');
      await refresh();
      onClose();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Connection failed. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog
      open={!!player}
      onOpenChange={(open) => {
        if (open || busy) return;
        setError('');
        onClose();
      }}
    >
      <AlertDialogContent className="action-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{`Remove ${player?.name}?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {dummy?.description ??
              'Access to this seat will end. The seat will be removed from the lobby. Earlier game rewind points will be cleared.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={() => {
              if (player) void remove(player.id);
            }}
          >
            {busy ? 'Updating…' : 'Confirm'}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
