import type { Game, NightChoice, Player } from '../types.ts';
import { hms, isGood, livingNeighbors, ok } from '../rules/shared.ts';
import { mediumLands } from './abilities.ts';

type Final = (task: { key: string }) => boolean;

/**
 * Whom a Medium's choice reaches. Three things that come before the Medium's
 * slot can still make it fail: the plague, known as the night begins; an
 * executed Nightmare who haunts the Medium and sends the visit to a living
 * player; and a Sunspot beside them who chooses them. A choice of those two
 * counts once it is `final`, and until then the Medium's reaches nobody yet.
 */
export function mediumReaches(
  g: Game,
  medium: Player,
  choice: NightChoice,
  final: Final,
): Player | undefined {
  const target = g.players.find((p) => p.id === choice.target);
  if (!target || !mediumLands(g, target)) return;
  if (!ok(medium) || plagueFears(g, medium)) return;
  if (redirected(g, medium, final) !== '') return;
  for (const t of g.nightChoiceTasks ?? []) {
    if (t.role !== 'sunspot') continue;
    const sunspot = g.players.find((p) => p.id === t.player);
    if (!sunspot || !ok(sunspot)) continue;
    if (!livingNeighbors(g, sunspot).some((q) => q.id === medium.id)) continue;
    const sent = g.nightChoices?.[t.key];
    if (!sent || !final(t)) return;
    const moved = redirected(g, sunspot, final);
    if (moved === null || (moved || sent.target) === medium.id) return;
  }
  return target;
}
/** The plague fears the Good living neighbors of last night's infected. */
function plagueFears(g: Game, p: Player) {
  const infected = hms(g).infected;
  const victim =
    infected?.night === g.night - 1 &&
    g.players.find((q) => q.id === infected.target && q.alive);
  return (
    !!victim &&
    isGood(p) &&
    livingNeighbors(g, victim).some((q) => q.id === p.id)
  );
}
/**
 * Where the Nightmare sends this player's visit tonight: a player, '' for
 * nowhere else, or null while that is not settled.
 */
function redirected(g: Game, p: Player, final: Final) {
  const nightmare = hms(g).nightmare;
  if (nightmare?.bound !== p.id) return '';
  const task = g.nightChoiceTasks?.find((t) => t.role === 'nightmare');
  if (!task) return '';
  const sent = g.nightChoices?.[task.key];
  if (!sent || !final(task)) return null;
  return sent.pass ? '' : sent.target;
}
