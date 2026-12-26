'use client';
import { useEffect, useRef, type CSSProperties } from 'react';
import { Crown, X } from 'lucide-react';
import AppLink from '@/components/app-link';
import type { GameView } from '@/lib/game/view';
import { winnerVerdict } from '@/lib/game/winner';
import { useTableOnline } from '@/hooks/use-table-actions';
import { PlayerAvatar } from '../player-avatar';
import { RoleIcon } from '../role-icon';
import { TutorialHold } from '../tutorials/provider';
import { InlineFeedback } from '../feedback/inline';
import { RecapRating } from '../social/rate-storyteller';
import { toneOf } from '../bubble-picker-model';
import { gameDuration, playerTeam, type Recap } from './shared.tsx';
import { useEndingScene, useEntrance, type Ending } from './use-ending';
import { useMvpVotes } from './use-mvp-votes';
import { useReturn } from './use-return';

/** From this many winners on, five stand in a row and not four. */
const MANY = 13;

/**
 * How a game ends for a player: their whole page is the ending. The winners
 * first, what they earned, their MVP vote and the Storyteller's stars, over
 * the scene of the side that won, with the ways on at the bottom edge.
 */
export function PlayerEnding({
  game,
  ending,
  refresh,
  onReturn,
  onClose,
}: {
  game: GameView;
  ending: Ending & { recap: Recap };
  refresh: () => Promise<void>;
  onReturn: () => void;
  /** Leads to the finished game's recap. */
  onClose: () => void;
}) {
  const { recap } = ending;
  const verdict = winnerVerdict(recap.winner);
  // An observer looks on from a player's seat: nothing here is theirs.
  const mine = game.observer
    ? undefined
    : recap.players.find((p) => p.id === game.me);
  const won = !!mine && recap.winners.includes(mine.id);
  // The side that won, then the Travelers who won beside it.
  const winners = recap.players
    .filter((p) => recap.winners.includes(p.id))
    .sort((a, b) => Number(isTraveler(a)) - Number(isTraveler(b)));
  const { playing, timeline, skip, style } = useEntrance(
    game,
    ending,
    winners.length,
  );
  const online = useTableOnline();
  const go = useReturn(game, ending, refresh, onReturn);
  useEndingScene(true, true);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, []);
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- A tap anywhere only finishes the entrance.
    <div
      className={'ending-page' + (playing ? ' game-end-entrance' : '')}
      data-side={verdict.side}
      onClickCapture={skip}
      style={style}
    >
      {/* Mounted only while open: holds tutorial popups. */}
      <TutorialHold name="game-end" active />
      <button
        type="button"
        className="icon-button ending-close"
        aria-label="Close and see the recap"
        onClick={onClose}
      >
        <X aria-hidden="true" />
      </button>
      <header className="game-end-verdict" data-side={verdict.side}>
        <h1 ref={title} tabIndex={-1}>
          {verdict.headline}
        </h1>
        {mine && verdict.side && (
          <p className="ending-mine" data-won={won}>
            {won ? 'You won' : 'You lost'}
          </p>
        )}
      </header>
      <div className="ending-column">
        <section className="panel ending-winners" aria-labelledby="winners">
          <div className="section-heading">
            <h2 id="winners">
              {winners.length ? 'Winners' : 'Nobody won this game'}
            </h2>
            <span className="muted">
              {recap.started === undefined
                ? 'Game length unavailable'
                : `Game length ${gameDuration(recap)}`}
            </span>
          </div>
          {/* A note beside the winner that names no Traveler. */}
          {verdict.detail && !winners.some(isTraveler) && (
            <p className="muted">{verdict.detail}</p>
          )}
          <ul data-many={winners.length >= MANY || undefined}>
            {winners.map((p, i) => (
              <li
                key={p.id}
                data-mine={p.id === mine?.id || undefined}
                data-entrance={playing ? 'won' : undefined}
                style={
                  playing
                    ? ({
                        '--game-end-at': `${timeline.players[i]}ms`,
                      } as CSSProperties)
                    : undefined
                }
              >
                <PlayerAvatar
                  avatar={p.avatar}
                  id={p.id}
                  dead={p.alive === false}
                />
                <strong>
                  {p.id === mine?.id ? 'You' : p.name}
                  {p.alive === false && <span className="sr-only">, dead</span>}
                </strong>
                <RoleName player={p} />
                {isTraveler(p) && (
                  <span className="traveler-mark">Traveler</span>
                )}
              </li>
            ))}
          </ul>
        </section>
        {mine && <Mine recap={recap} player={mine} won={won} />}
        {mine && recap.voting && (
          <MvpVote game={game} recap={recap} refresh={refresh} />
        )}
        {/* A game the AI Storyteller ran has no Storyteller to rate. */}
        {mine && recap.storyteller !== 'ai' && (
          <div className="panel ending-rating">
            <RecapRating game={recap.id} explain />
          </div>
        )}
        {mine && (
          <InlineFeedback
            context="script"
            subject={game.script}
            occasion={`recap:${recap.id}`}
            respectBlockers={false}
          />
        )}
        <button type="button" className="secondary full" onClick={onClose}>
          See the full recap
        </button>
      </div>
      {mine && (
        <div className="ending-ways">
          {go.error && (
            <p className="error" role="alert">
              {go.error}
            </p>
          )}
          {!online && (
            <output className="muted">
              Reconnecting. You can vote and return to the lobby once you are
              connected.
            </output>
          )}
          <button className="secondary" disabled={go.busy} onClick={go.leave}>
            Leave lobby
          </button>
          <button
            className="primary"
            disabled={go.busy || !online}
            onClick={go.back}
          >
            Return to lobby
          </button>
        </div>
      )}
    </div>
  );
}

