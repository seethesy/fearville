// Placing a role set leaves Horror masks, Executioner targets and
// Guardian wards blank. Tests make those picks the way the Storyteller does:
// read the start form and choose an option for each blank required field.
// It also places the Cursed column's number of curses (least disruptive
// first, on the last-seated Villagers) and picks an uncursed Detective's
// Sinful Villager.
import {
  cursedCount,
  curseKey,
  curseKeys,
  FIRST_NIGHTS,
  ownCurses,
  takeCurses,
  dealShortage,
  role,
  scriptRoles,
  SECOND_ROLES,
  setupCounts,
  type Game,
} from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { execute } from '../lib/game/engine.ts';
import { chargeVerdict } from '../lib/game/rules/picks.ts';
import { isHms } from '../lib/game/rules/shared.ts';
import { randomRoleSet } from '../lib/game/random-role-set.ts';
import { dealCommands, placeCommands } from '../lib/staging/role-set.ts';
import { approveQuestions } from './end-day.ts';

// Curses in the order tests place them: the ones that change least first.
const TEST_CURSES = ['amnesiac', 'vengeful', 'sinful', 'drunk', 'fractured'];

const host = { id: 'host', host: true };

// No table gets a random deal. Tests give a table a fixed role set (the
// first preset for its size, or the roster-order set; `offset` rotates the
// roster) and place it in seat order, as the Storyteller does. Returns the
// last command's summary.
export function dealRoles(g: Game, now: number, offset = 0) {
  let summary = '';
  for (const c of dealCommands(
    {
      script: g.script,
      players: g.players,
      roleDistribution: g.roleDistribution ?? null,
      customRoleDistribution: !!g.roleDistribution,
      ownCurses: ownCurses(g),
    },
    offset,
  ))
    summary = execute(g, host, c, now);
  return summary;
}

// Places the saved role set's roles on the seats in seat order, as the
// Storyteller does one role at a time. Returns the last summary.
export function placeRoleSet(g: Game, now: number) {
  let summary = '';
  for (const c of placeCommands(g.players, g.roleSet?.roles ?? []))
    summary = execute(g, host, c, now);
  return summary;
}

