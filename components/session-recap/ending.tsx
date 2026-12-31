'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import AppLink from '@/components/app-link';
import type { GameView } from '@/lib/game/view';
import { winnerVerdict } from '@/lib/game/winner';
import { useTableOnline } from '@/hooks/use-table-actions';
import { PlayerAvatar } from '../player-avatar';
import { TutorialHold } from '../tutorials/provider';
import { InlineFeedback } from '../feedback/inline';
import { RecapRating } from '../social/rate-storyteller';
import { MvpVote, WinnersBox, xpText } from './ending-parts.tsx';
import { playerTeam, type Recap } from './shared.tsx';
import { useEndingScene, useEntrance, type OpenEnding } from './use-ending';
import { useReturn } from './use-return';
import { RoleName } from './winners.tsx';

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
  voice,
}: {
  game: GameView;
  ending: OpenEnding;
  refresh: () => Promise<void>;
  onReturn: () => void;
  /** Leads to the finished game's recap. */
  onClose: () => void;
  /** Voice goes on after a game, and this page hides the table's own bar. */
  voice?: ReactNode;
}) {
  const { recap } = ending;
  const verdict = winnerVerdict(recap.winner);
  // An observer looks on from a player's seat: nothing here is theirs.
  const mine = game.observer
    ? undefined
    : recap.players.find((p) => p.id === game.me);
  const won = !!mine && recap.winners.includes(mine.id);
  const { playing, timeline, skip, style } = useEntrance(
    game,
    ending,
    recap.winners.length,
  );
  const online = useTableOnline();
  const go = useReturn(game, ending, refresh, onReturn);
  useEndingScene(true, 'page');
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
        {voice}
        <WinnersBox
          recap={recap}
          me={mine?.id}
          arrives={playing ? timeline.players : undefined}
        />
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

/** The viewer's own seat: their role and what the game brought them. */
function Mine({
  recap,
  player,
  won,
}: {
  recap: Recap;
  player: Recap['players'][number];
  won: boolean;
}) {
  const reward = recap.myReward;
  return (
    <section
      className="frame-gold ending-you"
      aria-label={won ? 'You won' : 'Your game'}
    >
      <PlayerAvatar
        avatar={player.avatar}
        backdrop={player.backdrop}
        id={player.id}
        dead={player.alive === false}
      />
      <div>
        <strong>{player.name}</strong>
        <RoleName player={{ ...player, team: playerTeam(player) }} />
      </div>
      {reward && (
        <dl>
          <div>
            <dt>XP</dt>
            <dd className="figure">+{xpText(reward.xp)}</dd>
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
          {xpText(reward.baseXp)} XP from playing
          {reward.mvpXp > 0 && ` + ${xpText(reward.mvpXp)} MVP bonus`}. The
          bonus follows the votes.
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
