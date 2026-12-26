'use client';
import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  Hourglass,
  Pause,
  Sun,
} from 'lucide-react';
import { UiText } from '@/components/ui-text';
import { showNotice } from '@/components/short-notice';
import { type TableContext } from './display.tsx';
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
import { useCountedBallot } from './vote-result.tsx';

const TIMER_ACTIONS = ['pause', 'resume', 'extend'];

/**
 * What stands over the table's scene. On the game itself: the code, the day
 * and the head count in one row, then the phase as the page's title with
 * nothing written under it, or, for a player while someone is on the block,
 * that player's name and the question of the vote. On the table's other pages the title is the
 * page's own, and the row starts with the way back to the game. The
 * Storyteller's timer controls follow on every page. In their lobby the
 * code has the seated count beside it.
 */
export function PhaseBanner({
  game,
  timer,
  clock,
  button,
  refresh,
  tab,
  setActiveTab,
  compact,
  rulesPage,
}: Pick<
  TableContext,
  | 'game'
  | 'timer'
  | 'clock'
  | 'button'
  | 'refresh'
  | 'tab'
  | 'setActiveTab'
  | 'compact'
  | 'rulesPage'
>) {
  const { title, day, detail } = phaseHeadline(game);
  const counted = useCountedBallot(game);
  const page = tab === 'flow' ? null : pageTitle(game, tab);
  // Rules opened from the player's own card go back to the page under it.
  const under = rulesPage.under ?? 'flow';
  const back = under === 'flow' ? title : pageTitle(game, under);
  // A new phase by day: its sign drops in, and the title follows it.
  const sign = usePhaseSign(game, title);
  const controls = game.host
    ? game.controls.filter((c) => TIMER_ACTIONS.includes(c.action))
    : [];
  return (
    <div
      className={sign && !page ? 'phase-band is-changing' : 'phase-band'}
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
          <SeatedChip {...{ game, refresh, tab, setActiveTab }} />
          {day && !page && (
            <span className="phase-day">
              <Sun aria-hidden="true" />
              {day}
            </span>
          )}
          {timer?.note && <span className="phase-note">{timer.note}</span>}
          {!page && <TableFacts game={game} />}
        </div>
        <h1>{page ?? stageTitle(game, counted) ?? title}</h1>
        {detail && !page && <p className="phase-detail">{detail}</p>}
      </div>
      {controls.length > 0 && (
        <div className="timer-actions" data-tutorial="timer-actions">
          {controls.map((c) => button(c))}
        </div>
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

/** The table code; a tap copies it. */
/** The table's code; a tap copies it. */
export function CodeChip({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const reset = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(reset);
  }, [copied]);
  return (
    <button
      type="button"
      className="phase-code"
      aria-label={`Copy table code ${code}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(code);
          setCopied(true);
          showNotice('Table code copied.');
        } catch {
          // No clipboard here (an insecure page or a refused permission):
          // the code stays on screen to read out.
        }
      }}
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
function TableFacts({ game }: Pick<TableContext, 'game'>) {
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
