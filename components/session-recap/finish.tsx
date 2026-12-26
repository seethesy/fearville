'use client';
import type { CSSProperties } from 'react';
import { Crown } from 'lucide-react';
import type { GameView } from '@/lib/game/view';
import { PlayerAvatar } from '../player-avatar';
import { TutorialHold } from '../tutorials/provider';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../ui/dialog';
import { toneOf, type Tone } from '../bubble-picker-model';
import { gameDuration, playerTeam, type Recap } from './shared.tsx';
import { InlineFeedback } from '../feedback/inline';
import { RecapRating } from '../social/rate-storyteller';
import { winnerVerdict } from '@/lib/game/winner';
import { useTableOnline } from '@/hooks/use-table-actions';
import { useEndingScene, useEntrance, type Ending } from './use-ending';
import { useMvpVotes } from './use-mvp-votes';
import { useReturn } from './use-return';

// A finished game may show every seat's team: the word beside the colour.
const TEAM_WORD: Partial<Record<Tone, string>> = {
  good: 'Good',
  evil: 'Evil',
  traveler: 'Traveler',
};

/** The Storyteller's ending; a player's is `PlayerEnding`. */
export function GameEndPopup({
  game,
  ending,
  refresh,
  onReturn,
}: {
  game: GameView;
  ending: Ending & { recap: Recap };
  refresh: () => Promise<void>;
  onReturn: () => void;
}) {
  const { recap, open } = ending;
  const { playing, timeline, skip, style } = useEntrance(
    game,
    ending,
    recap.players.length,
  );
  const online = useTableOnline();
  const go = useReturn(game, ending, refresh, onReturn);
  const { picks, limit, error, choose } = useMvpVotes(game, recap, refresh);
  const verdict = winnerVerdict(recap.winner);
  useEndingScene(open && !!verdict.side);
  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent
        className={
          'action-dialog mvp-dialog' + (playing ? ' game-end-entrance' : '')
        }
        data-side={verdict.side}
        showCloseButton={false}
        onClickCapture={skip}
        style={style}
      >
        {/* Mounted only while open: holds tutorial popups. */}
        <TutorialHold name="game-end" active />
        <DialogHeader className="game-end-verdict" data-side={verdict.side}>
          <DialogTitle>{verdict.headline}</DialogTitle>
          {verdict.detail && (
            <p className="game-end-detail">{verdict.detail}</p>
          )}
          <p className="game-end-length">
            {recap.started === undefined
              ? 'Game length unavailable'
              : `Game length ${gameDuration(recap)}`}
          </p>
        </DialogHeader>
        <div className="game-end-panel">
          <DialogDescription className="mvp-prompt">
            <strong>Choose your MVPs.</strong>{' '}
            <span className="mvp-remaining">
              {limit - picks.length} of {limit} votes remaining.
            </span>{' '}
            <span className="mvp-rules">
              Choose up to three different players. Tap one again to take the
              vote back.
            </span>
          </DialogDescription>
          {/* The MVP grid scrolls here, so the verdict, the votes left and
            the Return buttons stay in view on a phone. */}
          <div className="game-end-body">
            <fieldset className="mvp-list">
              <legend className="sr-only">MVP candidates</legend>
              {recap.players.map((p, i) => {
                const tone = toneOf(playerTeam(p));
                const team = TEAM_WORD[tone] ?? '';
                const voted = picks.includes(p.id);
                // Where the popup marks a side, the losing side arrives dimmed.
                const lost =
                  !!verdict.side &&
                  (tone === 'good' || tone === 'evil') &&
                  tone !== verdict.side;
                return (
                  <button
                    key={p.id}
                    className="mvp-candidate notched"
                    data-tone={tone}
                    data-arrives={playing ? timeline.players[i] : undefined}
                    data-entrance={
                      playing ? (lost ? 'lost' : 'won') : undefined
                    }
                    style={
                      playing
                        ? ({
                            '--game-end-at': `${timeline.players[i]}ms`,
                          } as CSSProperties)
                        : undefined
                    }
                    disabled={!online}
                    onClick={() => choose(p.id)}
                    aria-pressed={voted}
                  >
                    <PlayerAvatar
                      avatar={p.avatar}
                      id={p.id}
                      dead={p.alive === false}
                    />
                    <strong className="mvp-name">{p.name}</strong>
                    <span className="mvp-role">{p.role || 'Unassigned'}</span>
                    {(team || p.alive === false) && (
                      <span className="mvp-team">
                        {[team, p.alive === false && 'Dead']
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                    {voted && (
                      <span className="mvp-crown">
                        <Crown size={16} aria-hidden="true" />
                        <span className="sr-only">Your MVP vote</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </fieldset>
            {recap.myReward && (
              <p className="recap-rewards">
                <strong>
                  {recap.myReward.xp.toLocaleString(undefined, {
                    maximumFractionDigits: 2,
                  })}{' '}
                  XP
                </strong>
                {' · '}
                {recap.myReward.baseXp} from playing
                {recap.myReward.mvpXp > 0
                  ? ` + ${recap.myReward.mvpXp.toLocaleString(undefined, { maximumFractionDigits: 2 })} MVP bonus`
                  : ''}
                {recap.myReward.eloDelta !== null && (
                  <>
                    {' '}
                    · Elo{' '}
                    <strong>
                      {recap.myReward.eloDelta >= 0 ? '+' : ''}
                      {recap.myReward.eloDelta}
                    </strong>
                  </>
                )}
                <small className="hint">
                  MVP bonus updates as votes arrive.
                  {!recap.myReward.saved &&
                    ' Save this seat to your account to keep your XP.'}
                </small>
              </p>
            )}
            {/* A game the AI Storyteller ran has no Storyteller to rate. */}
            {recap.storyteller !== 'ai' && (
              <RecapRating game={recap.id} explain />
            )}
            {/* The dialog itself holds tutorials, so ignore blockers. */}
            <InlineFeedback
              context="storyteller"
              subject={game.script}
              occasion={`recap:${recap.id}`}
              respectBlockers={false}
            />
          </div>
          {(error || go.error) && (
            <p className="error" role="alert">
              {error || go.error}
            </p>
          )}
          {!online && (
            <output className="muted">
              Reconnecting. You can vote and return to the lobby once you are
              connected.
            </output>
          )}
          <div className="mvp-actions">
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
      </DialogContent>
    </Dialog>
  );
}
