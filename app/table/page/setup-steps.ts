import type { SetupCheck, SetupStep } from '@/lib/game/types';

// The Storyteller's Setup tab: four steps in order. Each step is marked while
// the server reports a setup check for it (`game.setupChecks`), and the
// first night can start once no step is marked.

export type { SetupStep };

export type StepInfo = {
  key: SetupStep;
  label: string;
  /** The step's next bar. The last one goes back to the Lobby tab. */
  next: string;
  /** Spotlight target for the Storyteller tour. */
  tutorial: string;
};

export const STEPS: readonly StepInfo[] = [
  {
    key: 'roles',
    label: 'Roles',
    next: 'Next: seats',
    tutorial: 'setup-roles',
  },
  {
    key: 'seats',
    label: 'Seats',
    next: 'Next: setup',
    tutorial: 'setup-seats',
  },
  {
    key: 'setup',
    label: 'Setup',
    next: 'Next: Night Rite',
    tutorial: 'setup-picks',
  },
  {
    key: 'rite',
    label: 'Night Rite',
    next: 'Finish setup',
    tutorial: 'setup-rite',
  },
];

/** The text of each step's setup checks, in the server's order. */
export function checksByStep(
  checks: readonly SetupCheck[] | undefined,
): Record<SetupStep, string[]> {
  const by: Record<SetupStep, string[]> = {
    roles: [],
    seats: [],
    setup: [],
    rite: [],
  };
  for (const c of checks ?? []) by[c.step]?.push(c.text);
  return by;
}

/** The steps with something left to do, in step order. */
export const markedSteps = (checks: readonly SetupCheck[] | undefined) => {
  const by = checksByStep(checks);
  return STEPS.filter((s) => by[s.key].length).map((s) => s.key);
};

/** One line for a step's checks: the first, and how many more. */
export function summary(texts: readonly string[]) {
  if (!texts.length) return '';
  return texts.length === 1
    ? texts[0]
    : `${texts[0]} ${texts.length - 1} more to fix.`;
}
