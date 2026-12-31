import { NAMED } from './types/night.ts';
import type { Control, Field } from './types.ts';
import type { GameView } from './view.ts';
import { withVerdict } from './eligibility.ts';
import { pickConflict } from './hof/picks.ts';

// Only the Storyteller receives actual roles. Keep calculated choice lists in
// their view; never add role information to a player's payload.
export function eligibleField(
  field: Field,
  control: Control,
  values: Record<string, unknown>,
  game: GameView,
): Field {
  let options = field.options;
  if (!options) return field;
  if (control.action === 'night') {
    if (field.key === 'target' || field.key === 'target2') {
      const other = values[field.key === 'target' ? 'target2' : 'target'];
      options = options.filter((o) => !o.value || o.value !== other);
    }
    // The Mayor's three roles are different, and so are the Prophet's.
    for (const apart of [['good1', 'good2', 'mask'], NAMED])
      if (
        apart.includes(field.key) &&
        apart.every((key) => control.fields.some((f) => f.key === key))
      )
        options = options.filter(
          (o) =>
            !o.value ||
            !apart.some((key) => key !== field.key && values[key] === o.value),
        );
    // The Prophet learns of a role they named, or that there is none. Wukong
    // names none when they visit a Prophet, and may learn of any role in play.
    if (
      field.key === 'learn' &&
      control.fields.some((f) => NAMED.includes(f.key))
    )
      options = options.filter(
        (o) =>
          !o.value ||
          o.value === 'none' ||
          NAMED.some((key) => values[key] === o.value.split(':')[0]),
      );
  }
  if (
    ['configure', 'start', 'saveSetup'].includes(control.action) &&
    field.key.startsWith('bluff')
  )
    options = options.filter(
      (o) =>
        !o.value ||
        !['bluff1', 'bluff2', 'bluff3'].some(
          (key) => key !== field.key && values[key] === o.value,
        ),
    );
  // Picks that depend on other picks in the setup picks form (one curse per
  // player, an uncursed Sinful Villager) are greyed out with the reason the
  // start command would give.
  if (
    ['start', 'saveSetup'].includes(control.action) &&
    (field.key.startsWith('curse_') || field.key === 'redHerring')
  )
    options = options.map((o) =>
      !o.value || o.disabled
        ? o
        : withVerdict(
            o,
            pickConflict(
              field.key,
              o.value,
              game.players.find((p) => p.id === o.value)?.name ?? o.label,
              values,
            ),
          ),
    );
  return { ...field, options };
}
