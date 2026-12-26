'use client';
// The device copy of a player's notes, and live updates from the Notes tab to
// screens that read the same guesses (the night choice tiles).
import { useEffect, useState } from 'react';
import type { Notebook } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';

type NotesGame = Pick<GameView, 'code' | 'me' | 'gameStartedAt' | 'notebook'>;

/** The device copy's key: one notebook per table, seat and game. */
export const notesKey = (game: Omit<NotesGame, 'notebook'>) =>
  `fearville-notes:${game.code}:${game.me}:${game.gameStartedAt}`;

const CHANGED = 'fearville:notes';

let wanted = '';
/** Opens the Notes tab on one player's note the next time it shows. */
export function openNoteOn(player: string) {
  wanted = player;
}
/** The player whose note was asked for, or ''; `done` once it is open. */
export function wantedNote(done = false) {
  const player = wanted;
  if (done) wanted = '';
  return player;
}

/** A stored notebook, or null when the value is not one. */
export function asNotebook(value: unknown): Notebook | null {
  const n = value as Notebook | null;
  return n &&
    typeof n === 'object' &&
    typeof n.text === 'string' &&
    n.roles &&
    n.players
    ? n
    : null;
}

/** Tell this page's readers that the notes under `key` changed. */
export function announceNotes(key: string, notes: Notebook) {
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: { key, notes } }));
}

/**
 * The player's latest notes, as the Notes tab shows them: the server's copy,
 * or the device copy while it holds changes not yet saved (or the server has
 * none), updated as the Notes tab edits them.
 */
export function useNotebook(game: NotesGame): Notebook | null {
  const key = notesKey(game);
  const onServer = !!game.notebook;
  const [latest, setLatest] = useState<{
    key: string;
    notes: Notebook;
  } | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        if (onServer && !localStorage.getItem(key + ':pending')) return;
        const saved = asNotebook(
          JSON.parse(localStorage.getItem(key) ?? 'null'),
        );
        if (saved) setLatest({ key, notes: saved });
      } catch {
        // No readable device copy: the server's copy stands.
      }
    });
    const changed = (event: Event) => {
      const detail = (event as CustomEvent<{ key: string; notes: Notebook }>)
        .detail;
      if (detail?.key === key) setLatest(detail);
    };
    window.addEventListener(CHANGED, changed);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener(CHANGED, changed);
    };
  }, [key, onServer]);
  return latest?.key === key ? latest.notes : (game.notebook ?? null);
}
