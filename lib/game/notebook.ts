// A player's private notes: the guess wording every screen shows and the
// server's check of a saved notebook. Notes are the player's own: they never
// change the game and are never checked against what really happened.
import { role } from './types/roles.ts';
import { scriptRoles } from './types/setup.ts';
import type { Notebook } from './types/state.ts';

/** How sure a guess is. The stored values stay `confirmed` and `suspected`. */
export type Confidence = '' | 'confirmed' | 'suspected';
export const CONFIDENCES: readonly Confidence[] = [
  '',
  'confirmed',
  'suspected',
];

/** "Confirmed", "Maybe", or '' for a guess with no confidence. */
export function confidenceLabel(confidence: string) {
  return confidence === 'confirmed'
    ? 'Confirmed'
    : confidence === 'suspected'
      ? 'Maybe'
      : '';
}

/** Longest free-text notes, a note about one player, and a whole notebook. */
export const NOTES_TEXT_LIMIT = 12000;
export const PLAYER_NOTE_LIMIT = 280;
export const NOTEBOOK_LIMIT = 16000;

/** An empty notebook: every role possible, no guesses, no notes. */
export const emptyNotebook = (): Notebook => ({
  roles: {},
  players: {},
  text: '',
});

/**
 * Why a notebook can't be saved, or null when it can. Older notebooks (no
 * player notes) pass unchanged.
 */
export function notebookProblem(book: unknown): string | null {
  const b = book as Notebook | null;
  if (!b || typeof b !== 'object' || typeof b.text !== 'string')
    return 'Invalid notebook.';
  if (
    b.text.length > NOTES_TEXT_LIMIT ||
    JSON.stringify(b).length > NOTEBOOK_LIMIT
  )
    return 'Notes are too long.';
  if (
    !b.roles ||
    typeof b.roles !== 'object' ||
    !b.players ||
    typeof b.players !== 'object'
  )
    return 'Invalid notebook.';
  if (
    !Object.entries(b.roles).every(
      ([id, v]) => role(id) && [0, 1, 2].includes(v),
    )
  )
    return 'Invalid role notes.';
  const entries = Object.values(b.players);
  if (
    !entries.every(
      (v) =>
        v &&
        typeof v.role === 'string' &&
        typeof v.confidence === 'string' &&
        CONFIDENCES.includes(v.confidence as Confidence) &&
        (!v.role || role(v.role)) &&
        (v.note === undefined ||
          (typeof v.note === 'string' && v.note.length <= PLAYER_NOTE_LIMIT)),
    )
  )
    return 'Invalid player notes.';
  return null;
}

/**
 * The roles a guess may name: the script's roles less those ruled out, with
 * the current guess kept so it shows as chosen; and how many were left out.
 */
export function guessableRoles(
  script: string,
  notes: Pick<Notebook, 'roles'>,
  current: string,
) {
  const roles = scriptRoles(script);
  const listed = roles.filter(
    (r) => notes.roles[r.id] !== 0 || r.id === current,
  );
  return { listed, hidden: roles.length - listed.length };
}
