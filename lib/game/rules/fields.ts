import {
  CURSES,
  curseDef,
  type Game,
  type Player,
  type Actor,
  type Field,
  type Option,
} from '../types.ts';
import { team } from './shared.ts';
import { hexable } from './curses.ts';
import { DAY } from './identity.ts';
import { fracturedRoles } from './setup.ts';

export const select = (
  key: string,
  label: string,
  options: Option[],
  value = '',
  required = false,
): Field => ({ key, label, type: 'select', options, value, required });
export const none = [{ value: '', label: 'None' }];
// Storyteller notes for an acting player's curse. Both scripts.
// Confirm a Hexer's or Ill Omen's curse and pick the
// second role for Fractured. Only an uncursed Villager is cursed.
export function curseVisitFields(
  g: Game,
  target: Player | null | undefined,
  picked: string,
  who: string,
  villagers: Option[],
  fields: Field[],
  notes: string[],
) {
  fields.push(
    select(
      'curse',
      'Curse',
      none.concat(CURSES.map((k) => ({ value: k.id, label: k.name }))),
      picked,
    ),
    select(
      'fracturedRole',
      'Second role if Fractured (an out-of-play Villager)',
      none.concat(
        villagers.filter((o) => !g.players.some((q) => q.role === o.value)),
      ),
      '',
    ),
  );
  if (picked)
    notes.push(`The ${who} chose ${curseDef(picked)?.name ?? picked}.`);
  if (target)
    notes.push(
      hexable(g, target)
        ? `${target.name} is an uncursed Villager: a healthy ${who}’s curse takes hold.`
        : `${target.name} is ${team(target.role) === 'townsfolk' ? 'already cursed' : 'not a Villager'}: nothing happens.`,
    );
  notes.push(
    `Once per game; blank target to pass. The ${who} is never told whether it worked. A shown curse (Vengeful, Fractured, Amnesiac) is told to its new holder.`,
  );
}
export function curseNotes(p: Player | undefined, notes: string[]) {
  if (p?.curse === 'drunk')
    notes.push(`${p.name} carries the Drunk curse: their ability never works.`);
  if (p?.fracturedTonight && p.fracturedTonight !== p.role)
    notes.push(
      `${p.name} is Fractured and uses the role they were not dealt tonight: it works like fear.`,
    );
  if (p?.curse === 'amnesiac')
    notes.push(
      `${p.name} is Amnesiac: they do not know their role, so send only the raw answer.`,
    );
}
// The Storyteller tells a Fractured player tonight's role. Both scripts.
export function fracturedFields(
  p: Player | undefined,
  fields: Field[],
  notes: string[],
) {
  const options = p
    ? fracturedRoles(p).map((r) => ({
        value: r.id,
        label:
          r.name + (r.id === p.role ? ' (dealt role)' : ' (works like fear)'),
      }))
    : [];
  fields.push(
    select('role', 'Role they have tonight', none.concat(options), '', true),
  );
  notes.push(
    `Tell ${p?.name} which of their two roles they have tonight. They choose after you confirm. On nights they use the role they were not dealt, it works like fear.`,
  );
}
// Owed declarations: the retired Hag and the Vengeful curse share s.hag.
// Both scripts.
export function declarationControls(
  g: Game,
  a: Actor,
  ps: Option[],
  add: (
    action: string,
    title: string,
    description: string,
    fields?: Field[],
    danger?: boolean,
  ) => void,
) {
  const s = g.hms;
  const running = g.phase !== 'lobby' && g.phase !== 'ended';
  if (!running) return;
  const living = (except = '') =>
    ps.filter((o) =>
      g.players.some(
        (q) => q.id === o.value && q.alive && !q.departed && q.id !== except,
      ),
    );
  const hags = g.players.filter(
    (q) =>
      (q.role === 'hag' || q.curse === 'vengeful') && s?.hag && q.id in s.hag,
  );
  // Owed declarations are made by day.
  const byDay = DAY.includes(g.phase);
  if (a.host) {
    const ready = byDay ? hags : [];
    const vengeful = ready.every((q) => q.curse === 'vengeful');
    if (ready.length)
      add(
        'hagDeclare',
        vengeful
          ? 'Record the Vengeful player’s declaration'
          : 'Record the Hag’s declaration',
        vengeful
          ? 'A Good target dies at once. An Evil or Neutral target survives, in public view.'
          : 'The declared player may die tonight if they are Good.',
        [
          select(
            'player',
            vengeful ? 'Vengeful player' : 'Hag',
            ps.filter((o) => ready.some((q) => q.id === o.value)),
            ready[0].id,
            true,
          ),
          select('target', 'Declared player', living(), '', true),
        ],
        true,
      );
    return;
  }
  const me = g.players.find((q) => q.id === a.id);
  if (!me) return;
  if (hags.includes(me) && byDay)
    add(
      'hagDeclare',
      me.curse === 'vengeful'
        ? 'Declare a player (Vengeful)'
        : 'Declare a player to die (Hag)',
      me.curse === 'vengeful'
        ? 'You are Vengeful and must declare a player. Your declaration is public. If they are Good, they die at once; if not, they survive and everyone sees it.'
        : 'Your declaration is public. If they are Good, they may die tonight.',
      [select('target', 'Player', living(me.id), '', true)],
      true,
    );
}
