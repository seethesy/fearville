// Moving players between the vigils of a Night Rite that is being set up.
import type { Plan } from '@/lib/rite/types';

/**
 * How many more players a vigil can take. Vigils are as equal as the table
 * allows, and the Ritual of Divination has exactly three.
 */
export function vigilRoom(team: Plan, players: number, vigils: number) {
  const most = team.kind === 'ritual' ? 3 : Math.ceil(players / vigils);
  return Math.max(0, most - team.members.length);
}

/**
 * The vigils after `player` goes to the vigil `to`, or to none (''). With
 * `swap`, that player of the vigil takes the place they leave.
 */
export function moveMember(
  teams: Plan[],
  player: string,
  to: string,
  swap = '',
): Plan[] {
  const from = teams.find((t) => t.members.includes(player))?.id;
  return teams.map((t) => {
    const members = t.members.filter((id) => id !== player && id !== swap);
    if (t.id === to) members.push(player);
    if (swap && t.id === from) members.push(swap);
    return { ...t, members };
  });
}
