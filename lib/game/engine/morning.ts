import { uuid, type Game } from '../types.ts';
import type { DawnNews } from '../dawn-news.ts';
import { setPhase } from './phase.ts';

/** The day begins: everyone learns who died in the night, and Discovery
 * opens. What waits for morning has happened already. */
export function openDay(g: Game, now: number, news?: DawnNews) {
  const dead = g.players.filter((p) => !p.alive && p.nightDeath === g.night);
  g.dawnAnnouncement = {
    id: uuid(),
    night: g.night,
    playerIds: dead.map((p) => p.id),
    names: dead.map((p) => p.name),
    ...news,
  };
  g.players.forEach((p) => {
    p.publicAlive = p.alive;
    p.protected = false;
  });
  g.day = g.night;
  g.nominees = [];
  g.nominators = [];
  g.ballots = [];
  g.execution = '';
  setPhase(g, 'discovery', now);
}
