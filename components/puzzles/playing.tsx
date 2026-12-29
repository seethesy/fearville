'use client';
import { ChallengeButton } from './challenges';
import { ScoreCard } from './score-card';
import { InlineFeedback } from '@/components/feedback/inline';
import { keepAddress } from '@/lib/page-change';
import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import {
  RotateCcw,
  MessageSquare,
  Puzzle,
  ArrowLeft,
  ArrowRight,
  Check,
  Link2,
} from 'lucide-react';
import { useConfirmed } from '@/hooks/use-tap';
import { ActionLabel } from '@/components/action-label';
import { useAccount } from '@/components/hub/account-context';
import { HubShell } from '@/components/hub/shell';
import type { AttemptLine } from '@/lib/puzzles/line';
import type { AttemptView, PuzzleSource } from '@/lib/puzzles/types';
import { GAME_NAMES, isPattern } from '@/lib/puzzles/games';
import { addressOf, puzzleUrl, type PuzzleAddress } from './address';
import { useLeaving, useLine, type OpenAttempt } from './attempt';
import { ConcedeButton } from './concede';
import { ConcededActions, ConcededPuzzle } from './conceded';
import { PauseScreen, PuzzleOver } from './pause';
import { PuzzlePlayer } from './player';
import { SaveButton, useSaving } from './saving';
import { HowToPlayButton } from './how-to-play';

type PlayingProps = {
  address: PuzzleAddress;
  /** The puzzle, or null while it loads or when it could not be opened. */
  attempt: OpenAttempt | null;
  busy: boolean;
  /** Where the button that goes on to another puzzle stands. */
  next: 'idle' | 'sending' | 'done';
  error: string;
  screen: RefObject<HTMLDivElement | null>;
  title: RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
  /** Goes on to another puzzle, by this name; none after the last one. */
  onward?: { label: string; wanted: PuzzleSource };
  onOnward: (wanted: PuzzleSource) => void;
  /** A new free puzzle of this game, which a conceded one offers. */
  another?: PuzzleSource;
  /** Plays the same puzzle from its start, as a new attempt. */
  onAgain: () => void;
  /** Opens this attempt again on this page. */
  onReopen: (attempt: AttemptView) => void;
  onLeave: (line: AttemptLine) => void;
};

