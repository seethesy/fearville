import type { Game, NightHold, Player } from '../types.ts';
// What the night's tasks tell the players and change on their character cards
// waits here until the last task is finished, and then reaches everybody at
// once. The time between two tasks would otherwise show who waits on whom,
// and which answers the Storyteller had to think about.

/** What a player's own card shows of a curse. */
const face = ({ curse, fractured }: Player) => ({ curse, fractured });

/**
 * Runs a step of the night and holds back what it tells the players. The game
 * itself moves on at once: only the players' views wait.
 */
export function holdResults<T>(g: Game, step: () => T): T {
  const sent = new Set(g.messages.map((m) => m.id));
  const told = structuredClone(g.startTold ?? {});
  const faces = new Map(g.players.map((p) => [p.id, face(p)]));
  const result = step();
  const fresh = g.messages.filter((m) => !sent.has(m.id));
  const changed = g.players.filter((p) => {
    const before = faces.get(p.id);
    return (
      before && (before.curse !== p.curse || before.fractured !== p.fractured)
    );
  });
  const retold = JSON.stringify(told) !== JSON.stringify(g.startTold ?? {});
  if (!fresh.length && !changed.length && !retold) return result;
  const hold: NightHold = (g.nightHold ??= { messages: [], faces: {} });
  g.messages = g.messages.filter((m) => sent.has(m.id));
  hold.messages.push(...fresh);
  // The first change counts: until the release the card stays as it was.
  for (const p of changed) hold.faces[p.id] ??= faces.get(p.id)!;
  if (retold) hold.told ??= told;
  return result;
}

/** Gives every player what the night held back, all at the same time. */
export function releaseResults(g: Game, now: number) {
  const hold = g.nightHold;
  if (!hold) return false;
  delete g.nightHold;
  // A step taken back after the results went out may hold some of them again.
  const known = new Set(g.messages.map((m) => m.id));
  for (const m of hold.messages)
    if (!known.has(m.id)) g.messages.push({ ...m, at: now });
  return true;
}

/** The player as their own card still shows them. */
export function shownFace(g: Game, p: Player): Player {
  const before = g.nightHold?.faces[p.id];
  return before
    ? { ...p, curse: undefined, fractured: undefined, ...before }
    : p;
}
/** What the first night has told this player so far. */
export const shownTold = (g: Game, id: string) =>
  ((g.nightHold?.told ?? g.startTold)?.[id] ?? []).map((t) => t.text);
