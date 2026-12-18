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
    // The Mayor's three roles are different.
    const mayor = ['good1', 'good2', 'mask'];
    if (mayor.includes(field.key))
      options = options.filter(
        (o) =>
          !o.value ||
          !mayor.some((key) => key !== field.key && values[key] === o.value),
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