/** The playing screen: Back, the board and its tools. */
export function PlayingScreen(props: PlayingProps) {
  const { address, attempt, busy, error, screen, title, onBack } = props;
  const named = attempt?.view ?? ('pattern' in address ? address : null);
  const level =
    address.source === 'campaign'
      ? address.stage
      : (attempt?.view.level ??
        (address.source === 'free' ? address.level : undefined));
  return (
    <HubShell active="Puzzles" className="puzzle-room-playing">
      <div className="puzzle-arcade puzzle-play-screen" ref={screen}>
        <header className="puzzle-play-top">
          <button
            type="button"
            className="secondary puzzle-icon-button puzzle-back"
            aria-label="Back to Puzzle Room"
            onClick={onBack}
          >
            <ArrowLeft size={20} aria-hidden="true" />
            <span className="puzzle-back-label">Puzzle Room</span>
          </button>
          <div className="puzzle-play-title">
            <h1 ref={title} tabIndex={-1}>
              {named ? GAME_NAMES[named.pattern] : 'Saved puzzle'}
            </h1>
            <p className="puzzle-level">{level && `Level ${level}`}</p>
          </div>
          {named && isPattern(named.pattern) && (
            <HowToPlayButton pattern={named.pattern} />
          )}
          {attempt?.view.source === 'free' && (
            <CopyReplayLink
              address={addressOf(attempt.view)}
              className="puzzle-top-copy"
            />
          )}
        </header>
        <section
          className="night-rite puzzle-play"
          aria-label="Current puzzle"
          aria-busy={busy}
        >
          {attempt ? (
            <Playing key={attempt.key} {...props} attempt={attempt} />
          ) : (
            <div className="puzzle-unopened">
              <div aria-live="polite">
                {error ? (
                  <p className="error" role="alert">
                    {error}
                  </p>
                ) : (
                  <p className="puzzle-loading">Opening the puzzle…</p>
                )}
              </div>
              {error && (
                <button type="button" className="primary" onClick={onBack}>
                  Go to the Puzzle Room
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </HubShell>
  );
}

/** An attempt on the screen: its puzzle, or what stands in its place. */
function Playing({
  attempt: { view, line },
  busy,
  next,
  error,
  onBack,
  onward,
  onOnward,
  another,
  onAgain,
  onReopen,
  onLeave,
}: PlayingProps & { attempt: OpenAttempt }) {
  const { refresh } = useAccount();
  const status = useLine(line);
  useEffect(() => {
    if ((status?.solved || status?.conceded) && view.source === 'challenge')
      void refresh();
  }, [status?.solved, status?.conceded, view.source, refresh]);
  const over = status?.over;
  const [feedback, setFeedback] = useState(false);
  useEffect(() => {
    // A reload comes back to how it ended.
    if (status?.solved || status?.conceded)
      keepAddress(window.location.href, {
        ...window.history.state,
        puzzleResult: view.id,
      });
  }, [status?.solved, status?.conceded, view.id]);
  const saving = useSaving(view.id, view.saved);
  useLeaving(line, onLeave);
  if (over)
    return (
      <PuzzleOver
        why={over}
        busy={busy}
        error={error}
        onAgain={() => (over === 'gone' ? onAgain() : onReopen(view))}
        onLeave={onBack}
      />
    );
  if (status?.conceded)
    return (
      <ConcededPuzzle view={view} line={line} status={status}>
        <ConcededActions
          next={next}
          busy={busy}
          error={error}
          onNew={() => another && onOnward(another)}
          onAgain={onAgain}
          onBack={onBack}
        />
      </ConcededPuzzle>
    );
  const { steps, moves, checks, solved, notes } = view;
  return (
    <PuzzlePlayer
      pattern={view.pattern}
      puzzle={view.puzzle}
      opening={{ steps, moves, checks, solved, notes }}
      line={line}
      paused={({ active }) => (
        <PauseScreen
          active={active}
          onResume={() => line.resume()}
          saver={<SaveButton saving={saving} />}
          onLeave={onBack}
          concede={<ConcedeButton onConcede={() => line.concede()} />}
        />
      )}
      solvedActions={(kept) => (
        <>
          <ScoreCard view={view} result={status?.result} retry={line.retry} />
          <div className="puzzle-solved-actions">
            {onward && (
              <button
                type="button"
                className={`primary ${next === 'idle' ? '' : 'action-pending'}`}
                disabled={!kept || busy || next !== 'idle'}
                onClick={() => onOnward(onward.wanted)}
              >
                <ActionLabel state={next} sending={onward.label}>
                  {onward.label}
                  <ArrowRight size={18} aria-hidden="true" />
                </ActionLabel>
              </button>
            )}
            <ResultButton disabled={!kept || busy} onClick={onAgain}>
              <RotateCcw aria-hidden="true" size={18} /> Replay
            </ResultButton>
            {status?.result?.score &&
              view.source !== 'campaign' &&
              !view.practice && (
                <ChallengeButton
                  attempt={view.id}
                  total={status.result.score.total}
                />
              )}
            <CopyReplayLink address={addressOf({ ...view, source: 'free' })} />
            {kept && <SaveButton saving={saving} />}
            <ResultButton onClick={() => setFeedback(!feedback)}>
              <MessageSquare aria-hidden="true" size={18} /> Feedback
            </ResultButton>
            <ResultButton onClick={onBack}>
              <Puzzle aria-hidden="true" size={18} /> Puzzle Room
            </ResultButton>
          </div>
          {feedback && (
            <InlineFeedback
              requested
              context="puzzle"
              occasion={view.id}
              subject={view.pattern}
            />
          )}
          <div aria-live="polite">
            {error && <p className="error">{error}</p>}
          </div>
        </>
      )}
    />
  );
}
function ResultButton(props: {
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return <button type="button" className="secondary" {...props} />;
}

/** Copies the puzzle's replay link and says so beside the button. */
function CopyReplayLink({
  address,
  className = '',
}: {
  address: PuzzleAddress;
  className?: string;
}) {
  const [note, setNote] = useState('');
  const [copied, confirmCopied] = useConfirmed();
  return (
    <span className={`puzzle-copy ${className}`}>
      <button
        type="button"
        className="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(puzzleUrl(address).toString());
            setNote('Replay link copied.');
            confirmCopied();
          } catch {
            setNote(puzzleUrl(address).toString());
          }
        }}
      >
        {copied ? (
          <Check size={18} aria-hidden="true" className="tap-copied" />
        ) : (
          <Link2 size={18} aria-hidden="true" />
        )}
        {className ? 'Copy replay link' : 'Share'}
      </button>
      <output className="puzzle-copy-note">
        <span key={note} className="tap-note">
          {note}
        </span>
      </output>
    </span>
  );
}
