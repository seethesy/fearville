'use client';
import { useState } from 'react';
import { NO_NOTES, STORED_MARK, type CaseNotes } from '@/lib/rite/case-notes';

// A vigil's notes stay on the device they were written on: nothing here is
// sent, and the table never learns that they exist.

const KEY = 'fearville-vigil-notes';
/** The cases kept, newest first: a device may follow more than one table. */
const KEPT = 6;
type Kept = { name: string } & CaseNotes;

const words = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
function readAll(): Kept[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(stored)) return [];
    return stored
      .filter((entry) => typeof entry?.name === 'string')
      .map((entry) => ({
        name: entry.name,
        marked: words(entry.marked),
        squares: words(entry.squares).filter((mark) => STORED_MARK.test(mark)),
      }));
  } catch {
    return [];
  }
}

/** The notes this device keeps for one player's case. */
export function useVigilNotes(name: string) {
  const [notes, setNotes] = useState<CaseNotes>(
    () => readAll().find((entry) => entry.name === name) ?? NO_NOTES,
  );
  return [
    notes,
    (next: CaseNotes) => {
      setNotes(next);
      try {
        const others = readAll().filter((entry) => entry.name !== name);
        localStorage.setItem(
          KEY,
          JSON.stringify([
            { name, marked: next.marked, squares: next.squares },
            ...others.slice(0, KEPT - 1),
          ]),
        );
      } catch {
        /* They last as long as the page. */
      }
    },
  ] as const;
}
