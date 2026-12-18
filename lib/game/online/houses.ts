import { uuid, type Game, type House, type HouseRequest } from '../types.ts';
import type { CommsContext } from './access.ts';

// Discovery houses as state: who is inside which, who owns it, and the
// invitations and knocks waiting at its door. Commands change these; the
// rules that must hold afterwards are settled here, whatever made the change.

/** How long an invitation or a knock waits for its answer. */
export const REQUEST_MS = 30_000;
/** How long after a decline the same request cannot be made again. */
export const REQUEST_COOLDOWN_MS = 60_000;
/** How long a seat's place is held after its connection is lost. */
export const RESERVE_MS = 30_000;

/** A player still at the table. The Storyteller is not one. */
export const seated = (g: Game, seat: string) =>
  g.players.some((p) => p.id === seat && !p.departed);

/** Either of two seats has blocked the other. */
export const blockedPair = (context: CommsContext, a: string, b: string) =>
  !!context.blocks?.some(
    (block) =>
      (block.viewer === a && block.player === b) ||
      (block.viewer === b && block.player === a),
  );

/**
 * The house a seat's place is in: the one it is visiting, or the one held
 * for it after its connection was lost.
 */
export const placeIn = (g: Game, seat: string): string | undefined =>
  g.online!.visits[seat]?.house ?? g.online!.reserved?.[seat]?.house;

/**
 * Put a seat in a house on one connection, or back in the Village Square
 * (`null`). Where it was ends first, a held place included, and the new
 * visit is another one: a new id, its own connection, nothing carried over.
 * A knock the seat sent before moving now needs its confirmation.
 */
export function place(
  g: Game,
  seat: string,
  house: House | null,
  session: string,
  now: number,
) {
  const online = g.online!;
  delete online.visits[seat];
  if (online.reserved) delete online.reserved[seat];
  if (online.closed) delete online.closed[seat];
  for (const request of online.requests ?? [])
    if (request.kind === 'knock' && request.player === seat)
      request.moved = true;
  if (house)
    online.visits[seat] = { id: uuid(), house: house.id, session, since: now };
}

/**
 * End one house at once, whoever is inside: its visits, the places held in
 * it, and the invitations, knocks and cooldowns at its door. Every seat that
 * had a place in it is in the Village Square; each player among them is told
 * whose house was closed until they next move. Other houses are untouched.
 */
export function shutHouse(g: Game, house: House) {
  const online = g.online!;
  const here = (place?: { house: string }) => place?.house === house.id;
  const seats = [
    ...Object.keys(online.visits).filter((seat) => here(online.visits[seat])),
    ...Object.keys(online.reserved ?? {}).filter((seat) =>
      here(online.reserved![seat]),
    ),
  ];
  for (const seat of seats) {
    place(g, seat, null, '', 0);
    if (seat !== 'host') (online.closed ??= {})[seat] = house.owner;
  }
  online.houses = online.houses.filter((h) => h.id !== house.id);
  online.requests = online.requests?.filter((r) => r.house !== house.id);
  online.cooldowns = online.cooldowns?.filter((c) => c.house !== house.id);
}

/** The request waiting between a player and a house, if any. */
export const openRequest = (
  g: Game,
  house: string,
  player: string,
  now: number,
) =>
  g.online!.requests?.find(
    (r) => r.house === house && r.player === player && r.expires > now,
  );

/** A request of this kind was declined a moment ago. */
export const cooling = (
  g: Game,
  kind: HouseRequest['kind'],
  house: string,
  player: string,
  now: number,
) =>
  !!g.online!.cooldowns?.some(
    (c) =>
      c.kind === kind &&
      c.house === house &&
      c.player === player &&
      c.until > now,
  );

export function addRequest(
  g: Game,
  request: Omit<HouseRequest, 'id' | 'at' | 'expires'>,
  now: number,
) {
  (g.online!.requests ??= []).push({
    ...request,
    id: uuid(),
    at: now,
    expires: now + REQUEST_MS,
  });
}

export function dropRequest(g: Game, id: string) {
  const online = g.online!;
  online.requests = online.requests?.filter((r) => r.id !== id);
}

/** Take a declined request away and start its cooldown. */
export function declineRequest(g: Game, request: HouseRequest, now: number) {
  dropRequest(g, request.id);
  (g.online!.cooldowns ??= []).push({
    kind: request.kind,
    house: request.house,
    player: request.player,
    until: now + REQUEST_COOLDOWN_MS,
  });
}

/**
 * What holds for houses after every change during Discovery:
 * - a seat that left the table, or whose house is gone, visits nothing and
 *   has no place held;
 * - a held place lasts until its time is up, and never beside a visit;
 * - a house has one owner, whose place is in it: inside, or held after a
 *   lost connection. When the owner is gone it passes to the player who has
 *   been inside longest (never the Storyteller, never a held place),
 *   keeping its lock and the others' visits; with no player inside it
 *   closes, a visiting Storyteller and every held place included;
 * - a request stands only for an open house, made with its current owner,
 *   for a player at the table who is not inside yet, and until it expires;
 * - a seat is told that the Storyteller closed its house only while it is at
 *   the table and has not moved since.
 */
export function settleHouses(g: Game, now: number) {
  const online = g.online!;
  const open = (id: string) => online.houses.some((h) => h.id === id);
  const here = (seat: string) => seat === 'host' || seated(g, seat);
  for (const [seat, visit] of Object.entries(online.visits))
    if (!here(seat) || !open(visit.house)) delete online.visits[seat];
  const reserved = online.reserved ?? {};
  for (const [seat, hold] of Object.entries(reserved))
    if (
      !here(seat) ||
      !open(hold.house) ||
      hold.until <= now ||
      online.visits[seat]
    )
      delete reserved[seat];
  const seatOf = (seat: string) => g.players.findIndex((p) => p.id === seat);
  online.houses = online.houses.filter((house) => {
    if (placeIn(g, house.owner) === house.id) return true;
    const [heir] = Object.entries(online.visits)
      .filter(([seat, visit]) => seat !== 'host' && visit.house === house.id)
      .sort(([a, x], [b, y]) => x.since - y.since || seatOf(a) - seatOf(b));
    if (!heir) return false;
    house.handed = { from: house.owner, at: now };
    house.owner = heir[0];
    return true;
  });
  for (const [seat, visit] of Object.entries(online.visits))
    if (!open(visit.house)) delete online.visits[seat];
  for (const [seat, hold] of Object.entries(reserved))
    if (!open(hold.house)) delete reserved[seat];
  if (Object.keys(reserved).length) online.reserved = reserved;
  else delete online.reserved;
  const requests = (online.requests ?? []).filter((r) => {
    const house = online.houses.find((h) => h.id === r.house);
    return (
      !!house &&
      house.owner === r.owner &&
      seated(g, r.player) &&
      r.expires > now &&
      online.visits[r.player]?.house !== house.id
    );
  });
  if (requests.length) online.requests = requests;
  else delete online.requests;
  const cooldowns = (online.cooldowns ?? []).filter(
    (c) => c.until > now && open(c.house),
  );
  if (cooldowns.length) online.cooldowns = cooldowns;
  else delete online.cooldowns;
  const closed = Object.entries(online.closed ?? {}).filter(
    ([seat]) => seated(g, seat) && !placeIn(g, seat),
  );
  if (closed.length) online.closed = Object.fromEntries(closed);
  else delete online.closed;
}
