// The dawn screen's own words and rules: which tiles stand chosen, what a
// press changes and what the button says. Pure; the deaths themselves are
// worked out by the server (lib/game/engine/announce.ts).
import type { DawnChoices, DawnPlan } from '../../../lib/game/dawn-plan.ts';

/** The players who die at dawn with this plan. */
export const dying = (plan: DawnPlan) =>
  plan.events.filter((e) => !e.lives && !e.instead).map((e) => e.player);

/**
 * Whether a player stands chosen to die: as the plan has it, or as they were
 * just pressed while the server works out the rest.
 */
export function dies(
  plan: DawnPlan,
  choices: DawnChoices,
  id: string,
  settled: boolean,
) {
  if (!settled) {
    if (choices.kill.includes(id)) return true;
    if (choices.spare.includes(id)) return false;
  }
  return dying(plan).includes(id);
}

const without = (list: string[], id: string) => list.filter((x) => x !== id);

/** The answer to one question of a player's death. */
export const answered = (
  choices: DawnChoices,
  player: string,
  key: string,
  value: string,
): DawnChoices => ({
  ...choices,
  picks: {
    ...choices.picks,
    [player]: { ...choices.picks[player], [key]: value },
  },
});

/** A press on a player's tile: they die, or they live after all. */
export function pressed(
  plan: DawnPlan,
  choices: DawnChoices,
  id: string,
  dead: boolean,
): DawnChoices {
  const { kill, spare } = choices;
  const events = plan.events.filter((e) => e.player === id);
  if (dead) {
    // One added here, or one something had stopped, goes back to how the
    // night left it.
    const undone = events.every((e) => e.added || e.despite);
    return {
      ...choices,
      kill: without(kill, id),
      spare: undone ? spare : [...without(spare, id), id],
    };
  }
  if (spare.includes(id)) return { ...choices, spare: without(spare, id) };
  // Someone else takes their place: now they die themselves.
  const moved = events.find((e) => e.instead);
  const key = moved?.asks[0]?.key;
  if (key)
    return answered(choices, id, key, key === 'guardian' ? 'no' : 'none');
  return { ...choices, kill: [...without(kill, id), id] };
}

export const untouched = ({ kill, spare, picks }: DawnChoices) =>
  !kill.length && !spare.length && !Object.keys(picks).length;

export const announceLabel = (deaths: number) =>
  deaths
    ? `Announce ${deaths} death${deaths === 1 ? '' : 's'}`
    : 'Announce no deaths';

/** "Sam", "Sam and Ana", "Sam, Ana and Jo". */
export const listed = (names: string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** Who dies at dawn, in a sentence. */
export const dawnLine = (names: string[]) =>
  names.length
    ? `${listed(names)} ${names.length === 1 ? 'dies' : 'die'} at dawn.`
    : 'No one dies.';
