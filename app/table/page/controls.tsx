'use client';
import { useState, type ReactNode } from 'react';
import {
  ChevronRight,
  History,
  Lock,
  Moon,
  SkipForward,
  Timer,
  Trophy,
  Undo2,
  VenetianMask,
} from 'lucide-react';
import { ThisTable } from '@/components/this-table';
import { TabsContent } from '@/components/ui/tabs';
import { Confirm } from './confirm.tsx';
import { DecisionHistory } from './history.tsx';
import { type TableContext } from './display.tsx';
import { controlValues } from './pending.ts';
import {
  controlRows,
  recentDecisions,
  timersControl,
  type ControlKey,
  type ControlRow,
} from './controls-model.ts';

const ICONS: Record<ControlKey, ReactNode> = {
  script: <VenetianMask aria-hidden="true" />,
  rite: <Moon aria-hidden="true" />,
  timers: <Timer aria-hidden="true" />,
  undo: <Undo2 aria-hidden="true" />,
  history: <History aria-hidden="true" />,
  advance: <SkipForward aria-hidden="true" />,
  winners: <Trophy aria-hidden="true" />,
};

/**
 * The Storyteller's Controls tab: Undo last decision, Decision history,
 * Advance phase and Announce winners, then Script setup, Night Rite and
 * Timers, and how the table plays. Each row opens its sheet or its question; Script setup and Night
 * Rite open their steps of the lobby's Setup tab. A row that cannot be used
 * now stays reachable by keyboard and says why.
 */
export function StorytellerControls({
  game,
  open,
  submit,
  controlPending,
  socket,
  openSetupStep,
  refresh,
}: Pick<
  TableContext,
  | 'game'
  | 'open'
  | 'submit'
  | 'controlPending'
  | 'socket'
  | 'openSetupStep'
  | 'refresh'
>) {
  const [asking, setAsking] = useState(false);
  const [history, setHistory] = useState(false);
  const { play, setup } = controlRows(game);
  const find = (action: string) =>
    game.controls.find((c) => c.action === action);
  const undo = find('undo');
  const undoPending = undo ? controlPending(undo) : 'idle';
  const latest = recentDecisions(find('rewind'))[0];
  const show = (action: string) => () => {
    const c = find(action);
    if (c) open(c);
  };
  const run: Record<ControlKey, () => void> = {
    undo: () => setAsking(true),
    history: () => setHistory(true),
    advance: show('overridePhase'),
    winners: show('end'),
    script: () => openSetupStep('setup'),
    rite: () => openSetupStep('rite'),
    timers: () => {
      const c = timersControl(find('configure'));
      if (c) open(c);
    },
  };

  const row = (r: ControlRow) => {
    const reasonId = `control-reason-${r.key}`;
    const pending = r.key === 'undo' && undoPending === 'sending';
    return (
      <button
        key={r.key}
        type="button"
        className={'control-row panel' + (pending ? ' action-pending' : '')}
        aria-label={r.label}
        aria-describedby={r.reason || r.state ? reasonId : undefined}
        aria-busy={pending || undefined}
        // Locked, not disabled: a keyboard still reaches it and its reason.
        aria-disabled={!!r.reason || undefined}
        disabled={
          !r.reason &&
          ((!socket.connected && !['script', 'rite'].includes(r.key)) ||
            (r.key === 'undo' && undoPending !== 'idle'))
        }
        onClick={() => {
          if (!r.reason) run[r.key]();
        }}
      >
        <span className="control-tile" data-danger={r.danger ? '' : undefined}>
          {ICONS[r.key]}
        </span>
        <span className="control-label">{r.label}</span>
        {(r.reason || r.state) && (
          <span className="control-state" id={reasonId}>
            {r.reason ?? r.state}
          </span>
        )}
        {r.reason ? (
          <Lock className="control-chevron" aria-hidden="true" />
        ) : (
          <ChevronRight className="control-chevron" aria-hidden="true" />
        )}
      </button>
    );
  };

  return (
    <TabsContent value="control" aria-label="Controls">
      <div className="control-cards" data-tutorial="host-controls">
        <section className="control-card" aria-label="Game controls">
          {play.map(row)}
        </section>
        <section className="control-card" aria-label="Setup and timers">
          {setup.map(row)}
        </section>
        {/* In the lobby it stands beside the way to the first night. */}
        {game.phase !== 'lobby' && <ThisTable {...{ game, refresh }} />}
      </div>
      <Confirm
        open={asking && !!undo}
        title="Undo last decision?"
        text={
          (latest
            ? `This takes the game back to just before “${latest.text}”. `
            : '') + (undo?.description ?? '')
        }
        action="Undo"
        back="Cancel"
        danger
        connected={socket.connected && undoPending === 'idle'}
        onClose={() => setAsking(false)}
        onAction={() => {
          setAsking(false);
          if (undo) void submit(undo, controlValues(undo));
        }}
      />
      <DecisionHistory
        key={`${game.code}:${game.me}:${game.gameStartedAt}`}
        open={history}
        onClose={() => setHistory(false)}
        {...{ game, submit, controlPending, socket }}
      />
    </TabsContent>
  );
}
