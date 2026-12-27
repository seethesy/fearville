'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AttemptLine } from '@/lib/puzzles/line';
import type { PuzzleShelf } from '@/lib/puzzles/types';
import { claimPuzzles } from './attempt';
import { keepWaitingSave, waitingSave, waitingResult } from './device';
import { askToSave } from './saving';

async function read(signal: AbortSignal) {
  const response = await fetch('/api/puzzles/attempts', {
    signal,
    cache: 'no-store',
  });
  return response.ok ? ((await response.json()) as PuzzleShelf) : null;
}

/**
 * What the player has in the Puzzle Room, read again each time the room comes
 * back on the screen (`shown`), once the puzzle `after` it was left. A
 * discarded attempt must not be offered while that read is in flight.
 */
export function usePuzzleShelf(
  shown: boolean,
  after: React.RefObject<AttemptLine | undefined>,
) {
  const [shelf, setShelf] = useState<PuzzleShelf>();
  const [failed, setFailed] = useState(false);
  /** Why the puzzle a guest signed in to save was not saved. */
  const [unsaved, setUnsaved] = useState('');
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      await after.current?.leave();
      let next = await read(controller.signal);
      // Played here before signing in: it is the account's from now on.
      if (next?.unclaimed && (await claimPuzzles()).status === 200)
        next = await read(controller.signal);
      const waiting = waitingSave();
      if (next?.signedIn && waiting && !waitingResult()) {
        keepWaitingSave(null);
        setUnsaved(
          (await askToSave({ action: 'save', attempt: waiting })).error ?? '',
        );
        next = await read(controller.signal);
      }
      if (controller.signal.aborted) return;
      if (next) setShelf(next);
      setFailed(!next);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    }
  }, [after]);
  useEffect(() => {
    if (!shown) {
      // Keep the saved rows and campaign map mounted on return so focus can
      // go straight to the item that opened the puzzle.
      const clear = setTimeout(() => {
        setShelf((current) => current && { ...current, unfinished: [] });
      }, 0);
      return () => clearTimeout(clear);
    }
    const start = setTimeout(() => void refresh(), 0);
    return () => {
      clearTimeout(start);
      request.current?.abort();
    };
  }, [shown, refresh]);
  return { shelf, failed, unsaved, refresh };
}
