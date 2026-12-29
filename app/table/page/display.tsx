'use client';
import type { ReactNode } from 'react';
import type { GameView } from '@/lib/game/view';
import type { Control } from '@/lib/game/types';
import { type TableState } from './state.tsx';
import {
  puzzleGameOn,
  puzzleGamesOn,
  type PublicFlags,
} from '@/lib/flags/catalog';
import type { Pattern } from '@/lib/rite/types';
import { formatTimer } from '@/lib/game/timer-format';
import { phaseClock, timeIsUp } from './phase.ts';
import { ActionLabel } from '@/components/action-label';
export function tableDisplay(
  state: TableState & { game: GameView },
  switches: PublicFlags | null,
) {
  const { game, now, offset, open, socket, controlPending, activeTab } = state;

  const choosing =
    game.nightChoiceDeadline !== null &&
    game.nightChoiceDeadline > now + offset;

  // The players' time to choose, running or paused by the Storyteller.
  const nightWindowActive = choosing || !!game.nightChoicePaused;

  const displayDeadline = choosing ? game.nightChoiceDeadline : game.deadline;

  // What a stopped clock keeps: the night choices' time, or the phase's own.
  const remaining = game.nightChoicePaused ?? game.remaining;

  const seconds = Math.max(
    0,
    Math.ceil(
      displayDeadline ? (displayDeadline - now - offset) / 1000 : remaining,
    ),
  );

  const clock = formatTimer(seconds);

  // The top bar's clock, or null: a clock shows only while a timer runs or is
  // paused with time left.
  const timer = phaseClock({
    running: !!displayDeadline,
    nightChoices: choosing,
    seconds,
    remaining,
    up: timeIsUp(game, now + offset),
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
        <ActionLabel state={pending}>{label ?? c.title}</ActionLabel>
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
      : activeTab;

  // Night Rite guides: a player sees only their own vigil's pattern; the
  // Storyteller, who chooses the patterns, sees every enabled one. In the
  // lobby a puzzle that is off has none, since the start leaves it out; a
  // game already running keeps the puzzles it started with.
  const rite = game.rite;
  const played = (kind: Pattern) =>
    game.phase !== 'lobby' || puzzleGameOn(switches, kind);

  // The puzzles to play beside the game, in a game without the Night Rite.
  const tablePuzzles =
    game.nightRite === false && !game.observer ? puzzleGamesOn(switches) : [];

  const ownGuide =
    rite && !rite.host && rite.squad && played(rite.squad.kind)
      ? `guide.${rite.squad.kind}`
      : null;

  const riteGuides = !rite
    ? []
    : rite.host
      ? rite.enabled
        ? rite.config.patterns.filter(played)
        : []
      : rite.squad && played(rite.squad.kind)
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
    tablePuzzles,
  };
}
export type TableContext = ReturnType<typeof tableDisplay>;
