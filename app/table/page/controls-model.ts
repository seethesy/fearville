import type { Control } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import {
  parseTimer,
  TIMER_MAX,
  TIMER_MIN,
} from '../../../lib/game/timer-format.ts';
import { countOf } from '../../../lib/utils.ts';

// The Storyteller's Controls tab: which control each row opens, whether it
// can be used now and, when not, the reason shown beside it. First the game's
// own controls, then setup and the timers.

export type ControlKey =
  | 'script'
  | 'rite'
  | 'timers'
  | 'undo'
  | 'history'
  | 'advance'
  | 'winners';

export type ControlRow = {
  key: ControlKey;
  label: string;
  /** Why the row cannot be used now; absent when it can. */
  reason?: string;
  /** A short state beside an available row, such as the Night Rite's On. */
  state?: string;
  danger?: boolean;
};

type ControlsGame = Pick<GameView, 'phase' | 'controls' | 'sandbox'> & {
  rite?: { host?: boolean; enabled?: boolean } | null;
};

const LOBBY_ONLY = 'Set in the lobby';
const IN_GAME = 'Once the game starts';

/**
 * The Timers dialog: the table's timer fields as minus and plus steppers.
 * Only the timers and the phase token are sent, so saving changes only the
 * timers. Null when the table runs no timers (a Sandbox).
 */
export function timersControl(configure: Control | undefined): Control | null {
  if (!configure) return null;
  const isTimer = (f: Control['fields'][number]) =>
    f.type === 'text' && Number.isFinite(parseTimer(f.value));
  if (!configure.fields.some(isTimer)) return null;
  return {
    ...configure,
    title: 'Timers',
    description:
      'Each press changes a timer by 15 seconds. A running timer keeps its time; the new times start with the next phase.',
    submitLabel: 'Save timers',
    // Only the timers and the phase token go: the masks and the Sinful
    // Villager stay as they are.
    fields: configure.fields
      .filter((f) => isTimer(f) || f.key === 'phaseToken')
      .map((f) =>
        isTimer(f)
          ? {
              ...f,
              type: 'timer',
              value: parseTimer(f.value),
              min: TIMER_MIN,
              max: TIMER_MAX,
            }
          : { key: f.key, label: f.label, type: 'hidden', value: f.value },
      ),
  };
}

/** Both groups of rows, in order, with each one's availability. */
export function controlRows(game: ControlsGame): {
  play: ControlRow[];
  setup: ControlRow[];
} {
  const lobby = game.phase === 'lobby';
  const ended = game.phase === 'ended';
  const has = (action: string) =>
    game.controls.some((c) => c.action === action);
  const inGame = (action: string, none: string) =>
    lobby ? { reason: IN_GAME } : has(action) ? {} : { reason: none };
  const play: ControlRow[] = [
    // Undo and Decision history need a decision to go back to.
    {
      key: 'undo',
      label: 'Undo last decision',
      danger: true,
      ...inGame('undo', 'No decisions yet'),
    },
    {
      key: 'history',
      label: 'Decision history',
      ...inGame('rewind', 'No decisions yet'),
    },
    {
      key: 'advance',
      label: 'Advance phase',
      ...(ended ? { reason: 'The game is over' } : inGame('overridePhase', '')),
    },
    {
      key: 'winners',
      label: ended ? 'Correct the winner' : 'Announce winners',
      ...inGame('end', 'Nobody won this game'),
    },
  ];
  const timers = timersControl(
    game.controls.find((c) => c.action === 'configure'),
  );
  // With the Night Rite off there is no row for it: the Setup tab's
  // Night Rite step turns it on.
  const rite = game.rite?.host && game.rite.enabled ? game.rite : null;
  const setup: ControlRow[] = [
    {
      key: 'script',
      label: 'Script setup',
      ...(lobby ? {} : { reason: LOBBY_ONLY }),
    },
    ...(rite
      ? [
          {
            key: 'rite' as const,
            label: 'Night Rite',
            ...(lobby ? { state: 'On' } : { reason: LOBBY_ONLY }),
          },
        ]
      : []),
    {
      key: 'timers',
      label: 'Timers',
      ...(timers
        ? {}
        : { reason: game.sandbox ? 'Off in a Sandbox' : 'Not available' }),
    },
  ];
  return { play, setup };
}

/** One decision the Storyteller can go back to: when, and what it was. */
export type Decision = { id: string; at: number; text: string };

/** The recent decisions, newest first, from the revert control's choices. */
export function recentDecisions(rewind: Control | undefined): Decision[] {
  const field = rewind?.fields.find((f) => f.key === 'history');
  return (field?.options ?? []).map((o) => ({
    id: o.value,
    at: o.at ?? 0,
    text: o.label.split(' · ').slice(1).join(' · '),
  }));
}

/**
 * What going back to just before one of `decisions` (newest first) asks: how
 * many of them it takes back.
 */
export function goBackQuestion(decisions: readonly Decision[], id: string) {
  const at = decisions.findIndex((d) => d.id === id);
  if (at < 0) return null;
  return {
    title: `Go back to before “${decisions[at].text}”?`,
    text: `You lose ${at ? `this decision and the ${countOf(at, 'decision')} after it` : 'this decision'}. Messages stay, and nobody can unsee what they have read.`,
  };
}
