import {
  HOF_OTHER,
  isHorrorsScript,
  type Game,
  type Player,
} from '../types.ts';
import { hms, actsAs } from '../rules/shared.ts';
export * from '../rules/identity.ts';
export const isHof = (g: Game) => isHorrorsScript(g.script);

// Day abilities. A woken player may use them the day after the
// Medium visits: the Vigilante's declaration and the Magistrate's pardon
//.
export const HOF_DAY_ABILITIES = ['vigilante', 'magistrate'];
// Once-per-game abilities that p.used marks as spent. A woken player may use
// an unused one (which spends it), never a spent one.
export const HOF_ONCE = ['vigilante', 'magistrate', 'exorcist', 'hexer'];
// Abilities the Medium can wake: every night ability with a slot after the
// first night, and the day abilities. Starting abilities (night 1 only) and
// on-death abilities (Hunter, Banshee) do nothing.
export const wakeable = (r: string) =>
  HOF_OTHER.includes(r) || HOF_DAY_ABILITIES.includes(r);
// A dead player the Medium woke can use their ability as if alive from the
// Medium's slot until the end of the next day. They stay dead in
// every other way: no living vote, can't be nominated, never counted alive
// for wins. Use this beside p.alive wherever an ability checks it.
export function isWoken(g: Game, p: Player) {
  const w = g.hms?.woken;
  return (
    isHof(g) &&
    !!w &&
    w.target === p.id &&
    w.night === g.night &&
    !p.alive &&
    !p.departed
  );
}
// True when waking this player gives them an ability to use: a wakeable
// role (either role of a Fractured player) whose once-per-game use is not
// spent.
export function wakesAbility(p: Player) {
  const ids =
    p.curse === 'fractured' && p.fractured
      ? [p.role, p.fractured]
      : [actsAs(p)];
  return ids.some((r) => wakeable(r) && !(HOF_ONCE.includes(r) && p.used));
}
// ---------------------------------------------------------------- tasks

export function canAct(g: Game, p: Player, r: string) {
  if (!p.alive && !(isWoken(g, p) && wakeable(r))) return false;
  if (r === 'mortician' || r === 'hofmedium')
    return hms(g).nightStartDead.length > 0;
  if (r === 'psychic') return g.players.some((q) => q.id !== p.id && q.alive);
  // Once-per-game night abilities; the Night Rite reward resets
  // p.used.
  if (r === 'exorcist' || r === 'hexer') return !p.used;
  return true;
}
