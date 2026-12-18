// A house visit at an Online Play table belongs to one connection. When the
// connection is lost the table holds the seat's place for 30 seconds, and
// the tab that was inside asks for it back on its next connection. This is
// that tab's side of it, as a decision over what it remembers and the view
// it has; the table decides whether the place is still there.

/**
 * What a tab remembers: the connection it was last inside a house on,
 * whether this page (not one before a refresh) was the one inside, and the
 * new connection it has already asked on.
 */
export type HouseTab = {
  session: string;
  seen: boolean;
  asked?: string;
} | null;

export type ReturnStep = {
  tab: HouseTab;
  /** Ask the table for the place back, naming this lost connection. */
  ask?: string;
  /** The place was not kept while the tab was away: tell the player. */
  lost?: true;
};

/**
 * A tab's next step, given its open connection and the seat's place in the
 * view: the connection of its visit, or of the place held for it after a
 * lost connection. A view from before the connection was lost still shows
 * the visit; asking then is right too, and the table answers for the present.
 */
export function returnStep(
  tab: HouseTab,
  session: string,
  place: { visit?: string; hold?: string; discovery: boolean },
): ReturnStep {
  // Inside, on this connection.
  if (place.visit === session) return { tab: { session, seen: true } };
  if (!tab) return { tab };
  const on = place.hold ?? place.visit;
  if (on === tab.session) {
    // Still where this tab left it: on a new connection, ask once.
    if (tab.session === session || tab.asked === session) return { tab };
    return { tab: { ...tab, asked: session }, ask: tab.session };
  }
  // The seat left on this connection, another tab took the place over, or
  // it was not kept while this tab was away.
  return {
    tab: null,
    ...(!on && tab.session !== session && tab.seen && place.discovery
      ? { lost: true as const }
      : {}),
  };
}
