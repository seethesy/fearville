// Isis brings the first three players to die back to life, and holds their
// lives in her own: when she dies they all die too. Each of them returns at
// the dawn after their death, and nobody but her and the Storyteller is told
// why.
import {
  healthy,
  log,
  nameOf,
  person,
  requireThat,
  tell,
} from '../engine/shared.ts';
import type { DawnChoices } from '../dawn-plan.ts';
import { messageCard, playersPart } from '../message-card.ts';
import { enqueueDeath, pendingDeath } from '../rules/night.ts';
import { clean, hms, team } from '../rules/shared.ts';
import { select } from '../rules/fields.ts';
import { winTraveler } from '../rules/traveler-wins.ts';
import {
  uuid,
  type Command,
  type DeathItem,
  type Field,
  type Game,
  type Player,
} from '../types.ts';

/** How many players she brings back in a game. */
export const ISIS_LIVES = 3;

const living = (p: Player | undefined): p is Player =>
  !!p?.alive && !p.departed;
const isises = (g: Game) =>
  g.players.filter((p) => p.role === 'isis' && living(p));
const waiting = (g: Game, p: Player) => g.hms?.isis?.[p.id] ?? [];
/** Everyone she has brought back, dead again or not. */
export const broughtBack = (g: Game, id: string) => [
  ...new Set(
    (g.hms?.revived ?? []).filter((r) => r.by === id).map((r) => r.player),
  ),
];

/**
 * Who she brings back at the next dawn, in the order they died. When more
 * players died at the same time than she has lives left, `among` is who the
 * Storyteller picks the last `left` of them from.
 */
function returning(g: Game, p: Player) {
  let left = ISIS_LIVES - broughtBack(g, p.id).length;
  const sure: string[] = [];
  const list = waiting(g, p);
  for (const act of new Set(list.map((w) => w.act))) {
    const together = list.filter((w) => w.act === act).map((w) => w.player);
    if (together.length > left)
      return { sure, among: left > 0 ? together : [], left };
    sure.push(...together);
    left -= together.length;
  }
  return { sure, among: [], left: 0 };
}

/** Every living Isis for whom this player's death counts. */
export const isisSaves = (g: Game, v: Player) =>
  team(v.role) === 'demon'
    ? []
    : isises(g).filter((p) => {
        const back = broughtBack(g, p.id);
        return (
          p.id !== v.id && back.length < ISIS_LIVES && !back.includes(v.id)
        );
      });

/** Somebody died. It counts for every living Isis whose ability works. */
export function isisReceives(g: Game, v: Player, d: DeathItem, now: number) {
  for (const p of isisSaves(g, v)) {
    if (!healthy(p)) {
      log(g, `${p.name} (Isis) is impaired: ${v.name} stays dead.`, now);
      continue;
    }
    const list = ((hms(g).isis ??= {})[p.id] ??= []);
    // Everybody who dies in one night dies at the same time.
    if (!list.some((w) => w.player === v.id))
      list.push({
        player: v.id,
        act: d.night ? `night ${g.night}` : (d.act ?? d.id),
      });
  }
}

/** An Isis died: whoever waited stays dead, and everyone she brought back dies
 * with her. */
export function isisDied(g: Game, v: Player, d: DeathItem, now: number) {
  if (v.role !== 'isis') return [];
  delete g.hms?.isis?.[v.id];
  const lives = livesHeld(g, v);
  if (lives.length && !healthy(v)) {
    log(g, 'Isis died while impaired: nobody dies with them.', now);
    return [];
  }
  return lives.map((q) =>
    enqueueDeath(g, q.id, 'Isis died', {
      ready: true,
      night: d.night,
      quiet: true,
    }),
  );
}
/** The living players whose lives end with hers. */
export const livesHeld = (g: Game, p: Player) =>
  broughtBack(g, p.id)
    .map((id) => person(g, id))
    .filter(living);

// ------------------------------------------------- the Storyteller's pick

