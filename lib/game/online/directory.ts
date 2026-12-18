import type { Actor, Game } from '../types.ts';
import { inviteRefusal } from './commands.ts';
import { cooling, placeIn } from './houses.ts';

// The house directory of one seat's view during Discovery: who is in the
// Village Square and in which house, each door's state for the viewer, and
// the requests the viewer must answer. State holds who is where and never
// what was said, so nothing said in a house can reach the directory.

export type DirectorySeat = { id: string; name: string };

/**
 * What the viewer can do at a house's door: they are `inside`; their place
 * is `held` after a lost connection and they may return; they may `enter`;
 * the door is locked and they may `knock`; they `knocked` and wait; they
 * are `invited` and must answer; a decline makes them `wait`; or the owner
 * sent them away and they are `barred` until invited.
 */
export type HouseDoor =
  | 'inside'
  | 'held'
  | 'enter'
  | 'knock'
  | 'knocked'
  | 'invited'
  | 'wait'
  | 'barred';

export type DirectoryHouse = {
  id: string;
  /** Named after its current owner. */
  name: string;
  owner: DirectorySeat;
  locked: boolean;
  /**
   * Everyone whose place is in the house: the owner first, then those
   * inside by arrival, then those whose connection was lost.
   */
  occupants: (DirectorySeat & {
    storyteller: boolean;
    /**
     * The seat is inside on a live connection. False while its place is
     * held after a lost connection: it hears nothing until it returns.
     */
    connected: boolean;
  })[];
  door: HouseDoor;
  /** For someone inside or held: the owner the house passed on from. */
  handed?: DirectorySeat;
  /**
   * For the owner inside: every other player, with why they cannot be
   * invited now (empty when they can).
   */
  guests?: (DirectorySeat & { reason: string })[];
};

export type HouseDirectory = {
  /** Everyone whose conversation is the Village Square. */
  square: DirectorySeat[];
  houses: DirectoryHouse[];
  /** Invitations waiting for the viewer's answer. */
  invitations: {
    id: string;
    house: string;
    from: DirectorySeat;
    expires: number;
  }[];
  /** Knocks at the viewer's own house, waiting for their answer. */
  knocks: { id: string; from: DirectorySeat; expires: number }[];
  /**
   * The Storyteller has called everyone to the Village Square: no house
   * can be opened or entered until the Storyteller opens them again.
   */
  recalled?: true;
  /**
   * The Storyteller closed the house the viewer was in, and the viewer has
   * not moved since: its owner then.
   */
  closed?: DirectorySeat;
};

export function houseDirectory(g: Game, a: Actor, now: number): HouseDirectory {
  const online = g.online!;
  const seat = (id: string): DirectorySeat => ({
    id,
    name:
      id === 'host'
        ? g.hostName
        : (g.players.find((p) => p.id === id)?.name ?? ''),
  });
  const players = g.players.filter((p) => !p.departed).map((p) => p.id);
  const everyone = ['host', ...players];
  const requests = (online.requests ?? []).filter((r) => r.expires > now);
  /** When a seat came in, or when its connection was lost. */
  const arrived = (id: string) =>
    online.visits[id]?.since ?? online.reserved?.[id]?.at ?? 0;
  const houses = online.houses.map((house): DirectoryHouse => {
    const inside = online.visits[a.id]?.house === house.id;
    const held = online.reserved?.[a.id]?.house === house.id;
    const request = requests.find(
      (r) => r.house === house.id && r.player === a.id,
    );
    const door: HouseDoor = inside
      ? 'inside'
      : held
        ? 'held'
        : a.host || house.owner === a.id
          ? 'enter'
          : request?.kind === 'invite'
            ? 'invited'
            : house.removed?.includes(a.id)
              ? 'barred'
              : !house.locked
                ? 'enter'
                : request
                  ? 'knocked'
                  : cooling(g, 'knock', house.id, a.id, now)
                    ? 'wait'
                    : 'knock';
    return {
      id: house.id,
      name: `${seat(house.owner).name}’s house`,
      owner: seat(house.owner),
      locked: house.locked,
      occupants: everyone
        .filter((id) => placeIn(g, id) === house.id)
        .sort(
          (x, y) =>
            Number(y === house.owner) - Number(x === house.owner) ||
            Number(!!online.visits[y]) - Number(!!online.visits[x]) ||
            arrived(x) - arrived(y),
        )
        .map((id) => ({
          ...seat(id),
          storyteller: id === 'host',
          connected: !!online.visits[id],
        })),
      door,
      ...((inside || held) && house.handed
        ? { handed: seat(house.handed.from) }
        : {}),
      ...(inside && house.owner === a.id
        ? {
            guests: players
              .filter((id) => id !== a.id)
              .map((id) => ({
                ...seat(id),
                reason: inviteRefusal(g, house, id, now),
              })),
          }
        : {}),
    };
  });
  return {
    square: everyone.filter((id) => !placeIn(g, id)).map(seat),
    houses,
    invitations: requests
      .filter((r) => r.kind === 'invite' && r.player === a.id)
      .map((r) => ({
        id: r.id,
        house: r.house,
        from: seat(r.owner),
        expires: r.expires,
      })),
    knocks: requests
      .filter((r) => r.kind === 'knock' && r.owner === a.id)
      .map((r) => ({ id: r.id, from: seat(r.player), expires: r.expires })),
    ...(online.recalled && { recalled: true as const }),
    ...(online.closed?.[a.id] && { closed: seat(online.closed[a.id]) }),
  };
}