// A seeded number source, so a failing draw names a run that can be
// repeated.
export function seeded(seed: number | string) {
  let s =
    typeof seed === 'number'
      ? seed >>> 0
      : Array.from({ length: seed.length }, (_, i) =>
          seed.charCodeAt(i),
        ).reduce((h, c) => Math.imul(h ^ c, 16777619) >>> 0, 2166136261);
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let n = Math.imul(s ^ (s >>> 15), 1 | s);
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

// Randomize as the Roles step runs it, in any script: a seeded random role
// set for the table's counts, saved with the role set command, then placed
// on the seats in seat order as the Storyteller does. Returns the set.
export function randomizeRoles(g: Game, now: number, seed: number | string) {
  const counts = setupCounts(g);
  const set =
    counts &&
    randomRoleSet({
      script: g.script,
      players: g.players.length,
      counts,
      cursed: ownCurses(g),
      random: seeded(seed),
    });
  if (!set) throw Error(dealShortage(g) ?? 'No role set fits this table.');
  execute(g, host, { action: 'setRoleSet', ...set }, now);
  placeRoleSet(g, now);
  return set;
}

export function startForm(g: Game) {
  return view(g, host, 1, 1).controls.find((c) => c.action === 'start')!;
}

export function chosenPicks(g: Game) {
  const fields = startForm(g).fields;
  const values: Record<string, unknown> = Object.fromEntries(
    fields.map((f) => [f.key, f.value]),
  );
  // Hidden Villagers first, so the bluffs can't use them all up.
  const hiddenFirst = (key: string) => (/^(shown|acts)_/.test(key) ? 0 : 1);
  for (const f of fields
    .slice()
    .sort((a, b) => hiddenFirst(a.key) - hiddenFirst(b.key)))
    if (
      f.type === 'select' &&
      f.required &&
      !values[f.key] &&
      !f.key.startsWith('curse_') &&
      f.key !== 'redHerring'
    )
      values[f.key] =
        f.options?.find(
          (o) =>
            !o.disabled &&
            (f.key.startsWith('charge_') ||
              !Object.values(values).includes(o.value)),
        )?.value ?? '';
  const curses = fields.filter((f) => f.key.startsWith('curse_'));
  if (curses.length && !curses.some((f) => values[f.key])) {
    // Non-Villagers are listed but greyed out.
    const villagers = (curses[0].options ?? [])
      .filter((o) => o.value && !o.disabled)
      .map((o) => o.value)
      .reverse();
    const want = cursedCount(g);
    // A role set's curses are the only (required) curse fields.
    const planned = curses.every((f) => f.required)
      ? curses.map((f) => f.key)
      : curseKeys(takeCurses(TEST_CURSES, ownCurses(g), want));
    planned.forEach((key, i) => {
      values[key] = villagers[i];
    });
    SECOND_ROLES.forEach((key, copy) => {
      const holder = values[curseKey('fractured', copy)];
      if (!holder || values[key]) return;
      const second = fields.find((f) => f.key === 'fracturedRole');
      // Not one of the Horror masks just chosen.
      values[key] = second?.options?.find(
        (o) =>
          o.value && !o.disabled && !Object.values(values).includes(o.value),
      )?.value;
      values[FIRST_NIGHTS[copy]] = g.players.find((p) => p.id === holder)?.role;
    });
    const sinful = fields.find((f) => f.key === 'redHerring');
    // One saved before the curses were dealt may carry one by now.
    if (
      sinful &&
      (!values.redHerring ||
        planned.some((key) => values[key] === values.redHerring))
    )
      values.redHerring = villagers.find(
        (id) =>
          !Object.entries(values).some(
            ([k, v]) => k.startsWith('curse_') && v === id,
          ),
      );
  } else {
    const sinful = fields.find((f) => f.key === 'redHerring');
    if (sinful?.required && !values.redHerring)
      values.redHerring = sinful.options?.find(
        (o) => o.value && !o.disabled,
      )?.value;
  }
  return values;
}

// The same picks, with what else a start waits for already done: the page
// saves the picks as they are made, and an Oracle's questions are approved for
// the table as saved.
export function storytellerPicks(g: Game) {
  const values = chosenPicks(g);
  if (isHms(g)) {
    execute(g, host, { ...values, action: 'saveSetup' }, 1);
    approveQuestions(g, 1);
  }
  return values;
}

// The Storyteller override never skips a required pick. Unit tests
// that deal a fixed setup with the override fill the still-empty required
// picks in the saved state first: three out-of-play bluffs, Executioner
// targets and Guardian wards (the first other non-Horror), the Detective's
// Sinful Villager (the last-seated uncursed Villager) and a Fractured second
// role (the first out-of-play Villager), with the dealt role first.
export function fillRequiredPicks(g: Game) {
  const team = (id: string) => role(id)?.team ?? '';
  const used = (id: string) =>
    g.players.some((p) => [p.role, p.shown, p.acts, p.fractured].includes(id));
  const good = scriptRoles(g.script).filter(
    (r) => ['townsfolk', 'outsider'].includes(r.team) && r.id !== 'atheist',
  );
  if (!g.bluffs.filter(Boolean).length && g.players.length >= 7)
    g.bluffs = good
      .filter((r) => !used(r.id))
      .slice(0, 3)
      .map((r) => r.id);
  for (const p of g.players) {
    if (
      ['executioner', 'guardian'].includes(p.role) &&
      !g.players.some((q) => q.id === p.charge)
    )
      p.charge = g.players.find(
        (q) => q.id !== p.id && !chargeVerdict(p, q),
      )?.id;
    if (p.curse === 'fractured' && !p.fractured)
      p.fractured = good.find((r) => r.team === 'townsfolk' && !used(r.id))?.id;
    // The dealt role on the first night, unless the test picked the other.
    if (p.curse === 'fractured') p.fracturedNext ??= p.role;
  }
  const detective = g.players.some(
    (p) =>
      p.role === 'detective' ||
      (p.curse === 'fractured' && p.fractured === 'detective'),
  );
  if (detective && !g.players.some((p) => p.id === g.redHerring))
    g.redHerring =
      g.players
        .filter((p) => team(p.role) === 'townsfolk' && !p.curse)
        .sort((a, b) => b.seat - a.seat)[0]?.id ?? '';
}
