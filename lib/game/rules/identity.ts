import { rulesFor } from '../engine/script.ts';
import {
  role,
  HOF_ROLES,
  type Game,
  type Player,
  type Command,
} from '../types.ts';
import { requireThat, alignment, healthy } from '../engine/shared.ts';
export const roleName = (id: string) => role(id)?.name ?? id;
export const isHofRole = (id: string | undefined) =>
  !!id && HOF_ROLES.some((r) => r.id === id);
// A role of this table's script family: every Horrors role (Standard and
// Plus), or every Divine Celestials role. Retired roles are not.
export const isScriptRole = (g: Game, id: string | undefined) =>
  !!id && rulesFor(g).roles.some((r) => r.id === id);
/** Whether a working Black Hole chose this Villager. It is no curse of the
 * Storyteller's: a cursed Villager can be chosen too, and it ends and comes
 * back with the Black Hole. */
export const sinfulByBlackHole = (g: Game, p: Player) =>
  role(p.role)?.team === 'townsfolk' &&
  !!g.hms?.blackHoles?.some(
    ({ player, targets }) =>
      targets.includes(p.id) &&
      g.players.some(
        (q) =>
          q.id === player &&
          q.role === 'blackhole' &&
          q.alive &&
          !q.departed &&
          healthy(q),
      ),
  );
// Sinful: a Villager with the Sinful curse, the Detective's Sinful Villager
// (g.redHerring) or one a Black Hole chose, registers as Evil to every
// alignment check. Team and win condition do not change.
export const isSinful = (g: Game, p: Player) =>
  p.curse === 'sinful' ||
  (!!g.redHerring && p.id === g.redHerring) ||
  sinfulByBlackHole(g, p);
export const checkedAlignment = (g: Game, p: Player) =>
  isSinful(g, p) ? 'evil' : alignment(p);
/**
 * Whether the Storyteller decides, each time it is asked, if a Horror is one of
 * these players. The Sinful curse shows an ability a Haunt or a Horror,
 * whichever the Storyteller says. A real Horror settles it, and so does the
 * Detective's Sinful Villager, a setup pick that always counts as a Horror.
 */
export const sinfulDecides = (g: Game, asked: readonly Player[]) =>
  asked.some((p) => p.curse === 'sinful') &&
  !asked.some(
    (p) =>
      role(p.role)?.team === 'demon' ||
      (!!g.redHerring && p.id === g.redHerring),
  );
// A Detective is in play when dealt or as a Fractured player's second role.
export const detectiveInPlay = (g: Game) =>
  g.players.some(
    (p) =>
      p.role === 'detective' ||
      (p.curse === 'fractured' && p.fractured === 'detective'),
  );
export const isAmnesiac = (p: Player | undefined) => p?.curse === 'amnesiac';
// The curse a player carries, counting the Detective's Sinful Villager as
// Sinful (the Exorcist can break it and the Voodoo Doctor can't curse them).
export const curseOf = (g: Game, p: Player) =>
  p.curse ??
  (g.redHerring && p.id === g.redHerring ? ('sinful' as const) : undefined);
/** The role picked for a Fractured player's next night, '' while none is. */
export const nextRole = (p: Player) =>
  p.curse === 'fractured' &&
  p.fractured &&
  [p.role, p.fractured].includes(p.fracturedNext ?? '')
    ? p.fracturedNext!
    : '';
export const DAY = [
  'discovery',
  'discussion',
  'nomination',
  'defense',
  'voting',
  'dayReview',
];
export const isDay = (g: Game) => DAY.includes(g.phase);
// Roles whose player the Storyteller picks at setup: the
// Executioner's target, the Guardian's ward and the Guardian Angel's ward
// (Divine Celestials). The Guardian Angel's ward is a Villager.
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
