'use client';
import { useEffect, useState } from 'react';
import { Check, ChevronDown, Copy, Sun } from 'lucide-react';
import { UiText } from '@/components/ui-text';
import { type TableContext } from './display.tsx';
import { SeatedChip } from './seated-chip.tsx';
import { useBannerChange } from './moments.tsx';
import {
  distributionText,
  phaseHeadline,
  setupKind,
  type PhaseClock,
} from './phase.ts';

const TIMER_ACTIONS = ['pause', 'resume', 'extend'];

/**
 * The phase banner: the table's one title band, the same for the Storyteller
 * and players. The clock ring sits left of the table code, the day, the
 * phase as the headline and the table's facts; the Storyteller's timer
 * controls follow it. In the lobby the Storyteller's code chip has the
 * seated count beside it.
 */
export function PhaseBanner({
  game,
  timer,
  clock,
  button,
  refresh,
  tab,
  setActiveTab,
}: Pick<
  TableContext,
  'game' | 'timer' | 'clock' | 'button' | 'refresh' | 'tab' | 'setActiveTab'
>) {
  const { title, day } = phaseHeadline(game);
  // A change of phase by day: the old title rises out, the new one in.
  const change = useBannerChange(game, title);
  const controls = game.host
    ? game.controls.filter((c) => TIMER_ACTIONS.includes(c.action))
    : [];
  return (
    <div className={change ? 'phase-band is-changing' : 'phase-band'}>
      <div className="phase-banner">
        {timer && <PhaseRing timer={timer} clock={clock} />}
        <div className="phase-text">
          <div className="phase-meta">
            <CodeChip code={game.code} />
            <SeatedChip {...{ game, refresh, tab, setActiveTab }} />
            {day && (
              <span className="phase-day">
                <Sun aria-hidden="true" />
                {day}
              </span>
            )}
            {timer?.note && <span className="phase-note">{timer.note}</span>}
          </div>
          <div className="phase-title">
            {change && (
              <span className="phase-title-ghost" aria-hidden="true">
                {change.from}
              </span>
            )}
            <h1 key={change?.key}>{title}</h1>
          </div>
          <TableFacts game={game} />
        </div>
      </div>
      {controls.length > 0 && (
        <div className="timer-actions" data-tutorial="timer-actions">
          {controls.map((c) => button(c))}
        </div>
      )}
    </div>
  );
}

/** Time left as m:ss inside a ring that empties as the clock runs down. */
function PhaseRing({ timer, clock }: { timer: PhaseClock; clock: string }) {
  const circumference = 2 * Math.PI * 26;
  return (
    <div
      className={'phase-ring' + (timer.urgent ? ' timer-urgent' : '')}
      role="timer"
      aria-label={`${timer.note ?? 'Time left'}: ${clock}`}
      data-tutorial="clock"
    >
      <svg viewBox="0 0 56 56" aria-hidden="true">
        <circle className="phase-ring-track" cx="28" cy="28" r="26" />
        <circle
          className="phase-ring-left"
          cx="28"
          cy="28"
          r="26"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - timer.left)}
          transform="rotate(-90 28 28)"
        />
      </svg>
      <strong>{clock}</strong>
    </div>
  );
}

/** The table code; a tap copies it. */
function CodeChip({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const reset = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(reset);
  }, [copied]);
  return (
    <>
      <button
        type="button"
        className="phase-code"
        aria-label={`Copy table code ${code}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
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
      <output className="sr-only">{copied ? 'Table code copied.' : ''}</output>
    </>
  );
}

/**
 * The script, the head count and, once a game runs, the living count. The
 * role counts open under it, so the banner stays one line tall on a phone.
 */
function TableFacts({ game }: Pick<TableContext, 'game'>) {
  const distribution = distributionText(game);
  const line = (
    <>
      {game.scriptName} ·{' '}
      <UiText id="lobby.players" values={{ count: game.players.length }} />
      {game.phase !== 'lobby' &&
        ` · ${game.players.filter((p) => p.alive).length} alive`}
    </>
  );
  if (!distribution) return <span className="phase-facts">{line}</span>;
  return (
    <details className="phase-facts">
      <summary>
        <span>{line}</span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <span className="phase-setup">
        {setupKind(game)} setup: {distribution}
      </span>
    </details>
  );
}
