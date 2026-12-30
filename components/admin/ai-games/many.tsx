'use client';
import { useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { plural } from '@/lib/ai-games/figures';
import { LOG_STATES, type Picked } from '@/lib/ai-games/kept';
import type { Many } from '@/lib/ai-games/many';
import { ask, reason } from './request';

type Words = {
  /** Which of the picked games it is done to. */
  of: (picked: Picked) => number[];
  title: (n: number) => string;
  about: string;
  /** What is left out, and why. */
  but?: (picked: Picked) => string[];
  done: (n: number) => string;
};
const logs = (n: number) => plural(n, 'log');
const games = (n: number) => plural(n, 'game');
const WORDS: Record<Many, Words> = {
  delete: {
    of: (picked) => LOG_STATES.flatMap((s) => picked[s]),
    title: (n) => `Delete ${games(n)}`,
    about: 'The logs, the marks and their part of the stats go too, for good.',
    done: (n) => `${games(n)} deleted`,
  },
  logs: {
    of: (picked) => picked.kept,
    title: (n) => `Remove ${logs(n)} from the site`,
    about:
      'Check first that the logs are in a file you downloaded, and that it opens. A removed log cannot be brought back. The games stay in the list and in every figure.',
    but: ({ held, none }) => [
      ...(held.length
        ? [
            `${games(held.length)} ${held.length === 1 ? 'keeps its log' : 'keep their logs'}, because the parts of the enjoyment score are not saved yet.`,
          ]
        : []),
      ...(none.length
        ? [
            `${games(none.length)} ${none.length === 1 ? 'has' : 'have'} no log.`,
          ]
        : []),
    ],
    done: (n) => `${logs(n)} removed`,
  },
};

/**
 * Asks once and does it to exactly the games it counted, step by step. When it
 * stops halfway it says how far it came, and can go on from there.
 */
export function ManyDialog({
  what,
  picked,
  filters,
  onClose,
}: {
  what: Many;
  picked: Picked;
  /** What they were picked of, as the address has it. */
  filters: string;
  /** What to say of it, or null when nothing was done. */
  onClose: (text: string | null) => void;
}) {
  const { of, title, about, but, done } = WORDS[what];
  // What was counted at first, whatever the page learns in the meantime.
  const [{ job, list, notes }] = useState(() => ({
    // One number for the whole of it, however often it is tried.
    job: crypto.randomUUID(),
    list: of(picked),
    notes: but?.(picked) ?? [],
  }));
  const all = list.length;
  const [left, setLeft] = useState(all);
  const [at, setAt] = useState<'asking' | 'busy' | 'cut'>('asking');
  const [error, setError] = useState('');
  const stop = useRef(false);
  /** Whether what opened this may be gone when it closes. */
  const over = useRef(false);
  const end = (text: string | null) => {
    over.current = text !== null;
    onClose(text);
  };
  const close = () => {
    // It goes on until its step is over, and then says what became of it.
    stop.current = true;
    if (at !== 'busy') end(left < all ? `${done(all - left)}.` : null);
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
          games: list,
          filters,
        }));
        setLeft(rest);
      }
      if (rest > 0) setAt('cut');
      else end(`${done(all)}.`);
    } catch (e) {
      setError(reason(e));
      setAt('cut');
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        className="action-dialog ai-dialog"
        finalFocus={() =>
          over.current
            ? document.querySelector<HTMLElement>('.ai-games h2')
            : true
        }
      >
        <DialogHeader>
          <DialogTitle>{title(all)}?</DialogTitle>
        </DialogHeader>
        <p>{about}</p>
        {notes.map((note) => (
          <p key={note}>{note}</p>
        ))}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <output>
          {at !== 'asking' && (
            <>
              <progress max={all} value={all - left} aria-hidden="true" />
              {all - left} of {done(all)}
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
            disabled={at === 'busy' || !all}
            onClick={() => void go()}
          >
            {at !== 'asking'
              ? 'Continue'
              : what === 'logs'
                ? 'Remove logs'
                : title(all)}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
