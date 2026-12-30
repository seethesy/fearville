'use client';
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { writeFilters, type Filters } from '@/lib/ai-games/filters';
import { plural } from '@/lib/ai-games/figures';
import type { Many, Picked } from '@/lib/ai-games/many';
import { ManyDialog } from './many';
import { ask, reason } from './request';

const NONE: ReadonlySet<number> = new Set();
/**
 * The ticked games of the record. They were picked of the games one query
 * leaves, and are gone when the page has another.
 */
export function usePicked(query: string, onError: (text: string) => void) {
  const [last, setLast] = useState({ query, games: NONE });
  const [busy, setBusy] = useState(false);
  const picked = last.query === query ? last.games : NONE;
  return {
    picked,
    busy,
    clear: () => setLast({ query, games: NONE }),
    one: (id: number, on: boolean) => {
      const games = new Set(picked);
      if (on) games.add(id);
      else games.delete(id);
      setLast({ query, games });
    },
    /** Every game `of` leaves, whether the page has loaded it or not. */
    all: async (of: string) => {
      setBusy(true);
      try {
        const { games } = await ask<Picked>(of ? `/many?${of}` : '/many');
        setLast({ query: of, games: new Set(games) });
        onError('');
      } catch (e) {
        onError(reason(e));
      } finally {
        setBusy(false);
      }
    },
  };
}

/** How many games are ticked, and what can be done to them. */
export function SelectionBar({
  picked,
  filters,
  set,
  onSet,
  onClear,
  onDone,
}: {
  picked: ReadonlySet<number>;
  /** What they were picked of, for the admin history. */
  filters: Filters;
  /** The set of the only one that is ticked, when there is more of it. */
  set: string | null;
  onSet: (set: string) => void;
  onClear: () => void;
  /** Some of them are not what they were. */
  onDone: () => void;
}) {
  const [what, setWhat] = useState<Many | null>(null);
  const [said, setSaid] = useState('');
  const n = picked.size;
  return (
    // The number is heard as it changes, so it is there before anything is.
    <div className="ai-picked" data-any={n > 0}>
      <output>{n ? `${plural(n, 'game')} selected` : said}</output>
      {n > 0 && (
        <>
          {set && (
            <button
              type="button"
              className="secondary"
              onClick={() => onSet(set)}
            >
              Select its whole set
            </button>
          )}
          <button type="button" className="secondary" onClick={onClear}>
            Clear selection
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => setWhat('delete')}
          >
            <Trash2 />
            Delete
          </button>
        </>
      )}
      {what && (
        <ManyDialog
          what={what}
          games={[...picked]}
          filters={new URLSearchParams(writeFilters(filters)).toString()}
          onClose={(text) => {
            setWhat(null);
            if (text === null) return;
            setSaid(text);
            onDone();
          }}
        />
      )}
    </div>
  );
}
