import type { Game, Player } from '../types.ts';
import { hms, roleName } from '../rules/shared.ts';
import { log } from '../engine/shared.ts';
export function winTraveler(g: Game, p: Player, now: number, why: string) {
  const s = hms(g);
  s.travelerWins ??= [];
  if (s.travelerWins.includes(p.id)) return;
  s.travelerWins.push(p.id);
  log(
    g,
    `${p.name} (${roleName(p.role)}) meets their win condition: ${why}.`,
    now,
  );
}
