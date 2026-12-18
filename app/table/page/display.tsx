'use client';
import type { ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import type { GameView } from '@/lib/game/view';
import type { Control } from '@/lib/game/types';
import { type TableState } from './state.tsx';
import { formatTimer } from '@/lib/game/timer-format';
import { phaseClock } from './phase.ts';
export function tableDisplay(state: TableState & { game: GameView }) {
  const { game, now, offset, open, socket, controlPending, activeTab } = state;

  const nightWindowActive =
    game.nightChoiceDeadline !== null &&
    game.nightChoiceDeadline > now + offset;

  const displayDeadline = nightWindowActive
    ? game.nightChoiceDeadline
    : game.deadline;

  const seconds = Math.max(
    0,
    Math.ceil(
      displayDeadline
        ? (displayDeadline - now - offset) / 1000
        : game.remaining,
    ),
  );

  const clock = formatTimer(seconds);

  // The banner's ring, or null: a clock shows only while a timer runs or is
  // paused with time left.
  const timer = phaseClock({
    running: !!displayDeadline,
    nightChoices: nightWindowActive,
    seconds,
    remaining: game.remaining,
    length: game.timerLength,
  });

  const name = (id: string) =>
    game.players.find((p) => p.id === id)?.name || 'Storyteller';

  const first = game.tasks.find((t) => !t.done);

  const core = game.controls.filter(
    (c) =>
      ![
        'chat',
        'claimSeat',
        'leaveSeat',
        'moveSeat',
        'edit',
        'assignRole',
        'configure',
        'undo',
        'rewind',
        'end',
        'overridePhase',
        'pause',
        'resume',
        'extend',
      ].includes(c.action),
  );

  const pendingDeath = game.controls.find((c) => c.action === 'resolveDeath');

  // The tapped control shows a pressed look and a spinner until its
  // ack; only controls that would conflict with it are disabled meanwhile.
  // A label replaces the control's title on the button only: the dialog it
  // opens keeps the title.
  const button = (c: Control, primary = false, label?: ReactNode) => {
    const pending = controlPending(c);
    return (
      <button
        key={c.action + c.title}
        className={
          (primary ? 'primary' : c.danger ? 'danger' : 'secondary') +
          (pending === 'sending' ? ' action-pending' : '')
        }
        onClick={() => open(c)}
        aria-busy={pending === 'sending' || undefined}
        disabled={
          !socket.connected ||
          pending !== 'idle' ||
          (nightWindowActive &&
            ['night', 'nightSkip', 'dawn'].includes(c.action))
        }
      >
        {pending === 'sending' ? <PendingLabel /> : (label ?? c.title)}
      </button>
    );
  };

  const tab =
    game.phase === 'lobby' &&
    !game.host &&
    ![
      'flow',
      'cosmetic',
      'recap',
      'script',
      // An Online Play lobby has Messages for the Village Square.
      ...(game.online ? ['messages'] : []),
    ].includes(activeTab)
      ? 'flow'
      : game.phase !== 'lobby' &&
          !game.host &&
          ['cosmetic', 'recap'].includes(activeTab)
        ? 'flow'
        : activeTab;

  // Night Rite guides: a player sees only their own vigil's pattern; the
  // Storyteller, who chooses the patterns, sees every enabled one.
  const rite = game.rite;

  const ownGuide =
    rite && !rite.host && rite.squad ? `guide.${rite.squad.kind}` : null;

  const riteGuides = !rite
    ? []
    : rite.host
      ? rite.enabled
        ? rite.config.patterns
        : []
      : rite.squad
        ? [rite.squad.kind]
        : [];
  return {
    ...state,
    nightWindowActive,
    displayDeadline,
    timer,
    seconds,
    clock,
    name,
    first,
    core,
    pendingDeath,
    button,
    tab,
    rite,
    ownGuide,
    riteGuides,
  };
}
export type TableContext = ReturnType<typeof tableDisplay>;

/** The label of a control whose action waits for its ack. */
export function PendingLabel() {
  return (
    <>
      <LoaderCircle className="action-spinner" aria-hidden="true" />
      Sending…
    </>
  );
}
