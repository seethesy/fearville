'use client';
import { useState } from 'react';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/**
 * Concede on the pause screen, which asks before it gives the puzzle up. The
 * question stays, with the reason, when the puzzle could not be conceded.
 */
export function ConcedeButton({
  onConcede,
}: {
  /** Resolves to why it failed. Once it worked, the pause screen goes. */
  onConcede: () => Promise<string | undefined>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const concede = async () => {
    setBusy(true);
    setError('');
    setError((await onConcede()) ?? '');
    setBusy(false);
  };
  return (
    <>
      <button
        type="button"
        className="quiet-link puzzle-concede"
        onClick={() => {
          setError('');
          setOpen(true);
        }}
      >
        Concede
      </button>
      <AlertDialog
        open={open}
        onOpenChange={(next) => !next && !busy && setOpen(false)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Concede this puzzle?</AlertDialogTitle>
            <AlertDialogDescription>
              You’ll see how it is solved. It counts as conceded.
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
              className={`danger ${busy ? 'action-pending' : ''}`}
              disabled={busy}
              onClick={() => void concede()}
            >
              Concede
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
