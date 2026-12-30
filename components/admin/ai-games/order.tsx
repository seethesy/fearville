'use client';
// What the lists of sets have in common: moving one with its buttons, taking
// one out, and asking first.
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const WAYS = { up: ArrowUp, down: ArrowDown } as const;
export type Way = keyof typeof WAYS;

/**
 * Keeps the focus on the button that moved a row once the row is at its new
 * place. The rows are in `list`, each with its id as `data-set`.
 */
export function useFollow<L extends HTMLElement>(rows: unknown) {
  const list = useRef<L>(null);
  const moved = useRef<{ id: string; way: Way } | null>(null);
  useEffect(() => {
    if (!moved.current) return;
    const { id, way } = moved.current;
    moved.current = null;
    const row = list.current?.querySelector(`[data-set="${id}"]`);
    const ways = [...(row?.querySelectorAll<HTMLElement>('[data-way]') ?? [])];
    const free = ways.filter((b) => !b.matches(':disabled'));
    (free.find((b) => b.dataset.way === way) ?? free[0])?.focus();
  }, [rows]);
  const follow = (id: string, way: Way) => {
    moved.current = { id, way };
  };
  return { list, follow };
}

/** Moves row `place` of `of` up or down, or takes it out. */
export function RowActs({
  name,
  place,
  of,
  onMove,
  onRemove,
}: {
  name: string;
  place?: number;
  of?: number;
  onMove?: (way: Way) => void;
  onRemove: () => void;
}) {
  return (
    <span className="ai-acts">
      {onMove &&
        (['up', 'down'] as const).map((way) => {
          const Icon = WAYS[way];
          return (
            <button
              key={way}
              type="button"
              className="icon-button"
              data-way={way}
              aria-label={`Move ${way}: ${name}`}
              disabled={place === (way === 'up' ? 1 : of)}
              onClick={() => onMove(way)}
            >
              <Icon />
            </button>
          );
        })}
      <button
        type="button"
        className="icon-button"
        aria-label={`Remove: ${name}`}
        onClick={onRemove}
      >
        <Trash2 />
      </button>
    </span>
  );
}

/** Asks once before something is lost. */
export function AskFirst({
  title,
  words,
  act,
  after,
  onClose,
  onDo,
}: {
  title: string;
  words: string;
  /** What the button that does it says. */
  act: string;
  /** What has the focus once it is done, if the button that asked is gone. */
  after?: () => HTMLElement | null | undefined;
  onClose: () => void;
  /** Answers with what went wrong, or ''. */
  onDo: () => string | Promise<string>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isDone = useRef(false);
  async function done() {
    setBusy(true);
    isDone.current = true;
    const wrong = await onDo();
    if (wrong) isDone.current = false;
    setError(wrong);
    setBusy(false);
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="action-dialog"
        finalFocus={() => (isDone.current && after?.()) || true}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <p>{words}</p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={() => void done()}
          >
            {act}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
