'use client';
import { useEffect, useRef, useState } from 'react';
import { newDraft, type Draft } from '@/lib/ai-games/draft';
import { setOnly } from '@/lib/ai-games/filters';
import { keepView, viewNow } from './address';
import { Compare } from './compare';
import { Game } from './game';
import { KeyPage } from './key';
import { AiRecord } from './record';
import { Run } from './run';
import { Setup } from './setup';

type Page =
  | { at: 'record'; added?: string }
  | { at: 'setup' }
  | { at: 'compare' }
  | { at: 'key' }
  | { at: 'run'; id: string }
  | { at: 'game'; id: number };

/** The AI games of the Admin console: start them, watch them, read them. */
export function AiGames() {
  const [page, setPage] = useState<Page>({ at: 'record' });
  // Kept once games are started, to start more like them.
  const [draft, setDraft] = useState<Draft>(newDraft);
  const root = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const go = (to: Page) => {
    moved.current = true;
    setPage(to);
  };
  useEffect(() => {
    if (moved.current) root.current?.querySelector('h2')?.focus();
  }, [page]);
  const onRecord = () => go({ at: 'record' });
  const onGame = (id: number) => go({ at: 'game', id });
  const onRun = (id: string) => go({ at: 'run', id });
  const onAgain = (again: Draft) => {
    setDraft(again);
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
        <Setup
          draft={draft}
          setDraft={setDraft}
          onStarted={(id, waiting) => {
            // More like them are games of their own, on their own deals.
            setDraft({ ...draft, again: undefined, notes: undefined });
            if (waiting)
              go({ at: 'record', added: 'The new set waits for its turn.' });
            else onRun(id);
          }}
          onCancel={() => {
            setDraft(newDraft());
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
