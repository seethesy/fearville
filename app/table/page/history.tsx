'use client';
import { useOlderFeed } from '@/hooks/use-older-feed';
import type { GameView } from '@/lib/game/view';
import type { Control } from '@/lib/game/types';
import {
  olderDecision,
  recentDecisions,
  type Decision,
} from './controls-model.ts';

/**
 * The Storyteller's Decision history: every decision, newest first, each
 * with "Revert to this decision" (its confirmation is the revert control's
 * own dialog), then the game log. Shown inside the Decision history dialog.
 */
export function TableHistory({
  game,
  onRevert,
}: {
  game: GameView;
  /** Opens the revert confirmation for one decision. */
  onRevert: (control: Control) => void;
}) {
  const log = useOlderFeed<GameView['log'][number]>(
    'log',
    game.feeds?.log ?? null,
  );
  const history = useOlderFeed<{ id: string; at: number; text: string }>(
    'history',
    game.feeds?.history ?? null,
  );
  const entries = [...log.items, ...game.log].filter(
    (item, i, all) => all.findIndex((x) => x.id === item.id) === i,
  );
  const rewind = game.controls.find((c) => c.action === 'rewind');
  const decisions: Decision[] = [
    ...recentDecisions(rewind),
    ...history.items.slice().reverse().map(olderDecision),
  ].filter((item, i, all) => all.findIndex((x) => x.id === item.id) === i);
  const revert = (entry: Decision) =>
    rewind &&
    onRevert({
      ...rewind,
      title: 'Revert to this decision',
      fields: [
        {
          key: 'history',
          label: 'Restore state before',
          type: 'select',
          value: entry.id,
          options: [{ value: entry.id, label: entry.text }],
        },
      ],
    });
  return (
    <div className="decision-history">
      {decisions.length ? (
        <ol className="decision-list" aria-label="Decisions">
          {decisions.map((entry) => (
            <li className="decision-row" key={entry.id}>
              <time>{entry.time}</time>
              <span className="decision-text">{entry.text}</span>
              <button
                type="button"
                className="row-action"
                aria-label={`Revert to this decision: ${entry.text}`}
                onClick={() => revert(entry)}
              >
                Revert to this decision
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
          className="secondary"
          disabled={history.busy}
          onClick={() => void history.load()}
        >
          Load earlier decisions
        </button>
      )}
      <h3>Game log</h3>
      {entries
        .slice()
        .reverse()
        .map((entry) => (
          <article className="log-entry" key={entry.id}>
            <small>{new Date(entry.at).toLocaleTimeString()}</small>
            <p>{entry.text}</p>
          </article>
        ))}
      {log.before && (
        <button
          type="button"
          className="secondary"
          disabled={log.busy}
          onClick={() => void log.load()}
        >
          Load older history
        </button>
      )}
      {(log.error || history.error) && (
        <p className="error" role="alert">
          {log.error || history.error}
        </p>
      )}
    </div>
  );
}
