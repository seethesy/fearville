// While the Celestial lives, no other Good player dies by day. Evil learns on
// the first night whether one is in play, and an executed Celestial makes a
// Villager Drunk.
import { alignment, evil, healthy, tell } from '../engine/shared.ts';
import { celestialLine, keepStartInformation } from '../introductions.ts';
import { messageCard, words } from '../message-card.ts';
import { roleNow } from '../rules/identity.ts';
import { team } from '../rules/shared.ts';
import type { DeathItem, Game, Player } from '../types.ts';

/** Why somebody outlives a death by day, for the Storyteller. */
export const CELESTIAL = 'the Celestial';
/** Tables with no introductions on the first night. */
const NO_INTRODUCTIONS = 7;

/** Whether this player is the Celestial today, with an ability that works. */
export const isWorkingCelestial = (g: Game, p: Player) =>
  p.role === 'celestial' && roleNow(g, p) === p.role && healthy(p);

/** Whether a Celestial keeps this Good player from dying by day. */
export const keptByCelestial = (g: Game, v: Player, d: DeathItem) =>
  !d.night &&
  alignment(v) === 'good' &&
  g.players.some(
    (q) => q.id !== v.id && q.alive && !q.departed && isWorkingCelestial(g, q),
  );

/** Villagers an executed Celestial may make Drunk: uncursed and alive. */
export const celestialDrunkOptions = (g: Game, v: Player) =>
  g.players.filter(
    (q) =>
      q.id !== v.id &&
      q.alive &&
      !q.departed &&
      team(q.role) === 'townsfolk' &&
      !q.curse,
  );

/**
 * At a table too small for introductions, each Evil player is told whether a
 * Celestial is in play, and nothing about the others.
 */
export function tellEvilOfCelestial(g: Game, now: number) {
  if (g.night !== 1 || g.players.length >= NO_INTRODUCTIONS) return;
  const text = celestialLine(g);
  for (const p of g.players.filter((p) => evil(p) && !p.departed)) {
    tell(g, p.id, text, messageCard('The Celestial', [words(text)]), now);
    keepStartInformation(g, p.id, 'celestial', text);
  }
}
