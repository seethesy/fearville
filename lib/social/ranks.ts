/**
 * The ranks a player's current Elo can hold, lowest first: each one's name,
 * the Elo it starts at, and its picture (WebP, twice the 76px it shows at,
 * 30 kB at most, in `public/ranks/`). A rank with an empty picture shows no
 * badge; it needs only the file and its name here.
 */
export const RANKS = [
  { name: 'Bronze', from: 0, picture: '/ranks/bronze.webp' },
  { name: 'Silver', from: 2000, picture: '/ranks/silver.webp' },
  { name: 'Gold', from: 4000, picture: '' },
  { name: 'Platinum', from: 6000, picture: '' },
  { name: 'Diamond', from: 8000, picture: '' },
] as const satisfies { name: string; from: number; picture: string }[];

/** The rank of an Elo: worked out whenever it shows, never stored. */
export const rankOf = (elo: number) =>
  RANKS.findLast(({ from }) => elo >= from) ?? RANKS[0];
