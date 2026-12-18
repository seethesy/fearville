'use client';

import { useId, useState } from 'react';
import { CircleHelp } from 'lucide-react';
import type { Pattern } from '@/lib/rite/types';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/** Each puzzle's rules, as the player reads them before and during play. */
export const HOW_TO_PLAY: Record<Pattern, string> = {
  board:
    'Clear a path for the red carriage to the gate. Pieces slide along their length. Drag a piece, or tap it and use the arrows beside it (taps on the same piece add up to one move). Arrow keys also work.',
  lab: 'Separate the liquids until every vial contains only one substance or is empty. Select a source, then a destination. Pour onto the same substance or into an empty vial; each holds four units.',
  grid: 'Use every character and activity exactly once. Tap a character or activity, then tap a place to put it there; tap a placed token to clear it. Places run west to east. Every clue is truthful; together they identify one solution. Mark a clue when you have used it.',
  ritual:
    'Match each omen’s symbols with an entry in the grimoire to discover its control and starting setting. Symbol order does not matter. Then apply any inscription rules in order and set the altar.',
};

/** The rules as a section of the playing screen (hidden on phones). */
export function HowToPlayText({ pattern }: { pattern: Pattern }) {
  const id = useId();
  return (
    <section className="puzzle-how" aria-labelledby={id}>
      <h2 id={id}>How to play</h2>
      <p className="hint">{HOW_TO_PLAY[pattern]}</p>
    </section>
  );
}

/**
 * How to play on a phone, where the rules do not fit beside the board: an
 * icon button in the top row that opens them in a dialog.
 */
export function HowToPlayButton({ pattern }: { pattern: Pattern }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="secondary puzzle-icon-button puzzle-how-button"
        aria-label="How to play"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <CircleHelp size={22} aria-hidden="true" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="puzzle-how-dialog">
          <DialogHeader>
            <DialogTitle>How to play</DialogTitle>
          </DialogHeader>
          <DialogDescription>{HOW_TO_PLAY[pattern]}</DialogDescription>
        </DialogContent>
      </Dialog>
    </>
  );
}
