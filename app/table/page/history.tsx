'use client';
import { useState } from 'react';
import { Sheet } from '@/components/ui/sheet';
import { useOlderFeed } from '@/hooks/use-older-feed';
import type { GameView } from '@/lib/game/view';
import { Confirm } from './confirm.tsx';
import {
  goBackQuestion,
  recentDecisions,
  type Decision,
} from './controls-model.ts';
import { type TableContext } from './display.tsx';

/**
 * The Storyteller's Decision history: every decision, newest first and in
 * pages, each with a way back to just before it, which says what that loses.
 * The game's own log follows.
 */
export function DecisionHistory({
  game,
  open,
  onClose,
  submit,
  controlPending,
  socket,
}: Pick<TableContext, 'game' | 'submit' | 'controlPending' | 'socket'> & {
  open: boolean;
  onClose: () => void;
}) {
  const log = useOlderFeed<GameView['log'][number]>(
    'log',
    game.feeds?.log ?? null,
  );
  const history = useOlderFeed<Decision>(
    'history',
    game.feeds?.history ?? null,
  );
  const [asked, setAsked] = useState('');
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState('');
  const once = <T extends { id: string }>(items: T[]) =>
    items.filter((item, i) => items.findIndex((x) => x.id === item.id) === i);
  const rewind = game.controls.find((c) => c.action === 'rewind');
  const recent = recentDecisions(rewind);
  const decisions = once([
    ...recent,
    // Going back may have undone some of the older ones already loaded.
    ...history.items
      .filter((d) => d.at <= (recent.at(-1)?.at ?? 0))
      .toReversed(),
  ]);
  const entries = once([...log.items, ...game.log]).toReversed();
  const question = goBackQuestion(decisions, asked);
  const busy = !!rewind && controlPending(rewind) !== 'idle';
  const time = (at: number) => new Date(at).toLocaleTimeString();
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Decision history"
    >
      <div className="decision-history">
        {(refused || log.error || history.error) && (
          <p className="error" role="alert">
            {refused || log.error || history.error}
          </p>
        )}
        {decisions.length ? (
          <ol className="decision-list" aria-label="Decisions">
            {decisions.map((d) => (
              <li className="decision-row" key={d.id}>
                <div>
                  <time className="figure">{time(d.at)}</time>
                  <span className="decision-text">{d.text}</span>
                </div>
                <button
                  type="button"
                  className="row-action"
                  aria-label={`Go back to before ${d.text}`}
                  disabled={!socket.connected || busy}
                  onClick={() => {
                    setRefused('');
                    setAsked(d.id);
                    setAsking(true);
                  }}
                >
                  Go back
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">No decisions yet.</p>
        )}
        {history.before && (
          <button
            type="button"
            className="secondary full"
            disabled={history.busy}
            onClick={() => void history.load()}
          >
            Load earlier decisions
          </button>
        )}
        <h3>Game log</h3>
        {entries.map((entry) => (
          <article className="log-entry" key={entry.id}>
            <small className="figure">{time(entry.at)}</small>
            <p>{entry.text}</p>
          </article>
        ))}
        {log.before && (
          <button
            type="button"
            className="secondary full"
            disabled={log.busy}
            onClick={() => void log.load()}
          >
            Load older history
          </button>
        )}
      </div>
      <Confirm
        open={asking && !!question && !!rewind}
        title={question?.title ?? ''}
        text={question?.text ?? ''}
        action="Go back"
        back="Cancel"
        danger
        connected={socket.connected && !busy}
        onClose={() => setAsking(false)}
        onAction={async () => {
          setAsking(false);
          const error = await submit(rewind, { history: asked }, true);
          setRefused(error);
          if (!error) onClose();
        }}
      />
    </Sheet>
  );
}
