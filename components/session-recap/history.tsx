'use client';
import { LoadError, LoadingList } from '@/components/loading';
import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Crown, Moon, Sun } from 'lucide-react';
import type { GameView } from '@/lib/game/view';
import { SCRIPTS } from '@/lib/game/types';
import { PlayerAvatar } from '../player-avatar';
import { RoleIcon } from '../role-icon';
import { Sheet } from '../ui/sheet';
import {
  type Recap,
  type RecapPlayer,
  roleColor,
  gameDuration,
} from './shared.tsx';
import { PlayerDetails } from './details.tsx';
import { RecapRating } from '../social/rate-storyteller';
import { winnerSentence, winnerVerdict } from '@/lib/game/winner';
import { countOf } from '@/lib/utils';
import { storyLines } from '@/lib/game/story-notes';
export function SessionRecaps({
  game,
  expanded = false,
  onReopen,
}: {
  game: Pick<GameView, 'recaps' | 'me' | 'host'>;
  expanded?: boolean;
  /** Opens the last game's ending again, while its votes are open. */
  onReopen?: () => void;
}) {
  const [selected, setSelected] = useState<{
    recap: string;
    player: string;
  } | null>(null);
  const summary = game.recaps.find((r) => r.id === selected?.recap);
  const selectionKey = `${selected?.recap}:${selected?.player}:${summary?.detailsRevision}`;
  const [loaded, setLoaded] = useState<{ key: string; recap: Recap } | null>(
    null,
  );
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!summary?.detailsDeferred || !selected) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ id: summary.id, pov: game.me });
    void fetch('/api/table/recap?' + params, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = (await response.json()) as {
          recap: Recap;
          error?: string;
        };
        if (!response.ok)
          throw Error(data.error || 'Could not load this recap.');
        if (!controller.signal.aborted)
          setLoaded({ key: selectionKey, recap: data.recap });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setLoadError(
            error instanceof Error
              ? error.message
              : 'Could not load this recap.',
          );
      });
    return () => controller.abort();
  }, [
    summary?.detailsDeferred,
    summary?.id,
    selected,
    selectionKey,
    game.me,
    attempt,
  ]);
  const recap = loaded?.key === selectionKey ? loaded.recap : summary;
  const player = recap?.players.find((p) => p.id === selected?.player);
  // The sheet keeps its player while it slides away.
  const [shown, setShown] = useState<{
    recap: Recap;
    player: RecapPlayer;
  } | null>(null);
  if (recap && player && (shown?.recap !== recap || shown.player !== player))
    setShown({ recap, player });
  const numberOf = (r: Recap) =>
    r.number ?? game.recaps.findIndex(({ id }) => id === r.id) + 1;
  const titleOf = (r: Recap) => `Session ${numberOf(r)}`;
  // The latest game first.
  const recaps = game.recaps.toReversed();
  return (
    <section className="session-recaps">
      {!game.recaps.length && (
        <div className="panel">
          <h2>Session Recap</h2>
          <p>Your completed games will appear here.</p>
        </div>
      )}
      {recaps.map((r) => (
        <PastGame
          key={r.id}
          recap={r}
          title={titleOf(r)}
          me={game.me}
          host={game.host}
          expanded={expanded}
          onReopen={onReopen}
          onPlayer={(player) => {
            setLoaded(null);
            setLoadError('');
            setSelected({ recap: r.id, player });
          }}
        />
      ))}
      <Sheet
        open={!!player}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title={shown?.player.name}
        lead={
          shown && (
            <PlayerAvatar
              avatar={shown.player.avatar}
              backdrop={shown.player.backdrop}
              id={shown.player.id}
              dead={shown.player.alive === false}
            />
          )
        }
      >
        {shown && (
          <p className="muted">
            {shown.player.role} · {titleOf(shown.recap)}
          </p>
        )}
        {shown &&
          (shown.recap.detailsDeferred ? (
            <div>
              {loadError ? (
                <LoadError
                  message={loadError}
                  retry={() => {
                    setLoadError('');
                    setAttempt((old) => old + 1);
                  }}
                />
              ) : (
                <LoadingList />
              )}
            </div>
          ) : (
            <PlayerDetails
              key={shown.recap.id + shown.player.id}
              recap={shown.recap}
              player={shown.player}
            />
          ))}
      </Sheet>
    </section>
  );
}

