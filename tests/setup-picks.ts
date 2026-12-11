// FEAR-34: a random deal leaves Horror bluffs, Executioner targets and
// Guardian wards blank. Tests make those picks the way the Storyteller does:
// read the start form and choose an option for each blank required field.
import type { Game } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';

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
  return values;
}
