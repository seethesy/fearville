// The story notes of a finished game the server ran, built once from the
// results it delivered and the threads they opened, before that state is
// dropped. A note needs every result it rests on to have been delivered by
// an applied step (its provenance) and never withdrawn, and every seat it
// names to be still at the table. Nothing here reads chat, notes, names or
// scores, and no note says what anyone believed.
import type { Game, StoryNote } from '../types.ts';
import type { StoredFact } from './facts.ts';
import { bookFor, THREAD_SETTINGS, type ThreadSettings } from './threads.ts';

/** Notes kept at most, earliest first. */
export const NOTE_LIMIT = 6;

const sorted = (ids: readonly string[]) =>
  [...new Set(ids)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

export function storyNotes(
  g: Game,
  facts: readonly StoredFact[],
  settings: ThreadSettings = THREAD_SETTINGS,
): StoryNote[] {
  const kept = facts.filter((f) => f.receipt && f.corrected === undefined);
  const byId = new Map(kept.map((f) => [f.id, f]));
  const present = new Set(
    g.players.filter((p) => !p.departed).map((p) => p.id),
  );
  const notes: StoryNote[] = [];
  for (const t of bookFor(g, kept, settings).threads) {
    const sources = t.sources.map((id) => byId.get(id));
    if (sources.some((f) => !f)) continue;
    const [a, b] = sources as StoredFact[];
    let note: StoryNote | null = null;
    if (
      t.kind === 'red-herring' &&
      a.ability === 'detective' &&
      a.answer === 'Yes' &&
      (t.cause === 'designated' || t.cause === 'curse')
    )
      note = {
        kind: 'red-herring',
        night: a.night,
        seats: sorted([a.recipient, ...a.seats]),
        detective: a.recipient,
        asked: [...a.seats],
        seat: t.subject.seat,
        role: t.subject.role,
        via: t.cause,
      };
    else if (t.kind === 'contradiction' && b) {
      const wrong = [a, b].find((f) => !f.sound);
      const right = [a, b].find((f) => f.sound);
      if (wrong && right && t.subject.role)
        note = {
          kind: 'contradiction',
          night: Math.max(a.night, b.night),
          seats: sorted([wrong.recipient, right.recipient, t.subject.seat]),
          wrong: { recipient: wrong.recipient, night: wrong.night },
          right: { recipient: right.recipient, night: right.night },
          seat: t.subject.seat,
          role: t.subject.role,
        };
    } else if (t.kind === 'revelation' && b) {
      const by = byId.get(t.offered[0]?.fact ?? '');
      if (by)
        note = {
          kind: 'revelation',
          night: by.night,
          seats: sorted([
            by.recipient,
            a.recipient,
            b.recipient,
            t.subject.seat,
          ]),
          recipient: by.recipient,
          earlier: [a.recipient, b.recipient],
          seat: t.subject.seat,
          role: t.subject.role,
        };
    }
    if (note && note.seats.every((id) => present.has(id))) notes.push(note);
  }
  return notes.sort((x, y) => x.night - y.night).slice(0, NOTE_LIMIT);
}