/** The players with the most MVP votes; none when nobody voted. */
function mvpsOf(recap: Recap) {
  const votes = (p: RecapPlayer) => recap.mvpCounts[p.id] ?? 0;
  const most = Math.max(0, ...recap.players.map(votes));
  return most ? recap.players.filter((p) => votes(p) === most) : [];
}

const WON = {
  good: 'Good won',
  evil: 'Evil won',
  jester: 'The Jester won',
};

/**
 * One finished game: who won, how long it took and its MVP, over everything
 * kept of it, with a row for each player that opens what they did.
 */
function PastGame({
  recap: r,
  title,
  me,
  host,
  expanded,
  onReopen,
  onPlayer,
}: {
  recap: Recap;
  title: string;
  me: string;
  host: boolean;
  expanded: boolean;
  onReopen?: () => void;
  onPlayer: (id: string) => void;
}) {
  const mine = r.players.find((p) => p.id === me);
  const { side, headline } = winnerVerdict(r.winner);
  const Mark = side === 'evil' ? Moon : Sun;
  const mvps = mvpsOf(r);
  return (
    <details className="panel past-game" open={expanded || undefined}>
      <summary>
        <span className="past-game-mark" data-side={side ?? undefined}>
          {side === 'jester' ? (
            <RoleIcon role={side} />
          ) : (
            <Mark aria-hidden="true" />
          )}
        </span>
        <span className="past-game-name">
          <strong>{side ? WON[side] : headline}</strong>
          <small>
            <span>{title}</span> · {gameDuration(r)}
          </small>
          {!host && (
            <small>
              {mine ? (
                <>
                  You were{' '}
                  <b style={{ color: roleColor(mine) }}>
                    {mine.role || 'unassigned'}
                  </b>
                </>
              ) : (
                'Not in this session'
              )}
            </small>
          )}
        </span>
        {mvps.length > 0 && (
          <span className="past-game-mvp">
            <Crown aria-hidden="true" />
            <span className="sr-only">
              MVP: {mvps.map((p) => p.name).join(', ')}
            </span>
            {mvps.length > 1 ? (
              <b className="figure" aria-hidden="true">
                {mvps.length}
              </b>
            ) : (
              <PlayerAvatar
                avatar={mvps[0].avatar}
                backdrop={mvps[0].backdrop}
                id={mvps[0].id}
              />
            )}
          </span>
        )}
        <ChevronDown className="past-game-open" aria-hidden="true" />
      </summary>
      {/* A game the AI Storyteller ran has no Storyteller to rate. */}
      {!host && r.storyteller !== 'ai' && <RecapRating game={r.id} />}
      <h3>{winnerSentence(r.winner)}</h3>
      <p className="muted">
        {SCRIPTS[r.script]}
        {r.ranked !== undefined && ` · ${r.ranked ? 'Rated' : 'Not rated'}`}
      </p>
      {onReopen && r.voting && (
        <button type="button" className="secondary" onClick={onReopen}>
          Open the ending and MVP vote
        </button>
      )}
      <StoryNotes recap={r} />
      <ol className="past-players" aria-label="Players in seat order">
        {r.players.map((p) => {
          const votes = r.mvpCounts[p.id] ?? 0;
          return (
            <li key={p.id}>
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => onPlayer(p.id)}
              >
                <PlayerAvatar
                  avatar={p.avatar}
                  backdrop={p.backdrop}
                  id={p.id}
                  dead={p.alive === false}
                />
                <span className="past-player-name">
                  <strong>{p.name}</strong>
                  <small>
                    <span style={{ color: roleColor(p) }}>
                      {p.role || 'Unassigned'}
                    </span>
                    {p.alive === false && ' · Dead'}
                  </small>
                </span>
                {votes > 0 && (
                  <span className="past-player-votes">
                    <Crown aria-hidden="true" />
                    <b className="figure" aria-hidden="true">
                      {votes}
                    </b>
                    <span className="sr-only">
                      {countOf(votes, 'MVP vote')}
                    </span>
                  </span>
                )}
                <ChevronRight aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ol>
    </details>
  );
}

/** What the AI Storyteller explains of a game's turns, for its players. */
function StoryNotes({ recap }: { recap: Recap }) {
  const lines = storyLines(recap);
  if (!lines.length) return null;
  return (
    <section className="recap-story" aria-label="How the story turned">
      <h4>How the story turned</h4>
      <ul>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}
