'use client';
import { Download, Eye, Trash2 } from 'lucide-react';
import { one, plural } from '@/lib/ai-games/figures';
import type { RunView } from '@/lib/ai-games/keeper';
import type { GameRow, RunRow } from '@/lib/ai-games/library';
import { versionOf } from '@/lib/ai-games/log';
import { phaseText } from '@/lib/ai-games/watch';
import { ENJOYMENT } from './enjoyment';
import { downloadOf, hasLog, Outcome, styleName } from './game';

export type Live = Omit<RunRow, 'created'> & {
  game: Pick<NonNullable<RunView['game']>, 'id' | 'phase' | 'cycle'> | null;
};

export const Running = ({ run, onOpen }: { run: Live; onOpen: () => void }) => (
  <button type="button" className="panel ai-live" onClick={onOpen}>
    <span className="chip is-gold">
      {run.state === 'paused' ? 'Paused' : 'Running'}
    </span>
    <strong>{run.game ? `Game ${run.game.id}` : 'Starting'}</strong>
    <span>
      {versionOf(run.script)} · {run.players} players
      {run.game && ` · ${phaseText(run.game.phase, run.game.cycle)}`}
    </span>
    <span>
      {run.place} of {run.games} · {run.speed}x
    </span>
  </button>
);

/** The games, with what can be done to each. */
export function GameList({
  games,
  onGame,
  onRemove,
}: {
  games: readonly GameRow[];
  onGame: (id: number) => void;
  onRemove: (id: number) => void;
}) {
  return (
    <ul className="ai-list">
      {games.map((g) => (
        <li key={g.id}>
          <strong>{g.id}</strong>
          <span>
            {versionOf(g.script)} · {g.players} players
          </span>
          <span>{styleName(g.style)}</span>
          <Outcome game={g} />
          <span>{g.day === null ? '–' : plural(g.day, 'day')}</span>
          <span title={ENJOYMENT}>{one(g.enjoyment)}</span>
          <span className="ai-acts">
            <button
              type="button"
              className="icon-button"
              aria-label={`View game ${g.id}`}
              onClick={() => onGame(g.id)}
            >
              <Eye />
            </button>
            {hasLog(g) && (
              <a
                className="icon-button"
                aria-label={`Download game ${g.id}`}
                href={downloadOf(g.id)}
                download
              >
                <Download />
              </a>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label={`Delete game ${g.id}`}
              onClick={() => onRemove(g.id)}
            >
              <Trash2 />
            </button>
          </span>
        </li>
      ))}
    </ul>
  );
}
