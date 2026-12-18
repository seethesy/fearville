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
import { TabsContent } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { TableHistory } from './history.tsx';
import { PendingLabel, type TableContext } from './display.tsx';
import { controlValues } from './pending.ts';
import {
  controlRows,
  recentDecisions,
  timersControl,
  type ControlKey,
  type ControlRow,
  type SetupStep,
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
 * The Storyteller's Controls tab: a card with Script setup, Night Rite and
 * Timers, then a card with Undo last decision, Decision history, Advance
 * phase and Announce winners. Each row opens its dialog; a row that cannot
 * be used now is disabled with its reason beside it.
 *
 * In the lobby Script setup and Night Rite open their setup steps through
 * `onOpenSetup`; without it they open the Seats tab.
 */
export function StorytellerControls({
  game,
  open,
  submit,
  controlPending,
  socket,
  setActiveTab,
  onOpenSetup,
}: Pick<
  TableContext,
  'game' | 'open' | 'submit' | 'controlPending' | 'socket' | 'setActiveTab'
> & {
  onOpenSetup?: (step: SetupStep) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [history, setHistory] = useState(false);
  const { setup, play } = controlRows(game);
  const find = (action: string) =>
    game.controls.find((c) => c.action === action);
  const undo = find('undo');
  const undoPending = undo ? controlPending(undo) : 'idle';
  const latest = recentDecisions(find('rewind'))[0];
  const openSetup = (step: SetupStep) =>
    onOpenSetup ? onOpenSetup(step) : setActiveTab('seats');

  const run: Record<ControlKey, () => void> = {
    script: () => openSetup('setup'),
    rite: () => openSetup('rite'),
    timers: () => {
      const c = timersControl(find('configure'));
      if (c) open(c);
    },
    undo: () => setAsking(true),
    history: () => setHistory(true),
    advance: () => {
      const c = find('overridePhase');
      if (c) open(c);
    },
    winners: () => {
      const c = find('end');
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
        className={'control-row' + (pending ? ' action-pending' : '')}
        aria-label={r.label}
        aria-describedby={r.reason || r.state ? reasonId : undefined}
        aria-busy={pending || undefined}
        disabled={
          !!r.reason ||
          (!socket.connected && !['script', 'rite'].includes(r.key)) ||
          (r.key === 'undo' && undoPending !== 'idle')
        }
        onClick={run[r.key]}
      >
        <span className="control-tile" data-danger={r.danger ? '' : undefined}>
          {ICONS[r.key]}
        </span>
        <span className="control-label">{r.label}</span>
        {r.reason ? (
          <span className="control-reason" id={reasonId}>
            <Lock aria-hidden="true" />
            {r.reason}
          </span>
        ) : (
          <>
            {r.state && (
              <span className="control-state" id={reasonId}>
                {r.state}
              </span>
            )}
            <ChevronRight className="control-chevron" aria-hidden="true" />
          </>
        )}
      </button>
    );
  };

  return (
    <TabsContent value="control" aria-label="Controls">
      <div className="control-cards" data-tutorial="host-controls">
        <section className="panel control-card" aria-label="Setup and timers">
          {setup.map(row)}
        </section>
        <section className="panel control-card" aria-label="Game controls">
          {play.map(row)}
        </section>
      </div>
      <AlertDialog
        open={asking}
        onOpenChange={(v) => {
          if (!v && undoPending !== 'sending') setAsking(false);
        }}
      >
        <AlertDialogContent className="action-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Undo last decision?</AlertDialogTitle>
            <AlertDialogDescription>
              {latest
                ? `This takes the game back to just before “${latest.text}”. `
                : ''}
              {undo?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={undoPending === 'sending'}>
              Cancel
            </AlertDialogCancel>
            <button
              type="button"
              className={
                'danger' + (undoPending === 'sending' ? ' action-pending' : '')
              }
              aria-busy={undoPending === 'sending' || undefined}
              disabled={!undo || undoPending !== 'idle' || !socket.connected}
              onClick={async () => {
                if (!undo) return;
                await submit(undo, controlValues(undo));
                setAsking(false);
              }}
            >
              {undoPending === 'sending' ? (
                <PendingLabel />
              ) : (
                <>
                  <Undo2 aria-hidden="true" /> Undo
                </>
              )}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={history} onOpenChange={setHistory}>
        <DialogContent className="action-dialog">
          <DialogHeader>
            <DialogTitle>Decision history</DialogTitle>
            <DialogDescription>
              Reverting to a decision undoes it and every change after it.
              Messages remain, and information already read cannot be unseen.
            </DialogDescription>
          </DialogHeader>
          <TableHistory
            key={`${game.code}:${game.me}:${game.gameStartedAt}`}
            game={game}
            onRevert={(c) => {
              setHistory(false);
              open(c);
            }}
          />
        </DialogContent>
      </Dialog>
    </TabsContent>
  );
}
