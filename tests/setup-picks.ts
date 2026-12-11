// FEAR-34: a random deal leaves Horror bluffs, Executioner targets and
// Guardian wards blank. Tests make those picks the way the Storyteller does:
// read the start form and choose an option for each blank required field.
// FEAR-33: in Horrors of Fearville it also places the Cursed column's number
// of curses (least disruptive first, on the last-seated Villagers) and picks
// an uncursed Detective's Sinful Villager.
import { cursedCount, type Game } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';

// Curses in the order tests place them: the ones that change least first.
const TEST_CURSES = ['amnesiac', 'vengeful', 'sinful', 'drunk', 'fractured'];

const host = { id: 'host', host: true };

export function startForm(g: Game) {
  return view(g, host, 1, 1).controls.find((c) => c.action === 'start')!;
}

export function storytellerPicks(g: Game) {
  const fields = startForm(g).fields;
  const values: Record<string, unknown> = Object.fromEntries(
    fields.map((f) => [f.key, f.value]),
  );
  for (const f of fields)
    if (f.type === 'select' && f.required && !values[f.key])
      values[f.key] =
        f.options?.find(
          (o) =>
            f.key.startsWith('charge_') ||
            !Object.values(values).includes(o.value),
        )?.value ?? '';
  const curses = fields.filter((f) => f.key.startsWith('curse_'));
  if (curses.length && !curses.some((f) => values[f.key])) {
    const villagers = (curses[0].options ?? [])
      .map((o) => o.value)
      .filter(Boolean)
      .reverse();
    const want = cursedCount(g);
    TEST_CURSES.slice(0, want).forEach((id, i) => {
      values['curse_' + id] = villagers[i];
    });
    if (want >= 5) {
      const second = fields.find((f) => f.key === 'fracturedRole');
      values.fracturedRole = second?.options?.find((o) => o.value)?.value;
    }
    const sinful = fields.find((f) => f.key === 'redHerring');
    if (sinful && !values.redHerring)
      values.redHerring = villagers.find(
        (id) =>
          !Object.entries(values).some(
            ([k, v]) => k.startsWith('curse_') && v === id,
          ),
      );
  } else {
    const sinful = fields.find((f) => f.key === 'redHerring');
    if (sinful?.required && !values.redHerring)
      values.redHerring = sinful.options?.find((o) => o.value)?.value;
  }
  return values;
}
