// The Storyteller's setup decisions, read from the `saveSetup` control: one
// for each pick the server requires before the first night, and only for the
// roles and curses in play. Curses themselves are placed in the Seats step.
// Nothing here fills a pick in: each value is the Storyteller's saved pick.
import type { Field, Option } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import {
  curseHolders,
  FIRST_NIGHTS,
  SECOND_ROLES,
} from '../../../lib/game/types/curse-count.ts';
import { role } from '../../../lib/game/types/roles.ts';

export type DecisionKind =
  | 'masks'
  | 'fractured'
  | 'firstNight'
  | 'sinful'
  | 'charge'
  | 'questions';

export type SetupDecision = {
  kind: DecisionKind;
  /** The card's id; for one-field picks, also the field's key. */
  key: string;
  title: string;
  /** The player it is for (a target or ward) or who carries the curse. */
  holder?: { id: string; name: string };
  /** A line under the title naming that player. */
  note?: string;
  /** The choices, without the empty "None" option. */
  options: Option[];
  /** The saved picks, in order. */
  values: string[];
  /** How many picks the decision needs (Horror masks: up to three). */
  need: number;
  done: boolean;
  /** The chip: "2 of 3", the chosen name, or "Not chosen". */
  chip: string;
  /** What is still missing, while the decision is open. */
  missing: string;
  /** The pick can't be made yet (its curse is not on a seat). */
  waiting?: string;
};

type DecisionGame = Pick<GameView, 'controls' | 'players'> & {
  oracleSheets?: GameView['oracleSheets'];
  roleSet?: { curses: readonly string[] } | null;
};

const CHARGE_TITLES: Record<string, [string, string]> = {
  executioner: ['Executioner’s target', 'target'],
  guardian: ['Guardian’s ward', 'ward'],
  guardianangel: ['Guardian Angel’s ward', 'ward'],
  starcrossed: ['Star-crossed’s lover', 'lover'],
};

