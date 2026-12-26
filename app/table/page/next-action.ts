import type { Control } from '@/lib/game/types';
import { dayStep } from '../../../lib/game/types/state.ts';

// The Storyteller's day card: the one control that moves the day forward,
// named in words, and every other control of the phase, which sit below it.

/** What the day card's button says and runs, and why it cannot run yet. */
export type NextAction = {
  label: string;
  /** Absent when the phase offers no forward step now. */
  control?: Control;
  /** Runs instead of a control: a step on this screen alone. */
  press?: () => void;
  /** Why the button is disabled. */
  reason?: string;
};

export const DAY_PHASES = [
  'discovery',
  'discussion',
  'nomination',
  'defense',
  'voting',
  'dayReview',
];

const FORWARD: Record<string, string> = {
  discovery: 'advance',
  discussion: 'advance',
  nomination: 'advance',
  defense: 'advance',
  voting: 'advance',
  dayReview: 'finishDay',
};

/**
 * The next action in a day phase, from the controls the view sends, or null
 * outside the day. A death waiting to be resolved comes first: nothing else
 * moves the day on until it is. `rest` keeps the other controls in order.
 */
export function dayNextAction(
  phase: string,
  controls: Control[],
): { next: NextAction; rest: Control[] } | null {
  if (!DAY_PHASES.includes(phase)) return null;
  const control =
    controls.find((c) => c.action === 'resolveDeath') ??
    controls.find((c) => c.action === FORWARD[phase]) ??
    // Before the ruling the review's step is the ruling itself.
    controls.find((c) => c.action === 'noExecution');
  const rest = controls.filter((c) => c !== control);
  if (!control)
    return {
      next: {
        label: dayStep[phase as keyof typeof dayStep] ?? 'Advance phase',
        reason:
          'This phase has no step forward now. Advance phase in Controls moves the game by hand.',
      },
      rest,
    };
  return {
    next: { label: control.title, control, reason: control.reason },
    rest,
  };
}

/**
 * Why the card's button cannot be pressed on this device right now, beyond
 * the game's own reason: the table is offline or another action is waiting
 * for its answer.
 */
export function waitingReason(
  connected: boolean,
  pending: 'sending' | 'blocked' | 'done' | 'idle',
): string | undefined {
  if (!connected) return 'Reconnecting to the table…';
  if (pending === 'blocked') return 'Waiting for your last action to finish.';
  return undefined;
}