type Seat = Recap['players'][number];
const isTraveler = (p: Seat) => toneOf(playerTeam(p)) === 'traveler';

function RoleName({ player }: { player: Seat }) {
  return (
    <span className="ending-role" data-tone={toneOf(playerTeam(player))}>
      {player.role || 'Unassigned'}
    </span>
  );
}

/** The viewer's own seat: their role and what the game brought them. */
function Mine({
  recap,
  player,
  won,
}: {
  recap: Recap;
  player: Seat;
  won: boolean;
}) {
  const reward = recap.myReward;
  const xp = (n: number) =>
    n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return (
    <section
      className="frame-gold ending-you"
      aria-label={won ? 'You won' : 'Your game'}
    >
      <PlayerAvatar
        avatar={player.avatar}
        id={player.id}
        dead={player.alive === false}
      />
      <div>
        <strong>{player.name}</strong>
        <RoleName player={player} />
      </div>
      {reward && (
        <dl>
          <div>
            <dt>XP</dt>
            <dd className="figure">+{xp(reward.xp)}</dd>
          </div>
          {reward.eloDelta !== null && (
            <div>
              <dt>Elo</dt>
              <dd
                className="figure"
                data-tone={reward.eloDelta >= 0 ? 'good' : 'evil'}
              >
                {reward.eloDelta >= 0 ? '+' : ''}
                {reward.eloDelta}
              </dd>
            </div>
          )}
        </dl>
      )}
      {reward && (
        <p className="muted">
          {xp(reward.baseXp)} XP from playing
          {reward.mvpXp > 0 && ` + ${xp(reward.mvpXp)} MVP bonus`}. The bonus
          follows the votes.
          {!reward.saved && (
            <>
              {' '}
              <AppLink href="/account">Save this seat to an account</AppLink> to
              keep your XP.
            </>
          )}
        </p>
      )}
    </section>
  );
}

function MvpVote({
  game,
  recap,
  refresh,
}: {
  game: GameView;
  recap: Recap;
  refresh: () => Promise<void>;
}) {
  const online = useTableOnline();
  const { picks, error, choose } = useMvpVotes(game, recap, refresh);
  return (
    <section className="ending-mvp" aria-labelledby="mvp">
      <h2 id="mvp">Choose your MVP</h2>
      <fieldset className="mvp-list" aria-labelledby="mvp">
        {recap.players
          .filter((p) => p.id !== game.me)
          .map((p) => (
            <button
              key={p.id}
              type="button"
              className="mvp-candidate notched"
              data-tone={toneOf(playerTeam(p))}
              disabled={!online}
              aria-pressed={picks.includes(p.id)}
              onClick={() => choose(p.id)}
            >
              <span className="mvp-picture">
                <PlayerAvatar
                  avatar={p.avatar}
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
                  <Crown size={18} aria-hidden="true" />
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
