import type { Control } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import {
  parseTimer,
  TIMER_MAX,
  TIMER_MIN,
} from '../../../lib/game/timer-format.ts';

// The Storyteller's Controls tab: which control each row opens, whether it
// can be used now and, when not, the reason shown beside it. Two cards:
// setup and timers, then the game's own controls.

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

/** The two cards' rows, in order, with each one's availability. */
export function controlRows(game: ControlsGame): {
  setup: ControlRow[];
  play: ControlRow[];
} {
  const lobby = game.phase === 'lobby';
  const has = (action: string) =>
    game.controls.some((c) => c.action === action);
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
  // Undo and Decision history need a decision to go back to.
  const inGame = (action: string, none: string) =>
    lobby ? { reason: IN_GAME } : has(action) ? {} : { reason: none };
  const play: ControlRow[] = [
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
      ...inGame('overridePhase', 'Not available'),
    },
    {
      key: 'winners',
      label: 'Announce winners',
      ...inGame('end', 'Not available'),
    },
  ];
  return { setup, play };
}

/** One decision the Storyteller can go back to: when, and what it was. */
export type Decision = { id: string; time: string; text: string };

/**
 * The recent decisions, newest first, from the revert control's choices
 * ("12:04:31 · Edit Player 3").
 */
export function recentDecisions(rewind: Control | undefined): Decision[] {
  const field = rewind?.fields.find((f) => f.key === 'history');
  return (field?.options ?? []).map((o) => {
    const [time, ...text] = o.label.split(' · ');
    return { id: o.value, time, text: text.join(' · ') };
  });
}

/** An older decision from the history feed, worded like the recent ones. */
export function olderDecision(entry: {
  id: string;
  at: number;
  text: string;
}): Decision {
  return {
    id: entry.id,
    time: new Date(entry.at).toISOString().slice(11, 19),
    text: entry.text,
  };
}
