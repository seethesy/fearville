'use client';
import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { dealWords, type Kept } from '@/lib/ai-games/again';
import { runOf, type Draft } from '@/lib/ai-games/draft';
import { againDraft } from '@/lib/ai-games/reopen';
import { Seg } from './controls';
import { ask, reason } from './request';

/** Opens New AI game with the settings of games there already are. */
export function RunAgain({
  query,
  children = 'Run again',
  onOpen,
}: {
  /** `game=` or `set=` and which one. */
  query: string;
  children?: string;
  onOpen: (draft: Draft) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function open() {
    setBusy(true);
    setError('');
    try {
      onOpen(againDraft(await ask<Kept>(`/again?${query}`)));
    } catch (e) {
      setError(reason(e));
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="secondary"
        disabled={busy}
        onClick={() => void open()}
      >
        <RotateCcw />
        {children}
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}

const DEALS = [
  { id: 'new', name: 'New deals' },
  { id: 'same', name: 'The same deals' },
] as const;
/** Whose settings the form has, and whether the old deals are played again. */
export function AgainPanel({
  draft,
  setDraft,
}: {
  draft: Draft;
  setDraft: (draft: Draft) => void;
}) {
  const { again } = draft;
  if (!again) return null;
  const { kept, of, same } = again;
  return (
    <section className="panel">
      <h3>Run again</h3>
      <div className="ai-row">
        {kept.game && kept.games > 1 && (
          <Seg
            label="Settings of"
            options={[
              { id: 'game', name: `Game ${kept.game.id}` },
              { id: 'set', name: `Its set of ${kept.games}` },
            ]}
            value={of}
            onChange={(id) => setDraft(againDraft(kept, id, same))}
          />
        )}
        <Seg
          label="Deals"
          options={DEALS}
          value={same ? 'same' : 'new'}
          onChange={(id) =>
            setDraft({ ...draft, again: { ...again, same: id === 'same' } })
          }
        />
      </div>
      <output className="hint">{dealWords(again, runOf(draft))}</output>
    </section>
  );
}
