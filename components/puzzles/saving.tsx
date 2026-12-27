'use client';
import { useEffect, useRef, useState } from 'react';
import { Bookmark } from 'lucide-react';
import { AccountPanel } from '@/components/account-panel';
import { useAccount } from '@/components/hub/account-context';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { rememberResult, waitingSave, keepWaitingSave } from './device';

const NO_ANSWER =
  'That could not be saved. Check your connection and try again.';

/** Saves an attempt's puzzle, or lets go of a saved one. */
export async function askToSave(
  body:
    | { action: 'save' | 'remove'; attempt: string }
    | { action: 'remove'; save: string },
): Promise<{ status: number; error?: string }> {
  try {
    const response = await fetch('/api/puzzles/saves', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await response.json()) as { error?: string };
    return {
      status: response.status,
      error: response.ok ? undefined : data.error || NO_ANSWER,
    };
  } catch {
    return { status: 0, error: NO_ANSWER };
  }
}

/** Whether a puzzle is saved, and changing it; one for each open attempt. */
export function useSaving(attempt: string, opened: boolean) {
  const { state, refresh } = useAccount();
  const signedIn = !!state?.account;
  const [saved, setSaved] = useState(opened);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const set = async (save: boolean) => {
    setBusy(true);
    setError('');
    const said = await askToSave({
      action: save ? 'save' : 'remove',
      attempt,
    });
    setBusy(false);
    if (said.status === 401) {
      keepWaitingSave(attempt);
      if (window.history.state?.puzzleResult === attempt)
        rememberResult(attempt);
      setAsking(true);
      // Signed out meanwhile, on another device for one: the page learns it.
      if (signedIn) await refresh();
      return;
    }
    keepWaitingSave(null);
    if (said.error) setError(said.error);
    else setSaved(save);
  };
  // Signed in without leaving the page, as in the app.
  const save = useRef(set);
  useEffect(() => {
    save.current = set;
  });
  const out = useRef(false);
  useEffect(() => {
    if (signedIn && !asking && waitingSave() === attempt) {
      keepWaitingSave(null);
      void save.current(true);
    }
  }, [signedIn, asking, attempt]);
  useEffect(() => {
    if (!asking || !signedIn) {
      out.current = asking;
      return;
    }
    // Only a sign-in that came after the question answers it.
    if (!out.current) return;
    out.current = false;
    rememberResult(null);
    const finish = setTimeout(() => {
      setAsking(false);
      void save.current(true);
    }, 0);
    return () => clearTimeout(finish);
  }, [signedIn, asking]);
  return {
    saved,
    busy,
    error,
    asking,
    toggle: () => void set(!saved),
    cancel: () => {
      keepWaitingSave(null);
      rememberResult(null);
      setAsking(false);
    },
  };
}

/** The button that saves the puzzle, or lets go of it. */
export function SaveButton({
  saving: { saved, busy, error, asking, toggle, cancel },
}: {
  saving: ReturnType<typeof useSaving>;
}) {
  return (
    <>
      <button
        type="button"
        className="secondary puzzle-save"
        aria-pressed={saved}
        disabled={busy}
        onClick={toggle}
      >
        <Bookmark size={18} aria-hidden="true" />
        {saved ? 'Saved' : 'Save puzzle'}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Dialog open={asking} onOpenChange={(open) => !open && cancel()}>
        <DialogContent className="signin-dialog">
          <DialogHeader>
            <DialogTitle>Sign in to save this puzzle</DialogTitle>
          </DialogHeader>
          <AccountPanel compact />
        </DialogContent>
      </Dialog>
    </>
  );
}
