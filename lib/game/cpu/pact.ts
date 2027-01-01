// What Evil whispers on the first night: who will claim which role. Only
// players whose own pages name each other take part, so at a small table,
// where nobody is told who is Evil, nothing is agreed.
import { isVillager, rolesInScript } from './lore.ts';
import type { Draw, Mind, Sight } from './types.ts';

/** The claims agreed for each player: the first, then the ones to fall back on. */
export type Pact = { seat: string; roles: string[] }[];
/** Roles each player is given, so that two who must change still differ. */
const EACH = 3;

export const knowEachOther = (a: Mind, b: Mind) =>
  a.mates.includes(b.seat) && b.mates.includes(a.seat);
/** Somebody a player's own page names as being on its side. */
export const ownTeam = ({ mind }: Pick<Sight, 'mind'>, id: string): boolean =>
  id !== mind.seat && (mind.mates.includes(id) || id === mind.boss);
/** The Evil players who can whisper, the Horror first. */
function whisperers(sights: readonly Sight[]): Sight[] {
  const evil = sights.filter(({ mind }) => mind.side === 'evil' && mind.boss);
  return evil
    .filter((s) => evil.every((o) => o === s || knowEachOther(s.mind, o.mind)))
    .sort((a, b) => +b.mind.horror - +a.mind.horror);
}

/**
 * Settles who claims what, and gives each of them the plan to remember. The
 * Horror takes one of its masks. No role is given twice while there are
 * enough. `rate` is how much a player likes a claim.
 */
export function agree(
  sights: readonly Sight[],
  draw: Draw,
  rate: (sight: Sight, role: string) => number,
): Pact | null {
  const group = whisperers(sights);
  if (group.length < 2 || !group[0].mind.horror) return null;
  const { masks } = group[0].mind;
  const free = new Set(
    rolesInScript(group[0].open)
      .map((r) => r.id)
      .filter(isVillager),
  );
  const pact: Pact = group.map(({ mind }) => ({ seat: mind.seat, roles: [] }));
  const take = (at: number) => {
    const { mind } = group[at];
    const score = (role: string) =>
      rate(group[at], role) +
      // Nobody in the game holds a mask, so nobody can object to it.
      (masks.includes(role) ? 1 : 0) +
      0.05 * draw(`pact ${mind.seat} ${role}`);
    const best = [...free].sort((a, b) => score(b) - score(a))[0];
    if (!best) return;
    free.delete(best);
    pact[at].roles.push(best);
  };
  for (let round = 0; round < EACH; round++) group.forEach((_, i) => take(i));
  for (const { mind } of group)
    mind.pact = Object.fromEntries(pact.map((p) => [p.seat, p.roles]));
  return pact;
}
