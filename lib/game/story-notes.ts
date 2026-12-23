// The words of a recap's story notes: one fixed template per kind, filled
// with the names the recap shows. A note that names a seat the recap does
// not show is left out rather than shown in part.
import { role, type StoryNote } from './types.ts';

const roleName = (id: string) => role(id)?.name ?? id;
const both = (a: string, b: string) => (a === b ? a : `${a} and ${b}`);

/**
 * The note's sentence, or null when the recap does not show every seat it
 * names. `name` gives a seat's name as the recap shows it.
 */
export function noteText(
  note: StoryNote,
  name: (seat: string) => string | undefined,
): string | null {
  const names = new Map(note.seats.map((id) => [id, name(id)]));
  if ([...names.values()].some((n) => !n)) return null;
  const n = (id: string) => names.get(id) ?? name(id) ?? '';
  switch (note.kind) {
    case 'red-herring': {
      const [a, b] = note.asked.map(n);
      const why =
        note.via === 'designated'
          ? 'is the Detective’s Sinful Villager and registers as a Horror to them'
          : 'carries the Sinful curse and registers as a Horror';
      return `Night ${note.night}: ${n(note.detective)} was told Yes about ${both(a, b)}. Neither is a Horror: ${n(note.seat)}, the ${roleName(note.role)}, ${why}.`;
    }
    case 'contradiction': {
      // Only results about the same night are ever compared.
      const { wrong, right } = note;
      const fact = `${n(note.seat)} was the ${roleName(note.role)}`;
      return wrong.recipient === right.recipient
        ? `Night ${note.night}: ${n(right.recipient)}’s two results cannot both be true. Only one matches the deal: ${fact}.`
        : `Night ${note.night}: ${n(wrong.recipient)}’s result and ${n(right.recipient)}’s cannot both be true. ${n(right.recipient)}’s matches the deal: ${fact}.`;
    }
    case 'revelation': {
      const earlier = [...new Set(note.earlier)].map(n);
      const others =
        earlier.length === 1
          ? `${earlier[0]}’s two earlier clues`
          : `${earlier[0]}’s and ${earlier[1]}’s earlier clues`;
      return `Night ${note.night}: ${n(note.recipient)}’s clue, read with ${others}, places the ${roleName(note.role)} on ${n(note.seat)}.`;
    }
  }
}

/** Every note the recap can show in full, as sentences in order. */
export function storyLines(recap: {
  storyNotes?: StoryNote[];
  players: { id: string; name: string }[];
}): string[] {
  const name = (id: string) => recap.players.find((p) => p.id === id)?.name;
  return (recap.storyNotes ?? []).flatMap((note) => {
    const text = noteText(note, name);
    return text ? [text] : [];
  });
}
