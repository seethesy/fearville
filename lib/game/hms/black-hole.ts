// The Black Hole: whom it chooses count as Sinful while it works
// (`isSinful` in rules/identity.ts reads the record kept here).
import type { ResolveAbilityContext } from '../engine/script.ts';
import { listed } from '../listed.ts';
import { playersPart } from '../message-card.ts';
import { hms } from '../rules/shared.ts';
import type { Game, Player } from '../types.ts';

/** Whether this Black Hole still has its one choice to make. A table saved
 * before the choice existed never asks for it. */
export const mayPull = (g: Game, p: Player) => {
  const s = hms(g);
  return (
    s.startPlayers !== undefined &&
    !s.blackHoles?.some((x) => x.player === p.id)
  );
};

/** The choice is made, whatever it comes to. An impaired Black Hole's works
 * once it recovers. They are told only whom they chose. */
export function resolveBlackHole(
  g: Game,
  { s, p, H, told, send }: ResolveAbilityContext,
): string {
  (s.blackHoles ??= []).push({ player: p.id, targets: H.map((q) => q.id) });
  const names = listed(told.map((q) => q.name));
  send(
    `You chose ${names}.`,
    [playersPart(told, 'You chose')],
    [names, [playersPart(told)]],
  );
  return `The Black Hole chooses ${listed(H.map((q) => q.name))}: a Villager among them is Sinful while the Black Hole lives and is not feared.`;
}

/** A choice the Storyteller skipped is not asked for again. */
export function closeBlackHoles(g: Game) {
  for (const p of g.players)
    if (g.done.includes(`blackhole:${p.id}`) && mayPull(g, p))
      (hms(g).blackHoles ??= []).push({ player: p.id, targets: [] });
}
