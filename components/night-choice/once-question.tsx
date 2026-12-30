'use client';
import { Fuse, type ChoiceClock } from '@/components/night-choice/fuse';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { GameView } from '@/lib/game/view';

type Once = NonNullable<NonNullable<GameView['nightChoice']>['once']>;

/** Whether sending this many picks spends an ability for the whole game. */
export const spendsOnce = (once: Once | undefined, picks: number) =>
  !!once && picks >= (once.from ?? 0);

/** A list's value without what stands after it in brackets: "Drunk (hidden)". */
const bare = (pick: string) => pick.replace(/ \(.*\)$/, '');

/**
 * One more question before a night choice spends an ability the player has
 * once per game. The night's time runs on behind it, so the fuse burns here
 * too; the choice takes the question away with itself when the time is up.
 */
export function OnceQuestion({
  open,
  once,
  who,
  pick,
  clock,
  online,
  onClose,
  onConfirm,
}: {
  open: boolean;
  once: Once;
  /** The chosen players by name. */
  who: string;
  /** The value picked from the choice's list. */
  pick: string;
  clock: ChoiceClock | null;
  online: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialogContent className="action-dialog choice-question">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {once.ask
              .replace('{who}', () => who)
              .replace('{pick}', () => bare(pick))}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {once.note ??
              (once.from === 2
                ? 'You can choose a second player once per game.'
                : 'You can do this once per game.')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {clock && <Fuse clock={clock} />}
        <AlertDialogFooter>
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            disabled={!online}
            onClick={onConfirm}
          >
            Use it now
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
