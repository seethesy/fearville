'use client';
import { useState } from 'react';
import { FileX2, Trash2 } from 'lucide-react';
import { writeFilters, type Filters } from '@/lib/ai-games/filters';
import { plural } from '@/lib/ai-games/figures';
import {
  LOG_STATES,
  logState,
  pickedOf,
  type LogState,
  type Picked,
} from '@/lib/ai-games/kept';
import type { GameRow } from '@/lib/ai-games/library';
import type { Many } from '@/lib/ai-games/many';
import { ManyDialog } from './many';
import { ask, reason } from './request';

/** The numbers of the ticked games, and whether each has its log. */
export type Ticked = ReadonlyMap<number, LogState>;
const NONE: Ticked = new Map();
/** Every finished game an address leaves, loaded by the page or not. */
export const everyGame = (query: string) =>
  ask<Picked & { by: number }>(query ? `/many?${query}` : '/many');

/**
 * The ticked games of the record. They were picked of the games one query
 * leaves, and are gone when the page has another.
 */
export function useTicked(query: string, onError: (text: string) => void) {
  const [last, setLast] = useState({ query, games: NONE });
  const [busy, setBusy] = useState(false);
  const ticked = last.query === query ? last.games : NONE;
  return {
    ticked,
    busy,
    clear: () => setLast({ query, games: NONE }),
    one: (game: GameRow, on: boolean) => {
      const games = new Map(ticked);
      if (on) games.set(game.id, logState(game));
      else games.delete(game.id);
      setLast({ query, games });
    },
    all: async (of: string) => {
      setBusy(true);
      try {
        const picked = await everyGame(of);
        const games = new Map(
          LOG_STATES.flatMap((s) => picked[s].map((id) => [id, s] as const)),
        );
        setLast({ query: of, games });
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
  ticked,
  said,
  filters,
  set,
  onSet,
  onClear,
  onDone,
}: {
  ticked: Ticked;
  /** What to say while none is ticked. */
  said: string;
  /** What they were picked of, for the admin history. */
  filters: Filters;
  /** The set of the only one that is ticked, when there is more of it. */
  set: string | null;
  onSet: (set: string) => void;
  onClear: () => void;
  /** Some of them are not what they were. */
  onDone: (text: string) => void;
}) {
  const [what, setWhat] = useState<Many | null>(null);
  const n = ticked.size;
  const picked = pickedOf(ticked);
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
          {picked.none.length < n && (
            <button
              type="button"
              className="danger"
              onClick={() => setWhat('logs')}
            >
              <FileX2 />
              Remove logs
            </button>
          )}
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
          picked={picked}
          filters={new URLSearchParams(writeFilters(filters)).toString()}
          onClose={(text) => {
            setWhat(null);
            if (text !== null) onDone(text);
          }}
        />
      )}
    </div>
  );
}
