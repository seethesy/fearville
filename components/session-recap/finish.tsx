'use client';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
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
import { gameDuration, playerTeam } from './shared.tsx';
import { InlineFeedback } from '../feedback/inline';
import { RecapRating } from '../social/rate-storyteller';
import { winnerVerdict } from '@/lib/game/winner';
import { useMoment, useReducedMotion } from '@/hooks/use-motion';
import { gameEndTimeline } from './game-end-timing';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { playSound } from '@/components/hub/sound';
import { isTableSpeaker } from '@/lib/sound/speaker';
import { goFromHere } from '@/lib/page-change';

// A finished game may show every seat's team: the word beside the colour.
const TEAM_WORD: Partial<Record<Tone, string>> = {
  good: 'Good',
  evil: 'Evil',
  traveler: 'Traveler',
};
/** The popup is for the Storyteller and those who played, not a watcher. */
const seated = (
  recap: GameView['recaps'][number] | undefined,
  { host, me }: GameView,
) => host || !!recap?.players.some((p) => p.id === me);

/** While the popup of a won game is open, the page behind it steps aside for
 * the scene of the side that won (app/styles/motion.css, "The end"). */
function useEndingScene(open: boolean) {
  useLayoutEffect(() => {
    if (!open) return;
    document.documentElement.dataset.ending = '';
    return () => {
      delete document.documentElement.dataset.ending;
    };
  }, [open]);
}

