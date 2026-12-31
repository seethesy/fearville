// A player's private notes: the guess wording every screen shows and the
// server's check of a saved notebook. Notes are the player's own: they never
// change the game and are never checked against what really happened.
import { role } from './types/roles.ts';
import { rolesWith } from './types/setup.ts';
import type { Notebook, NoteMarks } from './types/state.ts';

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

/** The marks a player can put on someone, in the order they show. */
export const MARKS = [
  { kind: 'cursed', label: 'Cursed' },
  { kind: 'feared', label: 'Feared' },
] as const;
export type MarkKind = (typeof MARKS)[number]['kind'];

/** "N1, N2": the nights of a mark, shortest form. */
export const shortNights = (nights: readonly number[]) =>
  nights.map((n) => `N${n}`).join(', ');

/** "Cursed on night 1", "Feared on nights 1 and 2". */
export function markName(label: string, nights: readonly number[]) {
  if (nights.length === 1) return `${label} on night ${nights[0]}`;
  return `${label} on nights ${nights.slice(0, -1).join(', ')} and ${nights.at(-1)}`;
}

/** Each mark with nights, in display order. */
export function marksOf(marks: NoteMarks | undefined) {
  return MARKS.map((m) => ({ ...m, nights: marks?.[m.kind] ?? [] })).filter(
    (m) => m.nights.length > 0,
  );
}

/** The marks with `night` added to or taken from `kind`; empty marks drop. */
export function toggleMark(
  marks: NoteMarks | undefined,
  kind: MarkKind,
  night: number,
): NoteMarks | undefined {
  const nights = marks?.[kind] ?? [];
  const next = nights.includes(night)
    ? nights.filter((n) => n !== night)
    : [...nights, night].sort((a, b) => a - b);
  const out: NoteMarks = { ...marks, [kind]: next };
  if (!next.length) delete out[kind];
  return Object.keys(out).length ? out : undefined;
}

/** Longest free-text notes, a note about one player, and a whole notebook. */
export const NOTES_TEXT_LIMIT = 12000;
export const PLAYER_NOTE_LIMIT = 280;
export const NOTEBOOK_LIMIT = 16000;

/** The size a notebook counts against `NOTEBOOK_LIMIT`. */
export const notebookSize = (book: Notebook) => JSON.stringify(book).length;

/** Whether an edit can be kept: the notebook stays within its limit, or the
 * edit makes an over-full notebook no larger. Text and player notes share
 * the one limit. */
export function editFits(before: Notebook, after: Notebook) {
  const size = notebookSize(after);
  return size <= NOTEBOOK_LIMIT || size <= notebookSize(before);
}

/** An empty notebook: every role possible, no guesses, no notes. */
export const emptyNotebook = (): Notebook => ({
  roles: {},
  players: {},
  text: '',
});

/** What a notebook's marks may name: the players at that table and the
 * nights played so far. */
export type NotebookScope = { players: readonly string[]; nights: number };

/**
 * Why a notebook can't be saved, or null when it can. Older notebooks (no
 * player notes or marks) pass unchanged. A mark must name a player at the
 * table and nights from 1 to the last night played.
 */
export function notebookProblem(
  book: unknown,
  scope: NotebookScope,
): string | null {
  const b = book as Notebook | null;
  if (!b || typeof b !== 'object' || typeof b.text !== 'string')
    return 'Invalid notebook.';
  if (b.text.length > NOTES_TEXT_LIMIT || notebookSize(b) > NOTEBOOK_LIMIT)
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
  for (const [id, v] of Object.entries(b.players)) {
    if (v.marks === undefined) continue;
    const marks = v.marks as Record<string, unknown>;
    if (!marks || typeof marks !== 'object') return 'Invalid player notes.';
    if (!scope.players.includes(id)) return 'That player is not at this table.';
    for (const [kind, nights] of Object.entries(marks)) {
      if (!MARKS.some((m) => m.kind === kind) || !Array.isArray(nights))
        return 'Invalid player notes.';
      if (
        new Set(nights).size !== nights.length ||
        !nights.every((n) => Number.isInteger(n) && n >= 1 && n <= scope.nights)
      )
        return 'That night has not happened yet.';
    }
  }
  return null;
}

/** The latest night any mark in the notebook names (0 when none does). A
 * finished game's notebook may keep naming it. */
export function lastMarkedNight(book: Notebook | undefined) {
  return Math.max(
    0,
    ...Object.values(book?.players ?? {}).flatMap((p) =>
      MARKS.flatMap((m) => p.marks?.[m.kind] ?? []),
    ),
  );
}

/**
 * The roles a guess may name: the script's roles, and the table's `former`
 * ones, less those ruled out, with the current guess kept so it shows as
 * chosen; and how many were left out.
 */
export function guessableRoles(
  script: string,
  notes: Pick<Notebook, 'roles'>,
  current: string,
  former: readonly string[] = [],
) {
  const roles = rolesWith(script, [
    ...former,
    ...Object.keys(notes.roles),
    current,
  ]);
  const listed = roles.filter(
    (r) => notes.roles[r.id] !== 0 || r.id === current,
  );
  return { listed, hidden: roles.length - listed.length };
}
