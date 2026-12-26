'use client';
import { useState } from 'react';
import { ActionLabel } from '@/components/action-label';
import AppLink from '@/components/app-link';
import { showNotice } from '@/components/short-notice';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { social } from './api';

/** The popup that finds a friend by username. */
export function AddFriend({
  handle,
  onClose,
  onAdded,
}: {
  /** The player's own username, which friends need first. */
  handle: string | null;
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    setError('');
    try {
      const { status } = await social<{ status?: string }>({
        action: 'request',
        handle: search,
      });
      await onAdded();
      showNotice(
        status === 'friends' ? 'You are now friends.' : 'Friend request sent.',
      );
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed.');
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a friend</DialogTitle>
        </DialogHeader>
        {handle ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <label className="field">
              Their username
              <input
                value={search}
                maxLength={21}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="@username"
                onChange={(e) => {
                  setSearch(e.target.value);
                  setError('');
                }}
              />
            </label>
            <p className="hint">Your own username is @{handle}.</p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button className="primary full" disabled={busy || !search.trim()}>
              <ActionLabel state={busy ? 'sending' : 'idle'} sending="Sending…">
                Send request
              </ActionLabel>
            </button>
          </form>
        ) : (
          <>
            <p>
              Friends find each other by username. Choose yours first, in your
              profile.
            </p>
            <AppLink className="primary full" href="/account">
              Choose a username
            </AppLink>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
