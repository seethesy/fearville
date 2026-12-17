// Search for the rules reference: filters a view's sections
// (lib/game/rules-reference.ts) down to the items that match a query.
import { sectionOf, type ReferenceSection } from './rules-reference.ts';

// Lower case, without accents, with typographic quotes made plain, so
// "dreameater" finds "Dreameater" and "guardian's" finds "Guardian’s".
export const normalizeSearch = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Every word of the query appears in the text, in any order. */
export function matchesQuery(text: string, query: string) {
  const words = normalizeSearch(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const haystack = normalizeSearch(text);
  return words.every((w) => haystack.includes(w));
}

export type SectionMatch = {
  // The section's own title matched, so all of it shows.
  title: boolean;
  items: Set<string>;
  count: number;
};
export type ReferenceSearch = {
  query: string;
  total: number;
  sections: Map<string, SectionMatch>;
};

/**
 * Filter a view's sections by a query. A section whose title matches shows
 * whole; otherwise only its matching items show. A section with no match is
 * left out of the result.
 */
export function searchReference(
  sections: ReferenceSection[],
  query: string,
): ReferenceSearch | null {
  if (!normalizeSearch(query)) return null;
  const result: ReferenceSearch = { query, total: 0, sections: new Map() };
  for (const section of sections) {
    const title = matchesQuery(section.title, query);
    const items = new Set(
      section.items
        .filter((item) => title || matchesQuery(item.text, query))
        .map((item) => item.id),
    );
    const count = title && !section.items.length ? 1 : items.size;
    if (!count) continue;
    result.sections.set(section.id, { title, items, count });
    result.total += count;
  }
  return result;
}

/**
 * Whether an anchor (a section, or an item in one) shows under a search.
 * Everything shows when there is no search.
 */
export function isShown(
  sections: ReferenceSection[],
  search: ReferenceSearch | null,
  id: string,
) {
  if (!search) return true;
  const section = sectionOf(sections, id);
  const match = section && search.sections.get(section.id);
  if (!match) return false;
  return id === section.id || match.title || match.items.has(id);
}
