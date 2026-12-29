'use client';
// What a player's ending and the Storyteller's have in common: the winners in
// one box, the MVP votes and the XP of the game.
/* oxlint-disable next/no-img-element -- Local drawn art. */
import type { ReactNode } from 'react';
import { Crown } from 'lucide-react';
import type { GameView } from '@/lib/game/view';
import { winnerVerdict } from '@/lib/game/winner';
import { useTableOnline } from '@/hooks/use-table-actions';
import { countOf } from '@/lib/utils';
import { PlayerAvatar } from '../player-avatar';
import { RoleIcon } from '../role-icon';
import { toneOf } from '../bubble-picker-model';
import { gameDuration, playerTeam, type Recap } from './shared.tsx';
import { useMvpVotes } from './use-mvp-votes';
import { isTraveler, RoleName, WinnerList } from './winners.tsx';

const seatOf = (p: Recap['players'][number]) => ({ ...p, team: playerTeam(p) });

/** The side that won, then the Travelers who won beside it. */
export const winnersOf = (recap: Recap) =>
  recap.players
    .filter((p) => recap.winners.includes(p.id))
    .map(seatOf)
    .sort((a, b) => Number(isTraveler(a)) - Number(isTraveler(b)));

export function WinnersBox({
  recap,
  me,
  arrives,
  children,
}: {
  recap: Recap;
  me?: string;
  arrives?: readonly number[];
  children?: ReactNode;
}) {
  const winners = winnersOf(recap);
  const { side, detail } = winnerVerdict(recap.winner);
  const alone = side === 'jester';
  return (
    <section className="panel ending-winners" aria-labelledby="winners">
      <div className="section-heading">
        <h2 id="winners">
          {alone
            ? 'The only winner'
            : winners.length
              ? 'Winners'
              : 'Nobody won this game'}
        </h2>
        <span className="muted">
          {recap.started === undefined
            ? 'Game length unavailable'
            : `Game length ${gameDuration(recap)}`}
        </span>
      </div>
      {/* A note beside the winner that names no Traveler. */}
      {detail && !alone && !winners.some(isTraveler) && (
        <p className="muted">{detail}</p>
      )}
      <WinnerList {...{ winners, me, arrives }} />
      {children}
    </section>
  );
}

/**
 * The MVP vote: one for a player, under a crown, and three for the
 * Storyteller, each under a lantern. Every vote can be changed or taken back.
 */
export function MvpVote({
  game,
  recap,
  refresh,
}: {
  game: GameView;
  recap: Recap;
  refresh: () => Promise<void>;
}) {
  const online = useTableOnline();
  const { picks, limit, error, choose } = useMvpVotes(game, recap, refresh);
  return (
    <section className="ending-mvp" aria-labelledby="mvp">
      <div className="section-heading">
        <h2 id="mvp">{limit > 1 ? 'Choose your MVPs' : 'Choose your MVP'}</h2>
        {limit > 1 && (
          <output className="muted">
            {countOf(limit - picks.length, 'vote')} left
          </output>
        )}
      </div>
      <fieldset className="mvp-list" aria-labelledby="mvp">
        {recap.players
          .filter((p) => p.id !== game.me)
          .map(seatOf)
          .map((p) => (
            <button
              key={p.id}
              type="button"
              className="mvp-candidate notched"
              data-tone={toneOf(p.team)}
              disabled={!online}
              aria-pressed={picks.includes(p.id)}
              onClick={() => choose(p.id)}
            >
              <span className="mvp-picture">
                <PlayerAvatar
                  avatar={p.avatar}
                  backdrop={p.backdrop}
                  id={p.id}
                  dead={p.alive === false}
                />
                {p.roleId && (
                  <span className="mvp-role-mark">
                    <RoleIcon role={p.roleId} tone="team" />
                  </span>
                )}
              </span>
              <strong className="mvp-name">
                {p.name}
                {p.alive === false && <span className="sr-only">, dead</span>}
              </strong>
              <RoleName player={p} />
              {picks.includes(p.id) && (
                <span className="mvp-crown">
                  {game.host ? (
                    <img src="/marks/lantern-lit.svg" alt="" />
                  ) : (
                    <Crown size={18} aria-hidden="true" />
                  )}
                  <span className="sr-only">Your MVP vote</span>
                </span>
              )}
            </button>
          ))}
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export const xpText = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 2 });
