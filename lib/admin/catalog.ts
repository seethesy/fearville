import { AVATARS, LEGACY_AVATARS } from '../game/avatars.ts';
import { DEATH_EFFECTS } from '../game/cosmetics.ts';
// Existing free cosmetics remain free. Grants are durable ownership awards.
export const ITEM_CATALOG = [
  ...AVATARS.map((x) => ({
    id: 'avatar:' + x.id,
    name: x.name,
    kind: 'avatar',
  })),
  { id: 'title:founder', name: 'Founder', kind: 'title' },
  { id: 'title:nightkeeper', name: 'Nightkeeper', kind: 'title' },
];
// Grants of the 20 retired avatar presets (FEAR-44) and the removed death
// animations (FEAR-45) still load and can be revoked, but can't be granted.
// Retired presets show the avatar they now map to.
export const RETIRED_ITEMS = [
  ...LEGACY_AVATARS.map((x) => ({
    id: 'avatar:' + x.id,
    name: AVATARS.find((a) => a.id === x.avatar)!.name,
    kind: 'avatar',
  })),
  ...DEATH_EFFECTS.map((x) => ({
    id: 'effect:' + x.id,
    name: x.name,
    kind: 'effect',
  })),
];
export function itemName(id: string) {
  return (
    [...ITEM_CATALOG, ...RETIRED_ITEMS].find((item) => item.id === id)?.name ??
    id
  );
}
