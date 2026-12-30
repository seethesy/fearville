'use client';
import { Download, Eye, Trash2 } from 'lucide-react';
import { one, plural } from '@/lib/ai-games/figures';
import type { GameRow } from '@/lib/ai-games/library';
import { versionOf } from '@/lib/ai-games/log';
import { ENJOYMENT } from './enjoyment';
import { logState } from '@/lib/ai-games/kept';
import { Outcome, styleName } from './game';
import type { Ticked } from './selection';

/** The games, each with a box to tick and what can be done to it. */
export function GameList({
  games,
  ticked,
  onTick,
  onGame,
  onTake,
  onRemove,
}: {
  games: readonly GameRow[];
  /** The numbers of the ticked ones, also those that are not loaded. */
  ticked: Ticked;
  onTick: (game: GameRow, on: boolean) => void;
  onGame: (id: number) => void;
  onTake: (game: GameRow) => void;
  onRemove: (id: number) => void;
}) {
  return (
    <ul className="ai-list">
      {games.map((g) => (
        <li key={g.id} data-picked={ticked.has(g.id)}>
          <label className="ai-tick">
            <input
              type="checkbox"
              aria-label={`Select game ${g.id}`}
              checked={ticked.has(g.id)}
              onChange={(e) => onTick(g, e.target.checked)}
            />
          </label>
          <strong>{g.id}</strong>
          <span>
            {versionOf(g.script)} · {g.players} players
            {logState(g) === 'none' && ' · no log'}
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
            <button
              type="button"
              className="icon-button"
              aria-label={`Download game ${g.id}`}
              onClick={() => onTake(g)}
            >
              <Download />
            </button>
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
