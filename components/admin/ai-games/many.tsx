'use client';
import { useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { plural } from '@/lib/ai-games/figures';
import type { Many } from '@/lib/ai-games/many';
import { ask, reason } from './request';

/** What each of the things done to many games is called. */
const WORDS: Record<
  Many,
  { title: (n: string) => string; about: string; done: (n: string) => string }
> = {
  delete: {
    title: (n) => `Delete ${n}`,
    about: 'The logs, the marks and their part of the stats go too, for good.',
    done: (n) => `${n} deleted`,
  },
};

/**
 * Asks once and does it to exactly the games it counted, step by step. When it
 * stops halfway it says how far it came, and can go on from there.
 */
export function ManyDialog({
  what,
  games,
  filters,
  onClose,
}: {
  what: Many;
  games: readonly number[];
  /** What they were picked of, as the address has it. */
  filters: string;
  /** What to say of it, or null when nothing was done. */
  onClose: (text: string | null) => void;
}) {
  const { title, about, done } = WORDS[what];
  const all = games.length;
  // One number for the whole of it, however often it is tried.
  const [job] = useState(() => crypto.randomUUID());
  const [left, setLeft] = useState(all);
  const [at, setAt] = useState<'asking' | 'busy' | 'cut'>('asking');
  const [error, setError] = useState('');
  const stop = useRef(false);
  const told = (n: number) => done(plural(n, 'game'));
  const close = () => {
    // It goes on until its step is over, and then says what became of it.
    stop.current = true;
    if (at !== 'busy') onClose(left < all ? `${told(all - left)}.` : null);
  };
  async function go() {
    stop.current = false;
    setAt('busy');
    setError('');
    try {
      let rest = left;
      while (rest > 0 && !stop.current) {
        ({ left: rest } = await ask<{ left: number }>('/many', {
          action: what,
          job,
          games,
          filters,
        }));
        setLeft(rest);
      }
      if (rest > 0) setAt('cut');
      else onClose(`${told(all)}.`);
    } catch (e) {
      setError(reason(e));
      setAt('cut');
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="action-dialog ai-dialog">
        <DialogHeader>
          <DialogTitle>{title(plural(all, 'game'))}?</DialogTitle>
        </DialogHeader>
        <p>{about}</p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <output>
          {at !== 'asking' && (
            <>
              <progress max={all} value={all - left} aria-hidden="true" />
              {all - left} of {told(all)}
            </>
          )}
        </output>
        <div className="actions">
          <button
            type="button"
            className="secondary"
            onClick={at === 'busy' ? () => (stop.current = true) : close}
          >
            {at === 'busy' ? 'Stop' : at === 'cut' ? 'Close' : 'Cancel'}
          </button>
          <button
            type="button"
            className="danger"
            disabled={at === 'busy'}
            onClick={() => void go()}
          >
            {at === 'asking' ? title(plural(all, 'game')) : 'Continue'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
