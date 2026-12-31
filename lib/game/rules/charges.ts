// The roles whose player the Storyteller picks at setup, and what that player
// is to them. This module stays light: the table's dialog reads it too.
import { role } from '../types.ts';

const CHARGES: Record<string, string> = {
  executioner: 'target',
  guardian: 'ward',
  guardianangel: 'ward',
  starcrossed: 'lover',
};
export const CHARGED = Object.keys(CHARGES);
/** "target", "ward" or "lover". */
export const chargeKind = (r: string) => CHARGES[r] ?? 'ward';
/** The Guardian Angel's ward and the Star-crossed player's lover are another
 * Villager. */
export const needsVillager = (r: string) =>
  r === 'guardianangel' || r === 'starcrossed';
/** "Guardian Angel ward" */
export const chargeName = (r: string) =>
  `${role(r)?.name ?? r} ${chargeKind(r)}`;
