// FEAR-33/FEAR-34: a random deal leaves the Storyteller's picks (curses, the
// Detective's Sinful Villager, Horror masks, targets and wards) blank. Integration
// tests make them the way the Storyteller does: from the host's start form,
// choosing an option for each blank required select.
export function startPicks(game) {
  const start = game?.controls?.find((c) => c.action === 'start');
  const values = {};
  const used = new Set();
  for (const f of start?.fields ?? []) {
    if (f.type !== 'select' || !f.required || f.value) continue;
    const option = f.options?.find((o) => o.value && !used.has(o.value));
    if (!option) continue;
    values[f.key] = option.value;
    if (!f.key.startsWith('charge_')) used.add(option.value);
  }
  return values;
}
