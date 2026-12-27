'use client';
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ask, reason } from './request';

/** Asks once, and deletes a finished game for good. */
export function Remove({
  id,
  onClose,
  onDone,
}: {
  id: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function remove() {
    setBusy(true);
    setError('');
    try {
      await ask('/game', { id, action: 'delete' });
      onDone();
    } catch (e) {
      setError(reason(e));
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="action-dialog">
        <DialogHeader>
          <DialogTitle>Delete game {id}?</DialogTitle>
        </DialogHeader>
        <p>Its log and its part of the stats are gone for good.</p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={() => void remove()}
          >
            Delete game
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
