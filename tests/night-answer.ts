// Settles an information task's answer the way a Storyteller does on their
// page: a player whose ability fails must be told something, so tests that
// are about another rule send the true answer in so many words.
import type { Command, Field, Game } from '../lib/game/types.ts';
import { answerText, seatsKey } from '../lib/game/night-answers.ts';
import { view, type GameView } from '../lib/game/view.ts';

type HostView = {
  nightConfirmation: GameView['nightConfirmation'];
  players: { id: string; seat: number }[];
  controls: { action: string; fields: Field[] }[];
};

/** `c` with the true answer filled in where the Storyteller must settle one. */
export function settledIn<T extends Record<string, unknown>>(
  state: HostView,
  c: T,
): T {
  const a = state.nightConfirmation?.answer;
  if (!a || c.pass === true) return c;
  if (a.when && c[a.when.field] !== a.when.value) return c;
  const seats = ['target', 'target2']
    .map((k) => state.players.find((p) => p.id === c[k])?.seat)
    .filter((s) => s !== undefined);
  if (!a.fails && !seats.some((s) => a.fearedAt.includes(s))) return c;
  if (a.kind !== 'fields') {
    const truth = a.truths[seatsKey(seats)] ?? a.truths[''];
    return c.info || !truth ? c : { ...c, info: answerText(a, truth) };
  }
  // The picks are the answer: the first choices that are still free.
  const out: Record<string, unknown> = { ...c };
  const fields = state.controls.find((x) => x.action === 'night')!.fields;
  for (const key of a.fields)
    out[key] ||= fields
      .find((f) => f.key === key)
      ?.options?.find(
        (o) => o.value && !a.fields.some((k) => out[k] === o.value),
      )?.value;
  return out as T;
}

export const settled = <T extends Record<string, unknown>>(
  g: Game,
  c: T,
  now: number,
) => settledIn(view(g, { id: 'host', host: true }, 1, now), c) as T & Command;
