'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import type { Pattern } from '@/lib/rite/types';

const SEEN_KEY = 'fearville-puzzles-seen-v1';
// The last open state per puzzle type on this page, so Reset puzzle (which
// remounts the puzzle) keeps the rules as the player left them.
const openNow = new Map<Pattern, boolean>();

function seenPatterns(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
    return Array.isArray(saved)
      ? saved.filter((value): value is string => typeof value === 'string')
      : [];
  } catch {
    /* Private browsing may disable device storage. */
    return [];
  }
}

/**
 * FEAR-50: a puzzle's rules. On phones they collapse behind a "How to play"
 * toggle after the first view of each puzzle type (remembered per browser);
 * on wider screens the toggle is hidden and the rules always show.
 */
export function HowToPlay({
  pattern,
  children,
}: {
  pattern: Pattern;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(
    () =>
      openNow.get(pattern) ??
      (typeof window === 'undefined' || !seenPatterns().includes(pattern)),
  );
  useEffect(() => {
    openNow.set(pattern, open);
  }, [pattern, open]);
  useEffect(() => {
    const seen = seenPatterns();
    if (seen.includes(pattern)) return;
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, pattern]));
    } catch {
      /* The rules simply stay open next time. */
    }
  }, [pattern]);
  return (
    <div className={`puzzle-how ${open ? '' : 'puzzle-how-collapsed'}`}>
      <button
        type="button"
        className="puzzle-how-toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        How to play
      </button>
      <div className="puzzle-how-text" id={id}>
        {children}
      </div>
    </div>
  );
}
