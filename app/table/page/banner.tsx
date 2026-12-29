'use client';
import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  Hourglass,
  Pause,
  Share2,
  Sun,
} from 'lucide-react';
import { UiText } from '@/components/ui-text';
import { showNotice } from '@/components/short-notice';
import { shareInvite } from '@/components/share-invite';
import { ClockControls } from './clock-controls.tsx';
import { cn } from '@/lib/utils';
import { type TableContext } from './display.tsx';
import { DAY_PHASES } from './next-action.ts';
import { SeatedChip } from './seated-chip.tsx';
import { usePhaseSign } from './moments.tsx';
import { PhaseSign } from './phase-sign.tsx';
import {
  distributionText,
  phaseHeadline,
  setupKind,
  stageTitle,
  type PhaseClock,
} from './phase.ts';
import { pageTitle } from './tabs.ts';
import { tellerTitle } from './teller-text.ts';
import { useCountedBallot } from './vote-result.tsx';

/**
 * What stands over the table's scene. On the game itself: the code, the day
 * and the head count in one row, then the phase as the page's title with
 * nothing written under it, or, for a player while someone is on the block,
 * that player's name and the question of the vote. On the table's other pages the title is the
 * page's own, and the row starts with the way back to the game. The
 * Storyteller's clock follows, except by day on the game itself, where the
 * day card holds it. Their lobby leads with the code to join by, large, with
 * Copy and Share.
 */
export function PhaseBanner({
  game,
  timer,
  clock,
  submit,
  controlPending,
  socket,
  tab,
  setActiveTab,
  compact,
  rulesPage,
}: Pick<
  TableContext,
  | 'game'
  | 'timer'
  | 'clock'
  | 'submit'
  | 'controlPending'
  | 'socket'
  | 'tab'
  | 'setActiveTab'
  | 'compact'
  | 'rulesPage'
>) {
  const { title, day, detail } = phaseHeadline(game);
  // The Storyteller's own words for the vote and the end of the day.
  const own = tellerTitle(game);
  const counted = useCountedBallot(game);
  const page = tab === 'flow' ? null : pageTitle(game, tab);
  // Rules opened from the player's own card go back to the page under it.
  const under = rulesPage.under ?? 'flow';
  const back = under === 'flow' ? title : pageTitle(game, under);
  // A new phase by day: its sign drops in, and the title follows it.
  const sign = usePhaseSign(game, title);
  if (game.host && game.phase === 'lobby' && !page)
    return <LobbyBand game={game} title={title} />;
  return (
    <div
      className={cn(
        'phase-band',
        sign && !page && 'is-changing',
        game.phase === 'lobby' && tab === 'seats' && 'is-setup',
      )}
      data-page={page ? '' : undefined}
    >
      {sign && <PhaseSign key={sign} name={title} />}
      {/* A phone has the clock in its top row, beside the buttons. */}
      {timer && !compact && <TableClock timer={timer} clock={clock} />}
      <div className="phase-banner">
        <div className="phase-meta">
          {page && (
            <button
              type="button"
              className="phase-back"
              aria-label={
                under === 'flow'
                  ? `${title}, back to the game`
                  : `Back to ${back}`
              }
              onClick={() => setActiveTab(under)}
            >
              <ChevronLeft aria-hidden="true" />
              {back}
            </button>
          )}
          <CodeChip code={game.code} />
          <SeatedChip {...{ game, setActiveTab }} />
          {day && !page && (
            <span className="phase-day">
              <Sun aria-hidden="true" />
              {day}
            </span>
          )}
          {timer?.note && (
            <span className="phase-note" data-up={timer.up || undefined}>
              {timer.note}
            </span>
          )}
          {!page && <TableFacts game={game} />}
        </div>
        <h1>{page ?? own ?? stageTitle(game, counted) ?? title}</h1>
        {detail && !page && <p className="phase-detail">{detail}</p>}
      </div>
      {(page || !DAY_PHASES.includes(game.phase)) && (
        <ClockControls
          {...{ game, timer, clock, submit, controlPending, socket }}
        />
      )}
    </div>
  );
}

/**
 * Time left as m:ss in equal-width figures: an hourglass while it runs, a
 * pause mark while it is stopped, red for the last 20 seconds.
 */
export function TableClock({
  timer,
  clock,
}: {
  timer: PhaseClock;
  clock: string;
}) {
  const Mark = timer.note === 'Paused' ? Pause : Hourglass;
  return (
    <div
      className="table-clock"
      data-urgent={timer.urgent || undefined}
      role="timer"
      aria-label={`${timer.note ?? 'Time left'}: ${clock}`}
      data-tutorial="clock"
    >
      <Mark aria-hidden="true" />
      <strong className="figure">{clock}</strong>
    </div>
  );
}

/** The Storyteller's lobby: the code to join by, to read across a room. */
function LobbyBand({
  game,
  title,
}: Pick<TableContext, 'game'> & { title: string }) {
  const { copied, copy } = useCopyCode(game.code);
  return (
    <div className="phase-band is-lobby" data-page="">
      <div className="phase-banner">
        <h1 className="sr-only">{title}</h1>
        <div className="lobby-code" data-tutorial="session-code">
          <button
            type="button"
            className="icon-button"
            aria-label={`Copy table code ${game.code}`}
            onClick={copy}
          >
            {copied ? (
              <Check aria-hidden="true" className="tap-copied" />
            ) : (
              <Copy aria-hidden="true" />
            )}
          </button>
          <strong className="figure">{game.code}</strong>
          {/* Nobody joins a Sandbox table from outside. */}
          {!game.sandboxHost && (
            <button
              type="button"
              className="icon-button"
              aria-label="Share invite link"
              onClick={async () => {
                const answer = await shareInvite(game.code);
                if (answer) showNotice(answer);
              }}
            >
              <Share2 aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="phase-meta">
          <TableFacts game={game} />
        </div>
      </div>
    </div>
  );
}

/** Copies the table code, and says so for two seconds. */
function useCopyCode(code: string) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const reset = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(reset);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      showNotice('Table code copied.');
    } catch {
      // No clipboard here (an insecure page or a refused permission): the
      // code stays on screen to read out.
    }
  };
  return { copied, copy: () => void copy() };
}

/** The table code; a tap copies it. */
export function CodeChip({ code }: { code: string }) {
  const { copied, copy } = useCopyCode(code);
  return (
    <button
      type="button"
      className="phase-code"
      aria-label={`Copy table code ${code}`}
      onClick={copy}
    >
      <span>{code}</span>
      {copied ? (
        <Check aria-hidden="true" className="tap-copied" />
      ) : (
        <Copy aria-hidden="true" />
      )}
    </button>
  );
}

/**
 * The head count, and how many are alive once a game runs. The script, the
 * full counts and the role counts open under it.
 */
export function TableFacts({ game }: Pick<TableContext, 'game'>) {
  const distribution = distributionText(game);
  const alive = `${game.players.filter((p) => p.alive).length} alive`;
  const players = (
    <UiText id="lobby.players" values={{ count: game.players.length }} />
  );
  const lobby = game.phase === 'lobby';
  return (
    <details className="phase-facts">
      <summary>
        <span>{lobby ? players : alive}</span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <span className="phase-setup">
        <span>
          {game.scriptName} · {players}
          {!lobby && ` · ${alive}`}
        </span>
        {distribution && (
          <span>
            {setupKind(game)} setup: {distribution}
          </span>
        )}
      </span>
    </details>
  );
}
