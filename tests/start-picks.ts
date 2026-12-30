// Placing a role set leaves the Storyteller's picks
// (curses, the Detective's Sinful Villager, Horror masks, targets and wards)
// blank. Integration
// tests make them the way the Storyteller does: from the host's start form,
// choosing an option for each blank required select, and placing the public
// cursed count's curses like tests/setup-picks.ts (least disruptive first, on
// the last-seated Villagers, then an uncursed Sinful Villager).
import type { Command, GameView } from './api.ts';
import {
  curseKey,
  curseKeys,
  FIRST_NIGHTS,
  SECOND_ROLES,
  takeCurses,
} from '../lib/game/types.ts';
import { dealCommands } from '../lib/staging/role-set.ts';

const TEST_CURSES = ['amnesiac', 'vengeful', 'sinful', 'drunk', 'fractured'];

// No script deals roles at random. Integration tests give the table a fixed
// role set (the first preset for its size, or the roster-order set) and
// place it in seat order, as the Storyteller does. `act(command)` posts one
// command.
export async function dealRoles(
  game: GameView,
  act: (command: Command) => Promise<unknown>,
) {
  for (const command of dealCommands(game)) await act(command);
}

export function startPicks(game: GameView) {
  const fields =
    game?.controls?.find((c) => c.action === 'start')?.fields ?? [];
  const values: Record<string, string | undefined> = {};
  const used = new Set<string>();
  // Hidden Villagers first, so the bluffs can't use them all up.
  const hiddenFirst = (key: string) => (/^(shown|acts)_/.test(key) ? 0 : 1);
  for (const f of fields
    .slice()
    .sort((a, b) => hiddenFirst(a.key) - hiddenFirst(b.key))) {
    if (
      f.type !== 'select' ||
      !f.required ||
      f.value ||
      f.key.startsWith('curse_') ||
      f.key === 'redHerring'
    )
      continue;
    const option = f.options?.find(
      (o) => o.value && !o.disabled && !used.has(o.value),
    );
    if (!option) continue;
    values[f.key] = option.value;
    if (!f.key.startsWith('charge_')) used.add(option.value);
  }
  const curses = fields.filter((f) => f.key.startsWith('curse_'));
  const want = game?.cursedCount ?? 0;
  const sinful = fields.find((f) => f.key === 'redHerring');
  if (!want || !curses.length || curses.some((f) => f.value)) {
    if (sinful?.required && !sinful.value)
      values.redHerring = sinful.options?.find(
        (o) => o.value && !o.disabled,
      )?.value;
    return values;
  }
  // Non-Villagers are listed but greyed out.
  const villagers = (curses[0].options ?? [])
    .filter((o) => o.value && !o.disabled)
    .map((o) => o.value)
    .reverse();
  // A role set's curses are the only (required) curse fields.
  const planned = curses.every((f) => f.required)
    ? curses.map((f) => f.key)
    : curseKeys(takeCurses(TEST_CURSES, game.ownCurses, want));
  planned.forEach((key, i) => {
    values[key] = villagers[i];
  });
  SECOND_ROLES.forEach((key, copy) => {
    if (!values[curseKey('fractured', copy)]) return;
    const second = fields
      .find((f) => f.key === 'fracturedRole')
      ?.options?.find(
        (o) => o.value && !o.disabled && !used.has(o.value),
      )?.value;
    values[key] = values[FIRST_NIGHTS[copy]] = second;
    used.add(second ?? '');
  });
  const cursed = new Set(villagers.slice(0, planned.length));
  if (sinful) values.redHerring = villagers.find((id) => !cursed.has(id));
  return values;
}

/**
 * Tonight's role of every Fractured player, which the control that ends the
 * day asks for: the first of the two each time.
 */
export const nightPicks = (game: Pick<GameView, 'controls'>) =>
  Object.fromEntries(
    (game.controls.find((c) => c.action === 'finishDay')?.fields ?? [])
      .filter((f) => f.key.startsWith('fractured_'))
      .map((f) => [f.key, f.options?.find((o) => o.value)?.value ?? '']),
  );
