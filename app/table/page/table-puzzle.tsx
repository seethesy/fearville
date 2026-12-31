'use client';
// The puzzle a player can keep open at the table, day and night, in a game
// without the Night Rite. It lies over the whole table page, which goes on
// under it: the page is not left, its sounds and its clock run, and the phase
// stays in view on top. Nothing about it is ever sent to the table.
import { useEffect, useRef, useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { Moon, Sun, X } from 'lucide-react';
import { hushSounds } from '@/components/hub/sound';
import { VoiceBar } from '@/components/online/voice-bar';
import { useAttempts } from '@/components/puzzles/attempt';
import { TutorialHold } from '@/components/tutorials/provider';
import { trapTabKey } from '@/components/ui/focus-trap';
import { isPuzzleSound } from '@/lib/sound/events';
import { TableClock } from './banner.tsx';
import type { TableContext } from './display.tsx';
import type { Tonight } from './night.tsx';
import { phaseHeadline, stageTitle } from './phase.ts';
import { puzzleNotice } from './puzzle-notice.ts';
import { TablePuzzleBoard } from './table-puzzle-board.tsx';
import { tellerTitle } from './teller-text.ts';

/**
 * Whether the puzzle is open, and what opens it. It closes for good once the
 * table offers no puzzle games.
 */
export function useTablePuzzle(games: TableContext['tablePuzzles']) {
  const [open, setOpen] = useState(false);
  const offered = games.length > 0;
  if (open && !offered) setOpen(false);
  const show = offered ? () => setOpen(true) : undefined;
  return { games, open: open && offered, setOpen, show };
}

type TablePuzzleProps = Pick<
  TableContext,
  'game' | 'timer' | 'clock' | 'setActiveTab'
> & {
  tonight: Tonight;
  puzzle: ReturnType<typeof useTablePuzzle>;
  /** The open connection's id. */
  session?: string;
};

export function TablePuzzle({
  game,
  timer,
  clock,
  setActiveTab,
  tonight,
  puzzle: { games, open, setOpen },
  session,
}: TablePuzzleProps) {
  // Kept here, over the page's opening and closing, so that a board opened
  // again waits for its own last moves.
  const attempts = useAttempts();
  const popup = useRef<HTMLDivElement>(null);
  /** The notice's button leads to the Tonight card, not back to the opener. */
  const toTonight = useRef(false);
  const notice = puzzleNotice(game, tonight.waiting);
  const quiet = open && !game.online;
  useEffect(() => (quiet ? hushSounds(isPuzzleSound) : undefined), [quiet]);
  const title =
    tellerTitle(game) ?? stageTitle(game) ?? phaseHeadline(game).title;
  const Sky = game.phase === 'night' ? Moon : Sun;
  const go = () => {
    toTonight.current = notice?.kind === 'night';
    tonight.setPuzzleOpen(false);
    setActiveTab('flow');
    setOpen(false);
  };
  return (
    <Dialog.Root
      open={open}
      disablePointerDismissal
      onOpenChange={(next, { reason, cancel }) => {
        // Escape belongs to a popup of the table that lies over the puzzle.
        if (reason === 'escape-key' && covered()) return cancel();
        toTonight.current = false;
        setOpen(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Popup
          ref={popup}
          data-slot="table-puzzle"
          className="table-puzzle"
          aria-modal="true"
          aria-label="Puzzle"
          initialFocus={popup}
          finalFocus={() => {
            // Named, the card would pass the focus on to its first button.
            const card = toTonight.current && tonightCard();
            if (card) card.focus({ preventScroll: true });
            return !card;
          }}
          onKeyDown={(event) => trapTabKey(event, event.currentTarget)}
        >
          <TutorialHold name="table-puzzle" active />
          <header className="table-puzzle-top">
            {game.phase !== 'lobby' && game.phase !== 'ended' && (
              <Sky aria-hidden="true" />
            )}
            <strong>{title}</strong>
            {timer && <TableClock timer={timer} clock={clock} />}
            <Dialog.Close className="icon-button">
              <X aria-hidden="true" />
              <span className="sr-only">Close the puzzle</span>
            </Dialog.Close>
          </header>
          <output className="table-puzzle-notice">
            {notice && (
              <>
                <strong>{notice.text}</strong>
                <button type="button" className="primary" onClick={go}>
                  {notice.action}
                </button>
              </>
            )}
          </output>
          <VoiceBar game={game} session={session} />
          <div className="table-puzzle-page">
            <TablePuzzleBoard games={games} attempts={attempts} />
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const tonightCard = () => document.querySelector<HTMLElement>('.tonight-card');

/** Whether a popup of the table lies over the puzzle. */
const covered = () =>
  !!document.querySelector(
    ':is([role="dialog"], [role="alertdialog"]):not([data-slot="table-puzzle"]):not([data-closed])',
  );