export function GameEndPopup({
  game,
  refresh,
  onReturn,
}: {
  game: GameView;
  refresh: () => Promise<void>;
  onReturn: () => void;
}) {
  const recap = game.recaps.at(-1);
  const key = recap ? `fearville-recap-dismissed:${recap.id}:${game.me}` : '';
  const [dismissed, setDismissed] = useState('');
  const [ready, setReady] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Votes and the return are table actions: they go the way every other
  // one does, and wait for the table connection like them.
  const actionFetch = useTableActions();
  const online = useTableOnline();
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        if (sessionStorage.getItem(key)) setDismissed(key);
      } catch {
        /* In-memory dismissal still works. */
      }
      setReady(key);
    });
    return () => cancelAnimationFrame(frame);
  }, [key]);
  const open =
    !!recap &&
    ready === key &&
    dismissed !== key &&
    ['ended', 'lobby'].includes(game.phase);
  // The entrance plays once when the game ends on this device; a reload,
  // a reconnect or reopening the popup shows it finished.
  const [entering, finish] = useMoment(
    open ? `game-end:${recap!.id}` : null,
    ready === key,
  );
  const reduced = useReducedMotion();
  const playing = !!entering && !reduced;
  const timeline = gameEndTimeline(recap?.players.length ?? 0);
  const startedAt = useRef(0);
  // The table hears the winner from the speaker as the entrance starts,
  // under Reduce motion too; a Traveler's phone sounds their own result.
  const speaker = isTableSpeaker(game);
  const side = recap ? winnerVerdict(recap.winner).side : null;
  useEndingScene(open && !!side && seated(recap, game));
  const mine = recap?.players.find((p) => p.id === game.me);
  const traveler = !!mine && toneOf(playerTeam(mine)) === 'traveler';
  useEffect(() => {
    if (!entering) return;
    const occurrence = `${game.code}:${entering}`;
    if (speaker && side)
      playSound(
        side === 'good' ? 'game.end.good' : 'game.end.evil',
        occurrence,
      );
    else if (!speaker && traveler) playSound('game.end.traveler', occurrence);
  }, [entering, speaker, side, traveler, game.code]);
  useEffect(() => {
    if (!entering) return;
    if (reduced) return finish();
    // The frame's time shares the clock of a tap's `timeStamp`.
    const frame = requestAnimationFrame((now) => (startedAt.current = now));
    const timer = window.setTimeout(finish, timeline.end);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [entering, reduced, finish, timeline.end]);
  /**
   * A tap during the entrance finishes it. It reaches what it landed on
   * only once that has arrived, so a tap never acts on something unseen.
   */
  function skipEntrance(event: MouseEvent) {
    if (!playing) return;
    const target = event.target as Element;
    const at = Number(
      target.closest('[data-arrives]')?.getAttribute('data-arrives') ??
        timeline.buttons,
    );
    finish();
    if (event.timeStamp - startedAt.current >= at) return;
    event.preventDefault();
    event.stopPropagation();
  }
  if (!recap || !seated(recap, game)) return null;
  const limit = game.host ? 3 : 1;
  function dismiss() {
    setDismissed(key);
    try {
      sessionStorage.setItem(key, 'yes');
    } catch {
      /* Optional persistence. */
    }
  }
  async function act(
    action: 'mvpVote' | 'returnLobby' | 'leaveLobby',
    player?: string,
  ) {
    const go = goFromHere();
    setBusy(true);
    setError('');
    try {
      const leaving = action === 'leaveLobby';
      const init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: leaving && game.host ? 'leave' : action,
          player,
          recap: recap!.id,
          version: game.version,
          ...(game.sandboxHost && !game.host ? { pov: game.me } : {}),
        }),
      };
      // Leaving is a session request; the other two are table actions.
      const response = leaving
        ? await fetch('/api/session', init)
        : await actionFetch('/api/game', init);
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw Error(data.error || 'Unable to save. Try again.');
      if (action === 'mvpVote') playSound('mvp.vote');
      if (leaving) {
        dismiss();
        go('/');
        return;
      }
      if (action === 'returnLobby') {
        dismiss();
        onReturn();
      }
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  }
  const verdict = winnerVerdict(recap.winner);
  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent
        className={
          'action-dialog mvp-dialog' + (playing ? ' game-end-entrance' : '')
        }
        data-side={verdict.side}
        showCloseButton={false}
        onClickCapture={skipEntrance}
        style={
          playing
            ? ({
                '--game-end-header': `${timeline.header}ms`,
                '--game-end-prompt': `${timeline.prompt}ms`,
                '--game-end-buttons': `${timeline.buttons}ms`,
              } as CSSProperties)
            : undefined
        }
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
            <strong>Choose your MVP{game.host ? 's' : ''}.</strong>{' '}
            <span className="mvp-remaining">
              {limit - recap.myVotes.length} of {limit} votes remaining.
            </span>{' '}
            <span className="mvp-rules">
              {game.host
                ? 'Choose three different players.'
                : 'You cannot vote for yourself.'}{' '}
              Votes are final.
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
                const voted = recap.myVotes.includes(p.id);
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
                    disabled={
                      busy ||
                      !online ||
                      recap.myVotes.length >= limit ||
                      voted ||
                      (!game.host && p.id === game.me)
                    }
                    onClick={() => void act('mvpVote', p.id)}
                    aria-pressed={voted}
                  >
                    <PlayerAvatar
                      avatar={p.avatar}
                      id={p.id}
                      dead={p.alive === false}
                    />
                    <strong className="mvp-name">
                      {p.name}
                      {p.id === game.me ? ' · you' : ''}
                    </strong>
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
            {/* Players rate the script; the Storyteller gets their
              own form. The dialog itself holds tutorials, so ignore blockers. */}
            <InlineFeedback
              context={game.host ? 'storyteller' : 'script'}
              subject={game.script}
              occasion={`recap:${recap.id}`}
              respectBlockers={false}
            />
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {!online && (
            <output className="muted">
              Reconnecting. You can vote and return to the lobby once you are
              connected.
            </output>
          )}
          <div className="mvp-actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => void act('leaveLobby')}
            >
              {game.host ? 'Return home' : 'Leave lobby'}
            </button>
            <button
              className="primary"
              disabled={busy || !online}
              onClick={() => void act('returnLobby')}
            >
              Return to lobby
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