export function setupDecisions(game: DecisionGame): SetupDecision[] {
  const save = game.controls.find((c) => c.action === 'saveSetup');
  if (!save) return [];
  const field = (key: string) => save.fields.find((f) => f.key === key);
  const options = (f: Field) => (f.options ?? []).filter((o) => o.value);
  const value = (f: Field | undefined) =>
    f && typeof f.value === 'string' ? f.value : '';
  const players = game.players.filter((p) => !p.departed);
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? id;
  const roleName = (id: string) => role(id)?.name ?? id;
  const result: SetupDecision[] = [];

  // A mask and the Fractured second role are both out-of-play roles, and
  // never the same one: each greys the others.
  // A table with more curses than there are may have two Fractured players.
  const seconds = SECOND_ROLES.map(field);
  const holders = curseHolders(players, 'fractured');
  const secondRoles = holders.map((_, i) => value(seconds[i])).filter(Boolean);

  // Horror masks: as many as the table requires (none below seven seats).
  const masks = ['bluff1', 'bluff2', 'bluff3']
    .map(field)
    .filter((f): f is Field => !!f);
  const need = masks.filter((f) => f.required).length;
  const maskValues = [
    ...new Set(
      masks.map(value).filter((id) => id && !secondRoles.includes(id)),
    ),
  ];
  if (need) {
    const values = maskValues;
    const done = values.length >= need;
    result.push({
      kind: 'masks',
      key: 'masks',
      title: 'Horror masks',
      options: options(masks[0]),
      values,
      need,
      done,
      chip: `${values.length} of ${need}`,
      missing: done
        ? ''
        : `Choose ${need - values.length} more out-of-play role${need - values.length === 1 ? '' : 's'}.`,
    });
  }

  // Each Fractured player's second role, once the curse is in play.
  const planned = (game.roleSet?.curses ?? []).filter(
    (id) => id === 'fractured',
  ).length;
  for (const [i, second] of seconds.entries()) {
    const fractured = holders[i];
    if (!second || (!fractured && i >= planned)) continue;
    const picked = fractured ? value(second) : '';
    const others = secondRoles.filter((id) => id !== picked);
    result.push({
      kind: 'fractured',
      key: SECOND_ROLES[i],
      title: 'Fractured second role',
      ...(fractured
        ? {
            holder: { id: fractured.id, name: fractured.name },
            note: `${fractured.name} carries the Fractured curse.`,
          }
        : {}),
      options: options(second).map((o) =>
        !o.disabled && maskValues.includes(o.value)
          ? {
              ...o,
              disabled: true,
              reason: `${o.label} is a Horror mask: take it off the masks first.`,
            }
          : !o.disabled && others.includes(o.value)
            ? {
                ...o,
                disabled: true,
                reason: `${o.label} is the other Fractured player’s second role.`,
              }
            : o,
      ),
      values: picked ? [picked] : [],
      need: 1,
      done: !!picked,
      chip: picked ? roleName(picked) : 'Not chosen',
      missing: picked
        ? ''
        : fractured
          ? `Choose ${fractured.name}’s second role.`
          : 'Place the Fractured curse on a Villager in the Seats step first.',
      ...(fractured
        ? {}
        : {
            waiting:
              'Place the Fractured curse on a Villager in the Seats step first.',
          }),
    });
  }

  // Which of the two roles the Fractured player has on the first night, once
  // both are known.
  for (const [i, fractured] of holders.entries()) {
    const first = field(FIRST_NIGHTS[i]);
    if (!first) continue;
    const picked = value(first);
    result.push({
      kind: 'firstNight',
      key: FIRST_NIGHTS[i],
      title: 'Fractured role on night 1',
      holder: { id: fractured.id, name: fractured.name },
      note: `${fractured.name} learns this role and uses it on the first night.`,
      options: options(first),
      values: picked ? [picked] : [],
      need: 1,
      done: !!picked,
      chip: picked ? roleName(picked) : 'Not chosen',
      missing: picked ? '' : `Choose ${fractured.name}’s role for night 1.`,
    });
  }

  // The Detective's Sinful Villager, while a Detective is in play.
  const sinful = field('redHerring');
  if (sinful?.required) {
    const picked = value(sinful);
    result.push({
      kind: 'sinful',
      key: 'redHerring',
      title: 'Sinful Villager',
      options: options(sinful),
      values: picked ? [picked] : [],
      need: 1,
      done: !!picked,
      chip: picked ? nameOf(picked) : 'Not chosen',
      missing: picked ? '' : 'Choose an uncursed Villager.',
    });
  }

  // Each Executioner's target, Guardian's ward and Guardian Angel's ward.
  for (const f of save.fields.filter((f) => f.key.startsWith('charge_'))) {
    const holder = players.find((p) => 'charge_' + p.id === f.key);
    if (!holder) continue;
    const [title, kind] = CHARGE_TITLES[holder.role ?? ''] ?? [
      'Target',
      'target',
    ];
    const picked = value(f);
    result.push({
      kind: 'charge',
      key: f.key,
      title,
      holder: { id: holder.id, name: holder.name },
      note: `For ${holder.name}, the ${roleName(holder.role ?? '')}.`,
      options: options(f),
      values: picked ? [picked] : [],
      need: 1,
      done: !!picked,
      chip: picked ? nameOf(picked) : 'Not chosen',
      missing: picked ? '' : `Choose ${holder.name}’s ${kind}.`,
    });
  }

  // The three questions each Oracle is shown on the first night.
  for (const sheet of game.oracleSheets ?? []) {
    const name = nameOf(sheet.player);
    result.push({
      kind: 'questions',
      key: 'questions_' + sheet.player,
      title: 'Oracle’s questions',
      holder: { id: sheet.player, name },
      note: `${name} is shown these three on night 1 and has one answered. Change any of them, then approve them.`,
      options: [],
      values: [],
      need: 1,
      done: sheet.approved,
      chip: sheet.approved ? 'Approved' : 'Not approved',
      missing: sheet.approved ? '' : `Approve ${name}’s three questions.`,
    });
  }
  return result;
}
