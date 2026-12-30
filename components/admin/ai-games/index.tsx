'use client';
import { useEffect, useRef, useState } from 'react';
import type { Draft } from '@/lib/ai-games/draft';
import { plural } from '@/lib/ai-games/figures';
import { setOnly } from '@/lib/ai-games/filters';
import { oneSetup } from '@/lib/ai-games/setups';
import { keepView, viewNow } from './address';
import { Compare } from './compare';
import { Game } from './game';
import { KeyPage } from './key';
import { AiRecord } from './record';
import { Run } from './run';
import { NewGames } from './setups';

type Page =
  | { at: 'record'; added?: string }
  | { at: 'setup' }
  | { at: 'compare' }
  | { at: 'key' }
  | { at: 'run'; id: string }
  | { at: 'game'; id: number };

/** The AI games of the Admin console: start them, watch them, read them. */
export function AiGames({
  onHold,
}: {
  /** Told how many sets would be lost if the page were left now. */
  onHold?: (sets: number) => void;
}) {
  const [page, setPage] = useState<Page>({ at: 'record' });
  // Kept once games are started, to start more like them.
  const [setups, setSetups] = useState(oneSetup);
  const root = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const go = (to: Page) => {
    moved.current = true;
    setPage(to);
  };
  useEffect(() => {
    if (moved.current) root.current?.querySelector('h2')?.focus();
  }, [page]);
  const held = page.at === 'setup' ? setups.list.length : 0;
  useEffect(() => {
    onHold?.(held > 1 ? held : 0);
    return () => onHold?.(0);
  }, [held, onHold]);
  const onRecord = () => go({ at: 'record' });
  const onGame = (id: number) => go({ at: 'game', id });
  const onRun = (id: string) => go({ at: 'run', id });
  const onAgain = (again: Draft) => {
    setSetups(oneSetup(again));
    go({ at: 'setup' });
  };
  return (
    <div className="ai-games" ref={root}>
      {page.at === 'record' && (
        <AiRecord
          added={page.added}
          onNew={() => go({ at: 'setup' })}
          onCompare={() => go({ at: 'compare' })}
          onKey={() => go({ at: 'key' })}
          onRun={onRun}
          onGame={onGame}
          onAgain={onAgain}
        />
      )}
      {page.at === 'setup' && (
        <NewGames
          setups={setups}
          setSetups={setSetups}
          onAdded={(id, waiting) => {
            const { list } = setups;
            // More like them are games of their own, on their own deals.
            setSetups(
              oneSetup({
                ...list.at(-1)!.draft,
                again: undefined,
                notes: undefined,
              }),
            );
            if (list.length > 1)
              go({
                at: 'record',
                added: `${plural(list.length, 'set')} were added.`,
              });
            else if (waiting)
              go({ at: 'record', added: 'The new set waits for its turn.' });
            else onRun(id);
          }}
          onCancel={() => {
            setSetups(oneSetup());
            onRecord();
          }}
        />
      )}
      {page.at === 'compare' && <Compare onRecord={onRecord} />}
      {page.at === 'key' && <KeyPage onRecord={onRecord} />}
      {page.at === 'run' && (
        <Run key={page.id} id={page.id} onGame={onGame} onRecord={onRecord} />
      )}
      {page.at === 'game' && (
        <Game
          key={page.id}
          id={page.id}
          onRecord={onRecord}
          onSet={(set) => {
            keepView({ ...viewNow(), filters: setOnly(set) });
            onRecord();
          }}
          onAgain={onAgain}
        />
      )}
    </div>
  );
}
