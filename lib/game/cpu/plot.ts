// What Evil settles when it meets in private after the first night: whom to
// push for execution, which of them is in danger, who claims what from here
// on and whom the Horror should kill next. Each brings what they have heard.
// Only players whose own pages name each other take part (pact.ts).
import { jesterFear, planFor } from './day.ts';
import { factKey, facts, heardBy, known } from './hearing.ts';
import { nameOfRole } from './lore.ts';
import { killWish, worthOf } from './night.ts';
import { knowEachOther, ownTeam } from './pact.ts';
import { claimedRoles, isDead, nameIn } from './record.ts';
import type { Thought } from './think.ts';
import type { Claim, Draw, Plot, Sight } from './types.ts';

/** Whether everybody in a conversation is Evil and was told of the others. */
export const canPlot = (sights: readonly Sight[]): boolean =>
  sights.length > 1 &&
  sights.every(
    ({ mind }) =>
      mind.side === 'evil' &&
      sights.every((o) => o.mind === mind || knowEachOther(mind, o.mind)),
  );
/** Whether a player has settled the day's plan with all of these. */
export const settledWith = ({ mind, view }: Sight, others: readonly string[]) =>
  mind.plot?.day === view.day &&
  others.every((id) => mind.plot!.seats.includes(id));

/** What each of them heard from somebody else and another of them did not. */
export function news(
  sights: readonly Sight[],
): { by: string; claim: Extract<Claim, { kind: 'told' }> }[] {
  const has = sights.map((s) => new Set(facts(heardBy(s)).map(factKey)));
  const group = sights.map((s) => s.mind.seat);
  const told = new Set<string>();
  return sights.flatMap((s) =>
    s.mind.heard.flatMap((line) => {
      const { by, claim } = line;
      if (group.includes(by)) return [];
      if (claim.kind !== 'role' && claim.kind !== 'result') return [];
      const key = factKey(line);
      if (told.has(key) || has.every((h) => h.has(key))) return [];
      told.add(key);
      return [
        {
          by: s.mind.seat,
          claim: { kind: 'told' as const, by, fact: claim },
        },
      ];
    }),
  );
}

/** How much likelier than any other player the town must think one of them the
 * Horror before they count as in danger. */
const HOT = 1.6;
/**
 * Settles the plan and gives it to each of them to remember. They have told
 * each other the news by then, and `thoughts` are what they make of it. One
 * who has a plan for the day already lets the others in on it.
 */
export function plot(
  sights: readonly Sight[],
  thoughts: readonly Thought[],
  draw: Draw,
): Plot {
  const { open, view } = sights[0];
  const seats = sights.map((s) => s.mind.seat);
  const living = open.seats.map((s) => s.id).filter((id) => !isDead(open, id));
  const ours = living.filter(
    (id) => seats.includes(id) || sights.some((s) => ownTeam(s, id)),
  );
  const marks = living.filter((id) => !ours.includes(id));
  // Nobody has a view of how they look themselves.
  const mean = (of: (t: Thought, i: number) => number | undefined) => {
    const list = thoughts.map(of).filter((n) => n !== undefined);
    return list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
  };
  const seems = (id: string) => mean((t) => t.seems[id]);
  const best = (ids: string[], score: (id: string) => number) =>
    [...ids].sort((a, b) => score(b) - score(a))[0] ?? '';

  const danger = best(ours, seems);
  const horror = Math.max(
    0,
    sights.findIndex((s) => s.mind.horror),
  );
  const tie = (id: string) => 0.02 * draw(`plot ${id}`);
  const kill = best(
    marks,
    (id) => killWish(sights[horror], thoughts[horror], draw, id) + tie(id),
  );
  const push = best(
    marks.filter((id) => id !== kill),
    (id) =>
      mean(
        (t, i) =>
          (t.seems[id] ?? 0) +
          0.25 * worthOf({ mind: sights[i].mind, thought: t }, id) -
          jesterFear({ thought: t, name: nameIn(open) }, id).off,
      ) + tie(id),
  );
  const before = sights.find((x) => planFor(x))?.mind.plot;
  const settled: Plot = before
    ? {
        ...before,
        seats: [...new Set([...before.seats, ...seats])],
        claims: { ...before.claims, ...claimsFrom(sights) },
      }
    : {
        day: view.day,
        seats,
        push,
        danger:
          seems(danger) > HOT / Math.max(1, living.length - 1) ? danger : '',
        kill,
        claims: claimsFrom(sights),
      };
  for (const { mind } of sights) mind.plot = settled;
  return settled;
}

/**
 * Who claims what from here on. Somebody whose role another player has claimed
 * first takes one they kept in reserve, unless they have said theirs already.
 * Two of them never agree on one role while either has yet to tell the table.
 */
function claimsFrom(sights: readonly Sight[]): Record<string, string> {
  const claims: Record<string, string> = {};
  const aloud = claimedRoles(sights[0].open);
  // Whoever has told the whole table cannot change, so they come first.
  const order = sights.toSorted(
    (a, b) => +!aloud[a.mind.seat] - +!aloud[b.mind.seat],
  );
  for (const sight of order) {
    const { mind } = sight;
    const said = claimedRoles(known(sight));
    const mine = mind.pact?.[mind.seat] ?? [];
    const settled = (role: string) => Object.values(claims).includes(role);
    const taken = (role: string) =>
      settled(role) ||
      Object.keys(said).some((id) => id !== mind.seat && said[id] === role);
    const now = mind.bluff || mine[0];
    const changes = said[mind.seat]
      ? !aloud[mind.seat] && settled(now)
      : taken(now);
    const role = changes ? (mine.find((r) => !taken(r)) ?? now) : now;
    if (!role) continue;
    claims[mind.seat] = role;
    if (role === mine[0]) continue;
    if (role !== now)
      mind.strayed = `Somebody else has claimed the ${nameOfRole(now)}, so we changed our plan.`;
    for (const { mind: m } of sights)
      if (m.pact?.[mind.seat])
        m.pact = {
          ...m.pact,
          [mind.seat]: [role, ...m.pact[mind.seat].filter((r) => r !== role)],
        };
  }
  return claims;
}
