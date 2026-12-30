'use client';
import { useEffect, useState } from 'react';
import { Download, FileX2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { plural } from '@/lib/ai-games/figures';
import {
  countOf,
  inWords,
  logState,
  pickedOf,
  type Picked,
} from '@/lib/ai-games/kept';
import type { GameRow } from '@/lib/ai-games/library';
import { ManyDialog } from './many';
import { reason } from './request';
import { everyGame } from './selection';

const DOWNLOAD = '/api/admin/ai-games/download';

/**
 * Takes games away as a zip, with or without the questions for an LLM. Once
 * the file is asked for it offers to remove their logs, which it never does by
 * itself: it cannot know whether the file was saved.
 */
export function Take({
  what,
  onClose,
  onRemoved,
}: {
  /** One game, or every game the filters in an address leave. */
  what: GameRow | string;
  onClose: () => void;
  /** Some of the logs are gone. It is told in the text. */
  onRemoved: (text: string) => void;
}) {
  const filters = typeof what === 'string' ? what : '';
  const one = typeof what === 'string' ? null : what;
  const [picked, setPicked] = useState<(Picked & { by?: number }) | null>(
    one && pickedOf([[one.id, logState(one)]]),
  );
  const [error, setError] = useState('');
  const [questions, setQuestions] = useState(false);
  const [step, setStep] = useState<'' | 'taken' | 'removing'>('');
  useEffect(() => {
    if (typeof what !== 'string') return;
    let here = true;
    everyGame(what)
      .then((p) => here && setPicked(p))
      .catch((e: unknown) => here && setError(reason(e)));
    return () => {
      here = false;
    };
  }, [what]);
  if (step === 'removing' && picked)
    return (
      <ManyDialog
        what="logs"
        picked={picked}
        filters={filters}
        onClose={(text) => (text === null ? onClose() : onRemoved(text))}
      />
    );
  const query = [
    one ? `game=${one.id}` : filters,
    picked?.by && `by=${picked.by}`,
    questions && 'questions=1',
  ]
    .filter(Boolean)
    .join('&');
  const bare = picked?.none ?? [];
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="action-dialog ai-dialog">
        <DialogHeader>
          <DialogTitle>
            Download{' '}
            {one
              ? `game ${one.id}`
              : picked
                ? plural(countOf(picked), 'game')
                : 'games'}
          </DialogTitle>
        </DialogHeader>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {bare.length > 0 && (
          <p>
            {one
              ? 'It has no log. Its numbers are in the tables.'
              : `Without a log, but with their numbers in the tables: ${inWords(bare)}.`}
          </p>
        )}
        <label className="check-field">
          <input
            type="checkbox"
            checked={questions}
            onChange={(e) => setQuestions(e.target.checked)}
          />
          With the questions for an LLM’s marks
        </label>
        <div className="actions">
          <button type="button" className="secondary" onClick={onClose}>
            Close
          </button>
          {picked ? (
            <a
              className="primary button-small"
              href={`${DOWNLOAD}?${query}`}
              download
              onClick={() => setStep('taken')}
            >
              <Download />
              Download
            </a>
          ) : (
            !error && <span className="muted">Loading…</span>
          )}
        </div>
        {step === 'taken' && picked && bare.length < countOf(picked) && (
          <div className="ai-offer">
            <p>Once the file is saved and opens, its logs can go from here.</p>
            <button
              type="button"
              className="danger"
              onClick={() => setStep('removing')}
            >
              <FileX2 />
              {one
                ? 'Remove this log from the site'
                : 'Remove these logs from the site'}
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
