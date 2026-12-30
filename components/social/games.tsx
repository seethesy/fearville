'use client';
// A player's finished games: a row for each, and the sheet a row opens with
// everything kept of that game. The recap is only in the player's own.
import { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import AppLink from '@/components/app-link';
import { HistoryRecap } from '@/components/hub/history-recap';
import { RoleIcon } from '@/components/role-icon';
import { showNotice } from '@/components/short-notice';
import { Sheet } from '@/components/ui/sheet';
import { SCRIPTS } from '@/lib/game/types';
import { winnerSentence } from '@/lib/game/winner';
import { gameOutcome } from '@/lib/social/derive';
import type { RecentGame } from '@/lib/social/stats';
import { countOf } from '@/lib/utils';
import { load, when } from './api';
import { RATED, RecapRating } from './rate-storyteller';

const titleOf = (g: RecentGame) =>
  g.storyteller ? 'Storyteller' : (g.roleName ?? 'Player');
const scriptOf = (g: RecentGame) =>
  SCRIPTS[g.script as keyof typeof SCRIPTS] ?? 'Legacy script';
const signed = (n: number) => (n < 0 ? '−' : '+') + Math.abs(n);
const isRated = (g: RecentGame) => !!g.ranked && !g.storyteller;
const rounded = (n: number | null) => (n == null ? '–' : Math.round(n));

function GameIcon({ game }: { game: RecentGame }) {
  return (
    <span className="game-icon" data-team={game.team ?? undefined}>
      {game.role ? (
        <RoleIcon role={game.role} />
      ) : (
        <BookOpen size={22} aria-hidden="true" />
      )}
    </span>
  );
}

function GameRow({ game, onOpen }: { game: RecentGame; onOpen: () => void }) {
  const { word, tone } = gameOutcome(game);
  return (
    <li className="game-row">
      <button type="button" onClick={onOpen}>
        <GameIcon game={game} />
        <span className="game-what">
          <strong>{titleOf(game)}</strong>
          <small>{scriptOf(game)}</small>
          <small>{when(game.ended)}</small>
        </span>
        <span className="game-result" data-tone={tone}>
          <b>{word}</b>
          {isRated(game) && <small>{signed(game.eloDelta)} Elo</small>}
        </span>
      </button>
      {game.canRate && <RecapRating game={game.id} brief />}
    </li>
  );
}

function GameFacts({ game: g }: { game: RecentGame }) {
  return (
    <ul className="game-facts">
      <li>
        {g.winner === 'jester' ? (
          winnerSentence(g.reason)
        ) : (
          <>
            {g.winner === 'good' ? 'Good' : 'Evil'} won
            {g.reason && ` · ${g.reason}`}
          </>
        )}
      </li>
      <li>
        {scriptOf(g)} · {g.ranked ? 'Rated' : 'Not rated'} ·{' '}
        {countOf(g.players, 'player')}
      </li>
      <li>
        {g.storyteller ? 'Your table' : `${g.hostName}’s table`} · {g.code} ·{' '}
        {Math.max(0, Math.round((g.ended - g.started) / 60_000))} min
      </li>
      <li>
        {g.xp.toLocaleString(undefined, { maximumFractionDigits: 2 })} XP
        {!!g.mvpVotes && ` · ${countOf(g.mvpVotes, 'MVP vote')}`}
        {isRated(g) &&
          ` · ${signed(g.eloDelta)} Elo (started at ${g.ratingBefore})`}
      </li>
      {!g.storyteller && (
        <li>
          Opponent Elo {rounded(g.averageOpponentElo)} · Teammate Elo{' '}
          {rounded(g.averageTeamElo)}
        </li>
      )}
    </ul>
  );
}

export function RecentGames({
  games,
  handle,
}: {
  games: RecentGame[];
  /** Another player's games: their rows have no recap. */
  handle?: string;
}) {
  return (
    <Games
      key={
        (handle ?? 'self') +
        games.map((g) => `${g.id}:${g.xp}:${g.eloDelta}`).join('|')
      }
      games={games}
      handle={handle}
    />
  );
}

function Games({ games, handle }: { games: RecentGame[]; handle?: string }) {
  const [rows, setRows] = useState(games);
  const [next, setNext] = useState(games.length === 20 ? 20 : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  // Kept while the sheet closes, so it does not empty on its way out.
  const [game, setGame] = useState<RecentGame>();

  // A game leaves its stars once it is rated, here or in its recap.
  useEffect(() => {
    const rated = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      setRows((all) =>
        all.map(({ canRate, ...row }) =>
          canRate && row.id !== id ? { ...row, canRate } : row,
        ),
      );
      showNotice('Rating saved.');
    };
    window.addEventListener(RATED, rated);
    return () => window.removeEventListener(RATED, rated);
  }, []);

  async function more() {
    setBusy(true);
    setError('');
    try {
      const page = await load<{
        games: RecentGame[];
        nextOffset: number | null;
      }>(
        `/api/social/history?offset=${next}${handle ? '&handle=' + encodeURIComponent(handle) : ''}`,
      );
      setRows((all) => [
        ...all,
        ...page.games.filter((g) => !all.some((row) => row.id === g.id)),
      ]);
      setNext(page.nextOffset);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load history.');
    } finally {
      setBusy(false);
    }
  }

  if (!rows.length)
    return handle ? (
      <p className="muted">No finished games yet.</p>
    ) : (
      <div className="games-none">
        <p className="muted">
          Every game you finish or run is kept here, with your role, how it
          ended and its recap.
        </p>
        <AppLink className="secondary" href="/">
          Find a table
        </AppLink>
      </div>
    );
  return (
    <>
      <ul className="game-rows">
        {rows.map((row) => (
          <GameRow
            key={row.id}
            game={row}
            onOpen={() => {
              setGame(row);
              setOpen(true);
            }}
          />
        ))}
      </ul>
      {next !== null && (
        <button
          className="secondary full"
          disabled={busy}
          onClick={() => void more()}
        >
          {busy ? 'Loading…' : 'Load older games'}
        </button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {game && (
        <Sheet
          open={open}
          onOpenChange={setOpen}
          lead={<GameIcon game={game} />}
          title={titleOf(game)}
        >
          <GameFacts game={game} />
          {!handle && <HistoryRecap key={game.id} id={game.id} />}
        </Sheet>
      )}
    </>
  );
}
