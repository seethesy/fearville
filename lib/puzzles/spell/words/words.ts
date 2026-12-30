import { ACCEPTED, EASY, RARER } from './words-data.ts';

/** How common a word is. Extra words are found by a player and never dealt. */
export type Tier = 'easy' | 'rarer' | 'accepted';

let tiers: Map<string, Tier> | undefined;
/** Every word Spellcaster knows, with its tier. For the server only. */
export function wordTiers(): ReadonlyMap<string, Tier> {
  if (!tiers) {
    tiers = new Map();
    for (const [tier, groups] of [
      ['easy', EASY],
      ['rarer', RARER],
      ['accepted', ACCEPTED],
    ] as const)
      for (const group of groups)
        for (const word of group.split(' ')) tiers.set(word, tier);
  }
  return tiers;
}
