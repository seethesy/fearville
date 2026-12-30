// What a player's sheet in the Seats tab asks and says, worked out from the
// seat's own form (its `edit` control) and what the Storyteller has set in
// it so far. No React here.
import { role, type Control, type Field } from '../../../lib/game/types.ts';
import type { GameView } from '../../../lib/game/view.ts';
import { vigilNames } from '../../../lib/rite/types.ts';
import type { Values } from './fields.tsx';
import { controlValues } from './pending.ts';

type Player = GameView['players'][number];

/** The form of one player, whom its first field names. */
export const seatControl = (game: Pick<GameView, 'controls'>, player: string) =>
  game.controls.find(
    (c) => c.action === 'edit' && c.fields[0]?.value === player,
  );

/** The states with a switch each. `off`: the form holds the opposite. */
const STATES: { key: string; label: string; off?: true }[] = [
  { key: 'feared', label: 'Feared' },
  { key: 'poisoned', label: 'Feared' },
  { key: 'protected', label: 'Protected' },
  { key: 'drunk', label: 'Drunk' },
  { key: 'marked', label: 'Marked' },
  { key: 'used', label: 'Ability used' },
  { key: 'ghost', label: 'Last vote used', off: true },
];

export function seatStates(control: Control, values: Values) {
  return STATES.filter((s) => control.fields.some((f) => f.key === s.key)).map(
    (s) => ({ ...s, on: s.off ? !values[s.key] : !!values[s.key] }),
  );
}

const villager = (id?: Values[string]) =>
  role(String(id ?? ''))?.team === 'townsfolk';

/** What each further pick is called, and when the character has it. */
const PICKS: {
  key: string;
  label: (v: Values) => string;
  when: (v: Values) => boolean;
  /** Said while it is empty; without it the pick may stay so. */
  missing?: string;
}[] = [
  {
    key: 'shown',
    label: () => 'The Villager they believe they are',
    when: (v) => v.role === 'drunk',
    missing: 'Choose the Villager the Drunk believes they are.',
  },
  {
    key: 'acts',
    label: () => 'Hidden Villager',
    when: (v) => v.role === 'lostsoul',
  },
  {
    key: 'charge',
    label: (v) => (v.role === 'executioner' ? 'Target' : 'Ward'),
    when: (v) => v.role === 'executioner' || v.role === 'guardian',
  },
  {
    key: 'fractured',
    label: () => 'Second role',
    when: (v) => v.curse === 'fractured',
    missing: 'Choose the second role of a Fractured player.',
  },
];

/** The picks this character and curse need, as fields to draw. */
export function seatPicks(control: Control, values: Values): Field[] {
  return PICKS.flatMap((pick) => {
    const field = control.fields.find((f) => f.key === pick.key);
    return field && pick.when(values)
      ? [{ ...field, label: pick.label(values) }]
      : [];
  });
}

/** What still has to be chosen before the sheet can be saved, or ''. */
export function seatMissing(control: Control, values: Values) {
  if (!String(values.name ?? '').trim()) return 'Enter a name.';
  return (
    PICKS.find(
      (pick) =>
        pick.missing &&
        control.fields.some((f) => f.key === pick.key) &&
        pick.when(values) &&
        !values[pick.key],
    )?.missing ?? ''
  );
}

/** One value changed, with what no longer fits it taken out: only a Villager
 * carries a curse, and only a Fractured player has a second role. */
export function changeSeat(
  values: Values,
  key: string,
  value: Values[string],
): Values {
  const next = { ...values, [key]: value };
  if (key === 'role' && 'curse' in next && !villager(value)) next.curse = '';
  if ('fractured' in next) {
    if (next.curse !== 'fractured' || next.fractured === next.role)
      next.fractured = '';
  }
  return next;
}

export const seatChanged = (control: Control, values: Values) =>
  Object.entries(controlValues(control)).some(([k, v]) => values[k] !== v);

/** The character the player reads on their own card. */
function cardOf(v: Values) {
  const shown = String(v.shown ?? '');
  if (v.role === 'lostsoul') return shown || 'lostsoul';
  return villager(shown) ? shown : String(v.role ?? '');
}

/**
 * The question before a role or a life is changed by hand: what changes, and
 * whether the player hears of it. Null when neither does.
 */
export function seatQuestion(control: Control, values: Values, name: string) {
  const was = controlValues(control);
  const recast = values.role !== was.role;
  const life = values.alive !== was.alive;
  if (!recast && !life) return null;
  const told = cardOf(values) !== cardOf(was) && values.curse !== 'amnesiac';
  const lines = [
    recast &&
      `${name} becomes the ${role(String(values.role))?.name}${was.role ? ` instead of the ${role(String(was.role))?.name}` : ''}. ${told ? 'They get a message and a new card.' : 'They are not told.'}`,
    life && `${name} ${values.alive ? 'is alive again' : 'is dead'}.`,
    'Nothing else in the game follows from it.',
  ];
  return {
    title:
      recast && life
        ? 'Save these changes?'
        : recast
          ? `Change ${name}’s role?`
          : values.alive
            ? `Bring ${name} back to life?`
            : `Mark ${name} as dead?`,
    text: lines.filter(Boolean).join(' '),
  };
}

// What a switch or a pick in the sheet already shows.
const SHOWN_IN_FORM =
  /^(Feared|Protected|Drunk|Marked|Ability used|Dead vote |Extra life|\d+ extra lives|Target: |Ward: |Acts as )/;

/** What the game itself tracks for them and no control here changes. */
export const seatNotices = (player: Player) =>
  (player.statuses ?? [])
    .filter((s) => !s.curse && !SHOWN_IN_FORM.test(s.label))
    .map((s) => s.label);

/** What they last declared to the whole table, with its day. */
export function declaredLine({ declared }: Player) {
  if (!declared) return '';
  const { what, target } = declared;
  const said =
    what === 'kill'
      ? `a kill on ${target}`
      : what === 'pardon'
        ? `a pardon for ${target}`
        : what === 'shield'
          ? `a shield on ${target}`
          : what === 'supernova'
            ? `a supernova with ${target}`
            : what === 'roles'
              ? 'three roles'
              : `${target}`;
  return `Day ${declared.day}: declared ${said}.`;
}

/** Each player's vigil by name, '' where there is none: the running vigils
 * once the Night Rite opens, the planned ones before. Null with it off. */
export function vigilFinder(game: Pick<GameView, 'rite'>, short = false) {
  const rite = game.rite?.host && game.rite.enabled ? game.rite : null;
  if (!rite) return null;
  const vigils = rite.squads.length ? rite.squads : rite.plans;
  const names = vigilNames(vigils, short);
  return (id: string) =>
    names[vigils.findIndex((v) => v.members.includes(id))] ?? '';
}

export const SEAT_FILTERS = [
  { id: 'all', label: 'All', has: () => true },
  { id: 'alive', label: 'Alive', has: (p: Player) => p.alive },
  { id: 'dead', label: 'Dead', has: (p: Player) => !p.alive },
  {
    id: 'status',
    label: 'Status',
    spoken: 'With a status',
    has: (p: Player) => !!p.statuses?.length,
  },
] as const;
export type SeatFilter = (typeof SEAT_FILTERS)[number]['id'];
