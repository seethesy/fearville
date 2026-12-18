import type { Game } from '../types.ts';

// The rules that hold after every change to an Online Play table, whatever
// made it: a command, a timer, a Storyteller override, an undo or a rewind.
// Commands change who is where; `settleOnline` then removes whatever the new
// state no longer allows, so no path has to remember to revoke access.

/** How long before a timed Discovery ends the table is warned. */
export const DISCOVERY_WARNING_MS = 30_000;

/** The Discovery the table is in, for what happens once in it. */
const discoveryKey = (g: Game) => `${g.gameStartedAt ?? 0}:${g.night}:${g.day}`;

/** Milliseconds left on the phase timer, running or paused. */
const timeLeft = (g: Game, now: number) =>
  g.deadline !== null ? g.deadline - now : g.remaining * 1000;

/** End every house and visit: each seat's conversation is the Square. */
export function closeHouses(g: Game) {
  if (!g.online) return;
  g.online.houses = [];
  g.online.visits = {};
}

/**
 * A restored snapshot never brings back who was where: an undo or rewind
 * returns everyone to the Village Square, and a Discovery it re-enters
 * warns again.
 */
export function resetOnline(g: Game) {
  if (!g.online) return;
  closeHouses(g);
  delete g.online.warned;
}

export function settleOnline(g: Game, _now: number) {
  const online = g.online;
  if (!online) return;
  // Houses exist only in Discovery. Leaving it, by any route, ends them.
  if (g.phase !== 'discovery') {
    if (online.houses.length || Object.keys(online.visits).length)
      closeHouses(g);
    return;
  }
  // A seat that left the table, or whose house is gone, visits nothing.
  for (const [seat, visit] of Object.entries(online.visits))
    if (
      !(
        seat === 'host' || g.players.some((p) => p.id === seat && !p.departed)
      ) ||
      !online.houses.some((h) => h.id === visit.house)
    )
      delete online.visits[seat];
  // A house lasts while a player is inside. The Storyteller alone does not
  // keep one open.
  const occupied = new Set(
    Object.entries(online.visits)
      .filter(([seat]) => seat !== 'host')
      .map(([, visit]) => visit.house),
  );
  if (online.houses.some((h) => !occupied.has(h.id))) {
    online.houses = online.houses.filter((h) => occupied.has(h.id));
    for (const [seat, visit] of Object.entries(online.visits))
      if (!occupied.has(visit.house)) delete online.visits[seat];
  }
}

/**
 * End the visits whose live connection is gone. `live` holds the sessions
 * of the table's open sockets. Returns whether anything changed.
 */
export function endSessions(
  g: Game,
  live: ReadonlySet<string>,
  now: number,
): boolean {
  const online = g.online;
  if (!online) return false;
  const lost = Object.entries(online.visits).filter(
    ([, visit]) => !live.has(visit.session),
  );
  if (!lost.length) return false;
  for (const [seat] of lost) delete online.visits[seat];
  settleOnline(g, now);
  return true;
}

/**
 * The clock's part: settle the table and give a timed Discovery its one
 * warning. Returns whether anything changed.
 */
export function tickOnline(g: Game, now: number): boolean {
  const online = g.online;
  if (!online) return false;
  const before = JSON.stringify(online);
  settleOnline(g, now);
  if (g.phase === 'discovery') {
    if (g.deadline !== null && g.deadline - now <= DISCOVERY_WARNING_MS)
      online.warned = discoveryKey(g);
    // Time added after the warning takes it back; the table is warned
    // again when the clock next reaches its last 30 seconds.
    else if (online.warned && timeLeft(g, now) > DISCOVERY_WARNING_MS)
      delete online.warned;
  }
  return JSON.stringify(online) !== before;
}

/** The times the table must wake for Online Play. */
export function onlineDeadlines(g: Game): number[] {
  if (
    !g.online ||
    g.phase !== 'discovery' ||
    g.deadline === null ||
    g.online.warned === discoveryKey(g)
  )
    return [];
  return [g.deadline - DISCOVERY_WARNING_MS];
}

/** The Discovery warning is showing: given, and still within its window. */
export function discoveryWarning(g: Game, now: number) {
  return (
    g.phase === 'discovery' &&
    g.online?.warned === discoveryKey(g) &&
    timeLeft(g, now) <= DISCOVERY_WARNING_MS
  );
}
