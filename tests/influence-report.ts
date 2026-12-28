// The report on public influence, for the script that writes it and the
// test that keeps it current.
import {
  influenceHead,
  shadowReport,
  type TrialGame,
  type TrialGroup,
} from '../lib/game/signals/influence-report.ts';
import { play, type TrialOptions } from './signals-trial.ts';

/** Games of each kind in the committed report. */
export const TRIAL_GAMES = 12;

function shadow(o: TrialOptions): TrialGame {
  const heard = play(o);
  const deaf = play({ ...o, listen: false });
  return {
    seed: o.seed,
    scenes: heard.scenes,
    observations: heard.observations,
    messages: heard.events.filter((e) => e.type === 'say').length,
    unchanged: JSON.stringify(heard.events) === JSON.stringify(deaf.events),
  };
}
const KINDS = [
  { name: 'Standard', script: 'horrors', refresh: false },
  { name: 'Plus', script: 'horrorsPlus', refresh: false },
  { name: 'Standard, won every day', script: 'horrors', refresh: true },
  { name: 'Plus, won every day', script: 'horrorsPlus', refresh: true },
] as const;

export function influenceReport(games = TRIAL_GAMES): string {
  const groups = KINDS.map(({ name, script, refresh }): TrialGroup => ({
    name,
    games: Array.from({ length: games }, (_, i) =>
      shadow({ seed: 'trial-' + (i + 1), script, refresh, seats: 10 }),
    ),
  }));
  return [...influenceHead, ...shadowReport(groups), ''].join('\n');
}
