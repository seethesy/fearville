'use client';
import { useRef, useState, type ReactNode, type Ref } from 'react';
import { RotateCcw, Undo2 } from 'lucide-react';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/**
 * A square button with an icon alone. While it is off it keeps the focus it
 * has, so a player with a keyboard or a screen reader does not lose their
 * place when a press leaves it nothing more to do.
 */
function ToolButton({
  name,
  off,
  ref,
  onPress,
  children,
}: {
  name: string;
  off: boolean;
  ref?: Ref<HTMLButtonElement>;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="secondary puzzle-tool"
      aria-label={name}
      aria-disabled={off || undefined}
      ref={ref}
      onClick={() => {
        if (!off) onPress();
      }}
    >
      {children}
    </button>
  );
}

/** Reset, which asks first: Cancel, Escape and a tap beside change nothing. */
export function ResetButton({
  off,
  onReset,
}: {
  /** There is nothing to reset. An open question closes. */
  off: boolean;
  onReset: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  if (asking && off) setAsking(false);
  return (
    <>
      <ToolButton
        name="Reset"
        off={off}
        ref={button}
        onPress={() => setAsking(true)}
      >
        <RotateCcw size={22} aria-hidden="true" />
      </ToolButton>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent
          role="alertdialog"
          showCloseButton={false}
          finalFocus={button}
        >
          <DialogHeader>
            <DialogTitle>Reset this puzzle?</DialogTitle>
            <DialogDescription>It goes back to the start.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose className="secondary">Cancel</DialogClose>
            <button
              type="button"
              className="primary button-small"
              onClick={() => {
                setAsking(false);
                onReset();
              }}
            >
              Reset
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The row under a puzzle: Undo at its left end and Reset at its right. */
export function PuzzleTools({
  undoOff,
  resetOff,
  leaving = false,
  onUndo,
  onReset,
}: {
  undoOff: boolean;
  resetOff: boolean;
  /** The puzzle is solved: the row takes no taps while it goes. */
  leaving?: boolean;
  onUndo: () => void;
  onReset: () => void;
}) {
  return (
    <div
      className="puzzle-tools"
      inert={leaving || undefined}
      aria-hidden={leaving || undefined}
    >
      <ToolButton name="Undo" off={undoOff} onPress={onUndo}>
        <Undo2 size={22} aria-hidden="true" />
      </ToolButton>
      <ResetButton off={resetOff || leaving} onReset={onReset} />
    </div>
  );
}
