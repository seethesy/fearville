import type { Game } from '../types.ts';
import { RESERVE_MS, settleHouses } from './houses.ts';
import { closeListening, settleListening } from './listening.ts';
import { endVoice, settleVoice } from './voice.ts';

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

/**
 * End every house and visit, with the places held for lost connections and
 * the requests waiting at the doors: each seat's conversation is the Square.
 */
export function closeHouses(g: Game) {
  if (!g.online) return;
  g.online.houses = [];
  g.online.visits = {};
  delete g.online.reserved;
  delete g.online.requests;
  delete g.online.cooldowns;
  delete g.online.closed;
}

/**
 * A restored snapshot never brings back who was where: an undo or rewind
 * returns everyone to the Village Square, and a Discovery it re-enters
 * warns again and has its houses open. A restricted seat stays restricted:
 * that lasts for the game. An agreement to being read is not restored: a
 * player may have taken theirs back since.
 */
export function resetOnline(g: Game) {
  if (!g.online) return;
  closeHouses(g);
  delete g.online.warned;
  delete g.online.recalled;
  closeListening(g);
}

/** Any house, visit, held place, request or note about one is left. */
const housesLeft = (online: NonNullable<Game['online']>) =>
  !!(
    online.houses.length ||
    Object.keys(online.visits).length ||
    online.reserved ||
    online.requests ||
    online.cooldowns ||
    online.closed
  );

export function settleOnline(g: Game, now: number) {
  const online = g.online;
  if (!online) return;
  settleListening(g);
  // Houses exist only in Discovery. Leaving it, by any route, ends them
  // with every held place and request, and ends the Storyteller's recall:
  // the next Discovery starts with its houses open.
  if (g.phase !== 'discovery') {
    if (housesLeft(online)) closeHouses(g);
    delete online.recalled;
    settleVoice(g);
    return;
  }
  // While the Storyteller has everyone in the Village Square there is no
  // house, whatever tried to make one.
  if (online.recalled && housesLeft(online)) closeHouses(g);
  // Time added after the warning takes it back, whatever added it; the
  // table is warned again when the clock next reaches its last 30 seconds.
  if (online.warned && timeLeft(g, now) > DISCOVERY_WARNING_MS)
    delete online.warned;
  settleHouses(g, now);
  // Last: voice follows where everyone ended up.
  settleVoice(g);
}

/**
 * A connection is gone. Each visit that belonged to one ends at once: the
 * seat hears nothing more. Its place is held for 30 seconds, an owner's
 * house with it, for a return on a new connection. A knock sent over a
 * lost connection ends too: an approval could only admit a connection that
 * is no longer there. Its place in voice ends in every phase. `live` holds the sessions of the table's open
 * sockets. Returns whether anything changed.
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
  const knocks = (online.requests ?? []).filter(
    (r) => r.kind === 'knock' && !live.has(r.session ?? ''),
  );
  const silenced = endVoice(g, live);
  if (!lost.length && !knocks.length) return silenced;
  for (const [seat, visit] of lost) {
    delete online.visits[seat];
    (online.reserved ??= {})[seat] = {
      house: visit.house,
      session: visit.session,
      at: now,
      until: now + RESERVE_MS,
    };
  }
  if (knocks.length)
    online.requests = online.requests!.filter((r) => !knocks.includes(r));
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
  if (
    g.phase === 'discovery' &&
    g.deadline !== null &&
    g.deadline - now <= DISCOVERY_WARNING_MS
  )
    online.warned = discoveryKey(g);
  return JSON.stringify(online) !== before;
}

/**
 * The times the table must wake for Online Play: the Discovery warning,
 * the end of each held place, and each request's expiry and cooldown's
 * end, so every seat's view changes when they pass.
 */
export function onlineDeadlines(g: Game): number[] {
  const online = g.online;
  if (!online || g.phase !== 'discovery') return [];
  return [
    ...(g.deadline !== null && online.warned !== discoveryKey(g)
      ? [g.deadline - DISCOVERY_WARNING_MS]
      : []),
    ...Object.values(online.reserved ?? {}).map((hold) => hold.until),
    ...(online.requests ?? []).map((r) => r.expires),
    ...(online.cooldowns ?? []).map((c) => c.until),
  ];
}

/** The Discovery warning is showing: given, and still within its window. */
export function discoveryWarning(g: Game, now: number) {
  return (
    g.phase === 'discovery' &&
    g.online?.warned === discoveryKey(g) &&
    timeLeft(g, now) <= DISCOVERY_WARNING_MS
  );
}
