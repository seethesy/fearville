'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import AppLink from '@/components/app-link';
import type { GameView } from '@/lib/game/view';
import { winnerVerdict } from '@/lib/game/winner';
import { useTableOnline } from '@/hooks/use-table-actions';
import { StorytellerPicture } from '../storyteller-face';
import { TutorialHold } from '../tutorials/provider';
import { InlineFeedback } from '../feedback/inline';
import { MvpVote, WinnersBox, xpText } from './ending-parts.tsx';
import type { Recap } from './shared.tsx';
import { useEndingScene, useEntrance, type OpenEnding } from './use-ending';
import { useReturn } from './use-return';

/**
 * How a game ends for its Storyteller: the players' ending in the Game tab,
 * with the bar still under it. The winners can be corrected from here until
 * the next lobby opens, three votes go to the MVPs, and nobody is asked to
 * rate themselves.
 */
export function StorytellerEnding({
  game,
  ending,
  refresh,
  onReturn,
  onRecap,
  onCorrect,
  meta,
  children,
}: {
  game: GameView;
  ending: OpenEnding;
  refresh: () => Promise<void>;
  onReturn: () => void;
  onRecap: () => void;
  /** Opens the winners again; absent once they can no longer change. */
  onCorrect?: () => void;
  /** The table's code and head count, over the verdict. */
  meta: ReactNode;
  /** What else the Storyteller's last page of a game holds. */
  children?: ReactNode;
}) {
  const { recap, entering } = ending;
  const verdict = winnerVerdict(recap.winner);
  const { playing, timeline, skip, style } = useEntrance(
    game,
    ending,
    recap.winners.length,
  );
  const online = useTableOnline();
  const go = useReturn(game, ending, refresh, onReturn);
  useEndingScene(true, 'tab');
  const title = useRef<HTMLHeadingElement>(null);
  // Another verdict is another ending, seen from its top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [verdict.headline]);
  useEffect(() => {
    if (entering) title.current?.focus({ preventScroll: true });
  }, [entering]);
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
      <header className="game-end-verdict" data-side={verdict.side}>
        <div className="phase-meta">{meta}</div>
        <h1 ref={title} tabIndex={-1}>
          {verdict.headline}
        </h1>
      </header>
      <div className="ending-column">
        <WinnersBox
          recap={recap}
          arrives={playing ? timeline.players : undefined}
        >
          {onCorrect && (
            <button
              type="button"
              className="secondary full"
              disabled={!online}
              onClick={onCorrect}
            >
              Correct the winner
            </button>
          )}
        </WinnersBox>
        {recap.voting && (
          // A new key, so a corrected ending repeats no refused vote.
          <MvpVote key={recap.winner} {...{ game, recap, refresh }} />
        )}
        <Ran game={game} recap={recap} />
        <InlineFeedback
          context="storyteller"
          subject={game.script}
          occasion={`recap:${recap.id}`}
          respectBlockers={false}
        />
        {children}
        <button type="button" className="secondary full" onClick={onRecap}>
          See the full recap
        </button>
      </div>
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
          Return home
        </button>
        <button
          className="primary"
          disabled={go.busy || !online}
          onClick={go.back}
        >
          Return to lobby
        </button>
      </div>
    </div>
  );
}

/** What running the game brought the Storyteller. */
function Ran({ game, recap }: { game: GameView; recap: Recap }) {
  const reward = recap.myReward;
  if (!reward) return null;
  return (
    <section className="frame-gold ending-you" aria-label="Your game">
      <StorytellerPicture
        avatar={game.hostAvatar}
        backdrop={game.hostBackdrop}
      />
      <div>
        <strong>{game.hostName}</strong>
        <span className="ending-role">Storyteller</span>
      </div>
      <dl>
        <div>
          <dt>XP</dt>
          <dd className="figure">+{xpText(reward.xp)}</dd>
        </div>
      </dl>
      <p className="muted">
        {reward.saved ? (
          <>
            Your players can rate this game for two weeks. Their ratings appear
            on your <AppLink href="/stats">record</AppLink>.
          </>
        ) : (
          <>
            <AppLink href="/account">Save this seat to an account</AppLink> to
            keep your XP.
          </>
        )}
      </p>
    </section>
  );
}
