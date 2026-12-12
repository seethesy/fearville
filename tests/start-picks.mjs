// FEAR-33/FEAR-34: a random deal leaves the Storyteller's picks (curses, the
// Detective's Sinful Villager, Horror masks, targets and wards) blank. Integration
// tests make them the way the Storyteller does: from the host's start form,
// choosing an option for each blank required select, and placing the public
// cursed count's curses like tests/setup-picks.ts (least disruptive first, on
// the last-seated Villagers, then an uncursed Sinful Villager).
const TEST_CURSES = ['amnesiac', 'vengeful', 'sinful', 'drunk', 'fractured'];

export function startPicks(game) {
  const fields =
    game?.controls?.find((c) => c.action === 'start')?.fields ?? [];
  const values = {};
  const used = new Set();
  for (const f of fields) {
    if (f.type !== 'select' || !f.required || f.value) continue;
    const option = f.options?.find(
      (o) => o.value && !o.disabled && !used.has(o.value),
    );
    if (!option) continue;
    values[f.key] = option.value;
    if (!f.key.startsWith('charge_')) used.add(option.value);
  }
  const curses = fields.filter((f) => f.key.startsWith('curse_'));
  const want = game?.cursedCount ?? 0;
  if (!want || !curses.length || curses.some((f) => f.value)) return values;
  // FEAR-65: non-Villagers are listed but greyed out.
  const villagers = (curses[0].options ?? [])
    .filter((o) => o.value && !o.disabled)
    .map((o) => o.value)
    .reverse();
  TEST_CURSES.slice(0, want).forEach((id, i) => {
    values['curse_' + id] = villagers[i];
  });
  if (want >= 5)
    values.fracturedRole = fields
      .find((f) => f.key === 'fracturedRole')
      ?.options?.find((o) => o.value && !o.disabled)?.value;
  const cursed = new Set(villagers.slice(0, want));
  if (fields.some((f) => f.key === 'redHerring'))
    values.redHerring = villagers.find((id) => !cursed.has(id));
  return values;
}
