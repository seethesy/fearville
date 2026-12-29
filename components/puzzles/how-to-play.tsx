'use client';

import { useId, useState } from 'react';
import { CircleHelp } from 'lucide-react';
import { CASE_STORY } from '@/components/rite/case/story';
import type { Pattern } from '@/lib/rite/types';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/** Each puzzle's rules, as the player reads them before and during play. */
const PUZZLE_RULES: Record<Pattern, string> = {
  board:
    'Clear a path for the red carriage to the gate, and it leaves by itself. Swipe a block along its line to move it. One swipe is one move, however far the block goes.',
  lab: 'Gather every liquid into a vial of its own. Select a source, then a destination. Pour onto the same substance or into an empty vial, as far as there is room. How much a vial holds varies by puzzle, and each liquid fills exactly one. A vial full of one liquid locks: nothing more pours out of it.',
  grid: 'Each place had one suspect and one activity that night. Drag them onto the street, or tap one and then tap a place. Tap a square in Notes to rule it out, and again when you are certain. Drag or pinch the notes to look around. Tap a clue to cross it out, and pull the top edge of the clues to resize them. When every place is full, check your answer.',
  ritual:
    'Match each omen’s symbols with an entry in the grimoire to discover its control and starting setting. Symbol order does not matter. Then apply any inscription rules in order and set the altar.',
};

/** What a score is for; the Ritual of Divination has none. */
const LEADERBOARD_RULE =
  'Campaign levels and replays stay out of the Leaderboard.';

/** The rules as a section of the playing screen (hidden on phones). */
export function HowToPlayText({ pattern }: { pattern: Pattern }) {
  const id = useId();
  return (
    <section className="puzzle-how" aria-labelledby={id}>
      <h2 id={id}>How to play</h2>
      {pattern === 'grid' && <p className="hint">{CASE_STORY}</p>}
      <p className="hint">{PUZZLE_RULES[pattern]}</p>
      {pattern !== 'ritual' && <p className="hint">{LEADERBOARD_RULE}</p>}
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>How to play</DialogTitle>
          </DialogHeader>
          {pattern === 'grid' && <p>{CASE_STORY}</p>}
          <DialogDescription>{PUZZLE_RULES[pattern]}</DialogDescription>
          {pattern !== 'ritual' && <p>{LEADERBOARD_RULE}</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}
