'use client';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Square } from 'lucide-react';
import { clock } from '@/lib/ai-games/entries';
import type { RunOrder, RunView } from '@/lib/ai-games/keeper';
import { joined, phaseText } from '@/lib/ai-games/watch';
import { PageTitle, Seg, SPEED_CHOICES } from './controls';
import { What } from './key';
import { LogView } from './log-view';
import { ask, reason, Refused } from './request';
import { Seats } from './seats';

/** How often the page asks what is new, in milliseconds. */
const LOOK = 1000;
const LOOK_PAUSED = 4000;

/** AI games as they are played: the game that is on, and what can be done. */
export function Run({
  id,
  onGame,
  onRecord,
}: {
  id: string;
  onGame: (id: number) => void;
  onRecord: () => void;
}) {
  const [view, setView] = useState<RunView | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [previous, setPrevious] = useState<number | null>(null);
  const [round, setRound] = useState(0);
  const shown = useRef<RunView['game']>(null);

  useEffect(() => {
    let here = true;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      const seen = shown.current;
      const last = seen ? seen.events.at(-1) : undefined;
      let wait = LOOK;
      try {
        const query = new URLSearchParams({
          id,
          game: String(seen?.id ?? 0),
          after: String(last?.n ?? 0),
        });
        const next = await ask<RunView>(`/run?${query}`);
        if (!here) return;
        if (seen && next.game && next.game.id !== seen.id) setPrevious(seen.id);
        shown.current = joined(seen, next.game);
        setView({ ...next, game: shown.current });
        setError('');
        if (next.state === 'paused') wait = LOOK_PAUSED;
      } catch (e) {
        if (!here) return;
        if (e instanceof Refused && e.code === 'AI_GAME_OVER') {
          setOver(true);
          setError('');
          return;
        }
        setError(reason(e));
        wait = LOOK_PAUSED;
      }
      timer = setTimeout(() => void look(), wait);
    };
    void look();
    return () => {
      here = false;
      clearTimeout(timer);
    };
  }, [id, round]);

  async function order(what: RunOrder) {
    setBusy(true);
    try {
      await ask('/run', { id, ...what });
      setError('');
    } catch (e) {
      setError(reason(e));
    } finally {
      setBusy(false);
      // What the order did shows at once.
      setRound((n) => n + 1);
    }
  }

  const game = view?.game;
  const paused = view?.state === 'paused';
  return (
    <>
      <div className="ai-top">
        <PageTitle>{game ? `Game ${game.id}` : 'AI games'}</PageTitle>
        {view && (
          <>
            <output className="chip is-gold">
              {over
                ? 'Over'
                : paused
                  ? 'Paused'
                  : game
                    ? phaseText(game.phase, game.cycle)
                    : 'Starting'}
            </output>
            {game && (
              <span className="ai-place">
                <span className="sr-only">Table time </span>
                {clock(game.at)}
              </span>
            )}
            <span className="ai-place">
              {view.place} of {view.games}
            </span>
          </>
        )}
        {previous && (
          <button
            type="button"
            className="secondary"
            onClick={() => onGame(previous)}
          >
            View game {previous}
          </button>
        )}
        <button type="button" className="secondary" onClick={onRecord}>
          All games
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {over ? (
        <div className="panel ai-controls">
          <p>{game ? `Game ${game.id} is over.` : 'These games are over.'}</p>
          {game && (
            <button
              type="button"
              className="primary button-small"
              onClick={() => onGame(game.id)}
            >
              See how it ended
            </button>
          )}
        </div>
      ) : view ? (
        <div className="panel ai-controls">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void order({ action: paused ? 'resume' : 'pause' })}
          >
            {paused ? <Play /> : <Pause />}
            {paused ? 'Resume' : 'Pause'}
          </button>
          <Seg
            label="Speed"
            help={<What topic="speed" />}
            options={SPEED_CHOICES}
            value={view.speed}
            disabled={busy}
            onChange={(speed) => void order({ action: 'speed', speed })}
          />
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={() => void order({ action: 'stop' })}
          >
            <Square />
            Stop
          </button>
        </div>
      ) : (
        !error && <p className="muted">Loading…</p>
      )}
      {game && (
        <div className="ai-cols">
          <section className="panel">
            <h3>Players</h3>
            <Seats seats={game.seats} />
          </section>
          <section className="panel">
            <h3>Log</h3>
            <LogView game={game.id} seats={game.seats} events={game.events} />
          </section>
        </div>
      )}
    </>
  );
}
