import type { KeyValue } from './guest.ts';
import type { SeenItem, WhatsNewEntry } from './types.ts';
import { WHATS_NEW } from './whats-new-entries.ts';

// FEAR-46: read state for What's new. Opening the page marks the newest entry
// seen. Accounts store it as a tutorial seen item (`whats-new:<id>`, the same
// tutorial_progress rows and /api/tutorials calls as tutorial progress);
// guests keep the newest seen id on this device, across tables.

export const WHATS_NEW_PREFIX = 'whats-new:';
export const WHATS_NEW_GUEST_KEY = 'fv.whatsnew.seen';

export const entryId = (entry: WhatsNewEntry) => entry.id ?? entry.date;
export const seenId = (entry: WhatsNewEntry) =>
  `${WHATS_NEW_PREFIX}${entryId(entry)}`;

// Newest first. Ties keep their order in the file.
export function sortedEntries(entries: WhatsNewEntry[] = WHATS_NEW) {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) => b.entry.date.localeCompare(a.entry.date) || a.index - b.index,
    )
    .map(({ entry }) => entry);
}

export function latestEntry(
  entries: WhatsNewEntry[] = WHATS_NEW,
): WhatsNewEntry | undefined {
  return sortedEntries(entries)[0];
}

// Unread while the newest entry has not been seen. Seeing the newest entry
// covers every older one.
export function hasUnread(
  seen: Iterable<string>,
  entries: WhatsNewEntry[] = WHATS_NEW,
): boolean {
  const latest = latestEntry(entries);
  if (!latest) return false;
  return !new Set(seen).has(seenId(latest));
}

// Validates untrusted ids: only entries that exist in the file.
export function isWhatsNewSeenId(
  id: unknown,
  entries: WhatsNewEntry[] = WHATS_NEW,
): id is string {
  return (
    typeof id === 'string' &&
    id.startsWith(WHATS_NEW_PREFIX) &&
    entries.some((e) => seenId(e) === id)
  );
}

// Splits account progress into tutorial items and What's new seen ids.
export function splitSeen(items: SeenItem[]) {
  const tutorials: SeenItem[] = [];
  const whatsNew: string[] = [];
  for (const item of items)
    if (item.id.startsWith(WHATS_NEW_PREFIX)) whatsNew.push(item.id);
    else tutorials.push(item);
  return { tutorials, whatsNew };
}

export function readGuestWhatsNew(store: KeyValue | null): string[] {
  try {
    const value = store?.getItem(WHATS_NEW_GUEST_KEY);
    return value ? [value] : [];
  } catch {
    return [];
  }
}

export function writeGuestWhatsNew(store: KeyValue | null, id: string) {
  try {
    store?.setItem(WHATS_NEW_GUEST_KEY, id);
  } catch {
    // Private browsing or blocked storage: read state stays in memory.
  }
}
