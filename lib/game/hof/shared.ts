// Horrors of Fearville rules. Divine
// Celestials and Horrors of Fearville share the queued engine in hms.ts,
// which calls in here for everything specific to this script.
//
// Key terms (see lib/game/glossary.ts):
//   Fear  — the ability malfunctions, like poison. Basilisk fear lasts that
//           night; Banshee and Monster fear is carried to a later night
//           (Player.fearNight) and applied when it begins.
//   Visit — every ability that chooses a player visits them. Visits are kept
//           for the whole game (Mortician). A Wraith may stay hidden.
//   Save  — a saved player cannot die that night, whatever kills them.
//
// Order of operations for a death (see resolveDeath in hms.ts):
//   1. Prevention: an impaired killer, the Doctor's save (night only), or a
//      condition such as the Hag's "if they are Good".
//   2. The Guardian dies in place of their ward (once per death).
//   3. Death, then triggers: Executioner, Banshee, Hag, Hunter, Monster.
import {
  role,
  HMS_ROLES,
  HOF_ROLES,
  HOF_OTHER,
  isCelestialsScript,
  type Game,
  type Player,
  type Command,
} from '../types.ts';
import { requireThat, alignment } from '../engine.ts';
import { hms, actsAs } from '../hms.ts';
// Standard and Plus are both Horrors of Fearville (FEAR-35).
export const isHof = (g: Game) =>
  g.script === 'horrors' || g.script === 'horrorsPlus';
export const roleName = (id: string) => role(id)?.name ?? id;
export const isHofRole = (id: string | undefined) =>
  !!id && HOF_ROLES.some((r) => r.id === id);
// A role of this table's script family: every Horrors role (Standard and
// Plus), or every Divine Celestials role. Retired roles are not.
export const isScriptRole = (g: Game, id: string | undefined) =>
  isCelestialsScript(g.script)
    ? !!id && HMS_ROLES.some((r) => r.id === id)
    : isHofRole(id);
// Sinful (FEAR-33): a Villager with the Sinful curse, or the Detective's
// Sinful Villager (g.redHerring), registers as Evil to every alignment check
// and as a Horror to the Detective. Team and win condition do not change.
export const isSinful = (g: Game, p: Player) =>
  p.curse === 'sinful' || (!!g.redHerring && p.id === g.redHerring);
export const checkedAlignment = (g: Game, p: Player) =>
  isSinful(g, p) ? 'evil' : alignment(p);
// A Detective is in play when dealt or as a Fractured player's second role.
export const detectiveInPlay = (g: Game) =>
  g.players.some(
    (p) =>
      p.role === 'detective' ||
      (p.curse === 'fractured' && p.fractured === 'detective'),
  );
export const isAmnesiac = (p: Player | undefined) => p?.curse === 'amnesiac';
// The curse a player carries, counting the Detective's Sinful Villager as
// Sinful (FEAR-43: the Exorcist can lift it and the Hexer can't curse them).
export const curseOf = (g: Game, p: Player) =>
  p.curse ??
  (g.redHerring && p.id === g.redHerring ? ('sinful' as const) : undefined);
export const DAY = [
  'discovery',
  'discussion',
  'nomination',
  'defense',
  'voting',
  'dayReview',
];
export const isDay = (g: Game) => DAY.includes(g.phase);
// Roles whose player the Storyteller picks at setup (FEAR-34): the
// Executioner's target, the Guardian's ward and the Guardian Angel's ward
// (Divine Celestials, FEAR-92). The Guardian Angel's ward is a Villager.
export const CHARGED = ['executioner', 'guardian', 'guardianangel'];
export const chargeName = (r: string) =>
  r === 'executioner'
    ? 'Executioner target'
    : r === 'guardian'
      ? 'Guardian ward'
      : 'Guardian Angel ward';
export const running = (g: Game) => g.phase !== 'lobby' && g.phase !== 'ended';
export function clean(x: unknown, max = 500) {
  return (typeof x === 'string' || typeof x === 'number' ? String(x) : '')
    .trim()
    .slice(0, max);
}
export function enforce(condition: unknown, text: string, c: Command) {
  requireThat(
    condition || !!c.override,
    text + ' Use a Storyteller override if needed.',
  );
}
// Small deterministic hash, so suggestions and scrambled glimpses stay the
// same across refreshes.
export function hash(text: string) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}
export function pick<T>(items: T[], salt: string): T | undefined {
  return items.length ? items[hash(salt) % items.length] : undefined;
}
// ---------------------------------------------------------------- Medium

// Day abilities (FEAR-41). A woken player may use them the day after the
// Medium visits: the Vigilante's declaration and the Magistrate's pardon
// (FEAR-42).
export const HOF_DAY_ABILITIES = ['vigilante', 'magistrate'];
// Once-per-game abilities that p.used marks as spent. A woken player may use
// an unused one (which spends it), never a spent one.
export const HOF_ONCE = ['vigilante', 'magistrate', 'exorcist', 'hexer'];
// Abilities the Medium can wake: every night ability with a slot after the
// first night, and the day abilities. Starting abilities (night 1 only) and
// on-death abilities (Hunter, Banshee) do nothing.
export const wakeable = (r: string) =>
  HOF_OTHER.includes(r) || HOF_DAY_ABILITIES.includes(r);
// A dead player the Medium woke can use their ability as if alive from the
// Medium's slot until the end of the next day (FEAR-41). They stay dead in
// every other way: no living vote, can't be nominated, never counted alive
// for wins. Use this beside p.alive wherever an ability checks it.
export function isWoken(g: Game, p: Player) {
  const w = g.hms?.woken;
  return (
    isHof(g) &&
    !!w &&
    w.target === p.id &&
    w.night === g.night &&
    !p.alive &&
    !p.departed
  );
}
// True when waking this player gives them an ability to use: a wakeable
// role (either role of a Fractured player) whose once-per-game use is not
// spent.
export function wakesAbility(p: Player) {
  const ids =
    p.curse === 'fractured' && p.fractured
      ? [p.role, p.fractured]
      : [actsAs(p)];
  return ids.some((r) => wakeable(r) && !(HOF_ONCE.includes(r) && p.used));
}
// ---------------------------------------------------------------- tasks

export function canAct(g: Game, p: Player, r: string) {
  if (!p.alive && !(isWoken(g, p) && wakeable(r))) return false;
  if (r === 'mortician' || r === 'hofmedium')
    return hms(g).nightStartDead.length > 0;
  if (r === 'psychic') return g.players.some((q) => q.id !== p.id && q.alive);
  // Once-per-game night abilities (FEAR-43); the Night Rite reward resets
  // p.used.
  if (r === 'exorcist' || r === 'hexer') return !p.used;
  return true;
}
