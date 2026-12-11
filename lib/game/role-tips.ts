import catalog from './role-tips.json' with { type: 'json' };
import { catalogScript } from './types/setup.ts';

// Keep the catalog as JSON so the iOS client can consume the same ordered data.
// Horrors Standard and Plus share the 'horrors' catalog.
export const ROLE_TIPS: Record<
  'horrors' | 'holyMoonStars',
  Record<string, string[]>
> = catalog;

export function roleTips(script: string, perceivedRole: string): string[] {
  return ROLE_TIPS[catalogScript(script)]?.[perceivedRole] ?? [];
}
