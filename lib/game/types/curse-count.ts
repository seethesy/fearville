// How many Villagers start a game cursed, and which curses they may carry.
// The table has a number of its own; a Celestial in the game adds two more,
// which are never Drunk. Pure, for the setup checks, the setup screens and
// Randomize.
import { CURSES } from './roles.ts';

/** The curses a Celestial in the game adds to the table's own number. */
export const CELESTIAL_CURSES = 2;

/** The curses to place with these roles: never more than there are Villagers. */
export const cursesWith = (
  own: number,
  roles: readonly (string | undefined)[],
  villagers: number,
) =>
  Math.min(
    own + (roles.includes('celestial') ? CELESTIAL_CURSES : 0),
    villagers,
  );

/** The curses this table may use: Drunk only among the table's own. */
const choices = (own: number) =>
  CURSES.map((k) => k.id as string).filter((id) => own > 0 || id !== 'drunk');

/** How many curses have to be used twice, when a table needs more than there are. */
export const curseRepeats = (own: number, total: number) =>
  Math.max(0, total - choices(own).length);
/** How many of these curses repeat another. */
export const repeatsIn = (curses: readonly string[]) =>
  curses.length - new Set(curses).size;

/** Whether this curse can be used once more beside these. */
export function mayRepeat(
  id: string,
  curses: readonly string[],
  own: number,
  total: number,
) {
  return (
    id !== 'drunk' &&
    curses.filter((k) => k === id).length === 1 &&
    curses.length < total &&
    choices(own).every((k) => curses.includes(k))
  );
}

/** What is wrong with these curses beside their number, or ''. */
export function curseSetIssue(
  curses: readonly string[],
  own: number,
  total: number,
) {
  if (!own && curses.includes('drunk') && total)
    return `The ${CELESTIAL_CURSES} curses a Celestial adds are never Drunk.`;
  const allowed = curseRepeats(own, total);
  const count = (id: string) => curses.filter((k) => k === id).length;
  if (
    repeatsIn(curses) <= allowed &&
    count('drunk') < 2 &&
    curses.every((id) => count(id) < 3)
  )
    return '';
  return allowed
    ? `Only ${allowed === 1 ? 'one curse' : `${allowed} curses`} can be used twice, and never Drunk.`
    : 'Each curse can be placed only once.';
}

/**
 * The first `total` curses in this order: each once while that is enough, and
 * then some a second time, but none of those in `single`.
 */
export function takeCurses(
  order: readonly string[],
  own: number,
  total: number,
  single: readonly string[] = [],
) {
  const once = order.filter((id) => choices(own).includes(id));
  const twice = once.filter((id) => id !== 'drunk' && !single.includes(id));
  return [...once, ...twice].slice(0, total);
}

/** The setup form's key for who carries a curse: one used twice has two. */
export const curseKey = (id: string, copy = 0) =>
  `curse_${id}${copy ? '_2' : ''}`;
/** Every curse pick of the setup form, in the order of the curses. */
export const CURSE_PICKS = CURSES.flatMap((k) =>
  (k.id === 'drunk' ? [0] : [0, 1]).map((copy) => ({
    key: curseKey(k.id, copy),
    copy,
    curse: k,
  })),
);
/** The form keys of these curses, each copy with its own. */
export const curseKeys = (curses: readonly string[]) =>
  curses.map((id, i) => curseKey(id, curses.slice(0, i).includes(id) ? 1 : 0));
/** The form keys of each Fractured player's second role, and of which of their
 * two roles they have on the first night. */
export const SECOND_ROLES = ['fracturedRole', 'fracturedRole_2'];
export const FIRST_NIGHTS = ['fracturedNext', 'fracturedNext_2'];
/** Who carries this curse, in seat order: the form's first and second. */
export const curseHolders = <P extends { seat: number; curse?: string | null }>(
  players: readonly P[],
  id: string,
) => players.filter((p) => p.curse === id).sort((a, b) => a.seat - b.seat);
