import type { Game } from '../types.ts';
import { NIGHT_SKIPPED } from '../dawn-news.ts';
import { hmsDawn } from '../rules/dawn.ts';
import { carryFear } from '../rules/night.ts';
import { hms } from '../rules/shared.ts';
import { openDay } from './morning.ts';
import { log, message } from './shared.ts';

/** What was to happen on the night nobody plays happens on the next one. */
function putOff(g: Game) {
  const s = hms(g);
  const night = g.night;
  // What the Solar Eclipse left on a player who has died since is over.
  const over = (fear: { player: string; night: number }) =>
    s.eclipsed?.some(
      (e) => e.player === fear.player && e.night === fear.night - 1,
    );
  for (const fear of s.fearUntilDawn ?? [])
    if (fear.night >= night && !over(fear)) fear.night++;
  if (s.infected?.night === night - 1) s.infected.night = night;
  for (const { next } of Object.values(s.oracle ?? {}))
    if (next?.night === night) next.night++;
  if (g.rite?.infoNight === night) g.rite.infoNight++;
}

/**
 * The night that has just begun is skipped: nobody chooses, visits or dies,
 * no Night Rite opens, and dawn comes at once. Whatever waited for the next
 * dawn happens now; the rest waits for the next night. Everyone hears that
 * the night passed, and nobody is named.
 */
export function skipNight(g: Game, at: number) {
  putOff(g);
  delete hms(g).skipNight;
  g.nightChoiceTasks = [];
  carryFear(g);
  const news = hmsDawn(g, at, false);
  message(g, 'all', NIGHT_SKIPPED, at);
  log(g, NIGHT_SKIPPED, at, true);
  openDay(g, at, { ...news, skipped: true });
}