/** An Isis with fewer lives left than players who died at the same time. */
export function overLimit(g: Game) {
  if (pendingDeath(g)) return null;
  for (const p of isises(g)) {
    const { among, left } = returning(g, p);
    if (among.length) return { p, among, left };
  }
  return null;
}
/** Why the dawn has to wait for that pick, or ''. */
export function isisWaits(g: Game) {
  const over = overLimit(g);
  return over ? `Choose who ${over.p.name} (Isis) revives first.` : '';
}
const FIELD = 'revives';
const ORDER = ['First', 'Second', 'Third'];
const COUNT = ['', 'one', 'two different', 'three different'];
/** One field for each player to pick, given what is picked so far. */
export function isisFields(
  g: Game,
  { among, left }: { among: string[]; left: number },
  picks: Record<string, unknown> = {},
): Field[] {
  const taken: string[] = [];
  return Array.from({ length: left }, (_, n) => {
    const key = FIELD + (n + 1);
    const free = among.filter((id) => !taken.includes(id));
    const given = clean(picks[key]);
    const value = free.includes(given) ? given : '';
    if (value) taken.push(value);
    return select(
      key,
      left === 1 ? 'Who does Isis revive?' : `${ORDER[n]} player Isis revives`,
      free.map((id) => ({ value: id, label: nameOf(g, id) })),
      value,
      true,
    );
  });
}
/** The Storyteller picks who comes back; the others stay dead. */
export function chooseReturns(g: Game, c: Command, now: number): string {
  const over = overLimit(g);
  requireThat(over, 'Nobody waits for Isis to choose.');
  const { p, among, left } = over!;
  const picks = isisFields(g, over!, c).map((f) => String(f.value));
  requireThat(
    picks.every(Boolean),
    `Choose ${COUNT[left]} of the players who died at the same time.`,
  );
  g.hms!.isis![p.id] = waiting(g, p).flatMap((w) =>
    !among.includes(w.player)
      ? [w]
      : picks.includes(w.player)
        ? [{ player: w.player, act: w.player }]
        : [],
  );
  const names = picks.map((id) => nameOf(g, id)).join(' and ');
  log(g, `The Storyteller chose whom Isis revives: ${names}.`, now);
  return `${names} will be alive again at the next dawn.`;
}

/** The same pick on the dawn screen, when the night's deaths ask for it. */
export function isisPicks(g: Game, picks: DawnChoices['picks']) {
  const over = overLimit(g);
  if (!over) return { asks: [] };
  const given = picks[over.p.id] ?? {};
  const fields = isisFields(g, over, given);
  const names = over.among.map((id) => nameOf(g, id)).join(', ');
  return {
    asks: fields.map((ask) => ({
      player: over.p.id,
      ask,
      title: ask.label,
      text: `is Isis and can bring back only ${over.left} of ${names}.`,
    })),
    ...(fields.every((f) => f.value) && {
      command: { action: 'isisRevives', ...given },
    }),
  };
}

// --------------------------------------------------------------- the dawn

/** Whoever she brings back this morning returns with the night's other
 * revivals. A player someone else revives too returns once, and counts. */
export function isisAtDawn(g: Game) {
  const s = hms(g);
  const news: { p: Player; back: Player[] }[] = [];
  for (const p of isises(g)) {
    const back = returning(g, p)
      .sure.map((id) => person(g, id))
      .filter((q) => !q.alive && !q.departed);
    delete s.isis?.[p.id];
    if (!back.length) continue;
    for (const q of back) {
      if (!s.dawnChanges.some((c) => c.kind === 'revive' && c.player === q.id))
        s.dawnChanges.push({
          id: uuid(),
          kind: 'revive',
          player: q.id,
          role: q.role,
          by: p.id,
        });
      (s.revived ??= []).push({ player: q.id, by: p.id });
    }
    news.push({ p, back });
  }
  return news;
}
/** She is told whom she brought back, and wins once all three live. */
export function isisNews(
  g: Game,
  news: ReturnType<typeof isisAtDawn>,
  now: number,
) {
  for (const { p, back } of news) {
    const names = back.map((q) => q.name);
    tell(
      g,
      p.id,
      `You revived ${names.join(names.length > 2 ? ', ' : ' and ')}.`,
      messageCard('Back to life', [playersPart(back, 'You revived')]),
      now,
    );
    log(g, `${p.name} (Isis) revives ${names.join(', ')}.`, now);
  }
  for (const p of isises(g))
    if (livesHeld(g, p).length >= ISIS_LIVES)
      winTraveler(g, p, now, 'all three players they revived are alive');
}
