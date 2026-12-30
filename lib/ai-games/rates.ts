// The table of win rates as an admin has it: what it is split by, the rows
// that are searched for, and their order. The page's address keeps it.
import { ARCHETYPES, SKILLS } from '../game/cpu/types.ts';
import { CURSES } from '../game/types.ts';
import { PART_IDS, type Part } from './enjoyment.ts';
import { curseName, roleName } from './entries.ts';
import { ROLES, SIZES, STYLE_NAMES } from './filters.ts';
import type { Line, Split } from './library.ts';

export const SPLITS: {
  id: Split;
  name: string;
  /** The keys in the order they stand in before one is sorted by. */
  order: readonly string[];
  text: (key: string) => string;
  /** What a line counts: games, or the one or several players of a game that
   * were so. */
  of: 'game' | 'player' | 'players';
}[] = [
  {
    id: 'roles',
    name: 'Role',
    order: ROLES.map((r) => r.id),
    text: roleName,
    of: 'player',
  },
  {
    id: 'curses',
    name: 'Curse',
    order: CURSES.map((c) => c.id),
    text: curseName,
    of: 'player',
  },
  {
    id: 'archetypes',
    name: 'Archetype',
    order: ARCHETYPES,
    text: (key) => key,
    of: 'players',
  },
  {
    id: 'skills',
    name: 'Skill',
    order: SKILLS,
    text: (key) => key,
    of: 'players',
  },
  {
    id: 'styles',
    name: 'Style',
    order: Object.keys(STYLE_NAMES),
    text: (key) => STYLE_NAMES[key] ?? key,
    of: 'game',
  },
  {
    id: 'players',
    name: 'Players',
    order: SIZES.map(String),
    text: (key) => key,
    of: 'game',
  },
];

export const COLUMNS = [
  'name',
  'games',
  'seats',
  'wins',
  'enjoyment',
  ...PART_IDS,
] as const;
export type Column = 'name' | 'games' | 'seats' | 'wins' | 'enjoyment' | Part;
export type Rates = {
  by: Split;
  /** Left out: the script's own order. */
  sort?: Column;
  up: boolean;
  find: string;
  /** Rows of fewer games are left out. */
  fewest: number;
};
export const MOST_FEWEST = 999;
export const PLAIN: Rates = { by: 'roles', up: false, find: '', fewest: 1 };

/** The table an address asks for. What it does not know is left as it is. */
export function readRates(params: URLSearchParams): Rates {
  const sort = params.get('sort') ?? '';
  const fewest = Number(params.get('fewest'));
  return {
    by: SPLITS.find((s) => s.id === params.get('by'))?.id ?? PLAIN.by,
    sort: COLUMNS.find((c) => c === sort.replace(/^-/, '')),
    up: !!sort && !sort.startsWith('-'),
    find: (params.get('find') ?? '').slice(0, 40),
    fewest:
      Number.isInteger(fewest) && fewest > 1 && fewest <= MOST_FEWEST
        ? fewest
        : PLAIN.fewest,
  };
}
export const writeRates = (r: Rates): Record<string, string> => ({
  ...(r.by !== PLAIN.by && { by: r.by }),
  ...(r.sort && { sort: (r.up ? '' : '-') + r.sort }),
  ...(r.find && { find: r.find }),
  ...(r.fewest > 1 && { fewest: String(r.fewest) }),
});
/** Sorts by a column: a name from A and a number from the top, then back. */
export const sortedBy = (r: Rates, sort: Column): Rates => ({
  ...r,
  sort,
  up: r.sort === sort ? !r.up : sort === 'name',
});

/** The rows to show, in order. One with nothing to sort by comes last. */
export function rowsOf(lines: readonly Line[], rates: Rates): Line[] {
  const { by, sort, up, find, fewest } = rates;
  const { order, text } = SPLITS.find((s) => s.id === by)!;
  const place = (l: Line) => {
    const i = order.indexOf(l.key);
    return i < 0 ? order.length : i;
  };
  const wanted = find.trim().toLowerCase();
  const rows = lines
    .filter(
      (l) => l.games >= fewest && text(l.key).toLowerCase().includes(wanted),
    )
    .toSorted((a, b) => place(a) - place(b));
  if (!sort) return rows;
  const way = up ? 1 : -1;
  if (sort === 'name')
    return rows.toSorted(
      (a, b) =>
        way * text(a.key).localeCompare(text(b.key), 'en', { numeric: true }),
    );
  const value = (l: Line) =>
    sort === 'wins' ? (l.seats ? l.wins / l.seats : null) : l[sort];
  return rows.toSorted((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null)
      return Number(x === null) - Number(y === null);
    return way * (x - y);
  });
}
