// The report on public influence, for the script that writes it and the
// test that keeps it current.
import { evaluate } from '../lib/game/signals/evaluate.ts';
import {
  gateReport,
  influenceHead,
  pairReport,
  releaseGates,
  shadowReport,
  type Gate,
  type PairedGame,
  type PairGroup,
  type TrialGroup,
} from '../lib/game/signals/influence-report.ts';
import { measures } from '../lib/game/signals/report.ts';
import { labelRoles, people } from './claims-report.ts';
import { play, type Trial, type TrialOptions } from './signals-trial.ts';

/** Games of each kind in the committed report. */
export const TRIAL_GAMES = 12;

const KINDS = [
  { name: 'Standard', script: 'horrors', refresh: false },
  { name: 'Plus', script: 'horrorsPlus', refresh: false },
  { name: 'Standard, won every day', script: 'horrors', refresh: true },
  { name: 'Plus, won every day', script: 'horrorsPlus', refresh: true },
] as const;

const same = (a: Trial, b: Trial) =>
  JSON.stringify(a.events) === JSON.stringify(b.events);
function paired(t: Trial): PairedGame {
  const why = (...reasons: string[]) =>
    t.scenes.filter((s) => reasons.includes(s.lean.why)).length;
  const sound = t.clues.filter((c) => c.sound);
  return {
    good: t.good,
    minutes: t.length / 60_000,
    clues: sound.length,
    disputed: sound.filter((c) => c.disputed).length,
    weighed: why('kept', 'changed'),
    changed: why('changed'),
    faults: t.faults,
  };
}

/** Plays every game of the report. */
export function trials(games: number): {
  shadow: TrialGroup[];
  pairs: PairGroup[];
} {
  const shadow: TrialGroup[] = [];
  const pairs: PairGroup[] = [];
  for (const { name, script, refresh } of KINDS) {
    const group: TrialGroup['games'][number][] = [];
    const twice: PairGroup['pairs'][number][] = [];
    for (let i = 1; i <= games; i++) {
      const o: TrialOptions = {
        seed: 'trial-' + i,
        script,
        refresh,
        seats: 10,
      };
      const heard = play(o);
      group.push({
        seed: o.seed,
        scenes: heard.scenes,
        observations: heard.observations,
        messages: heard.events.filter((e) => e.type === 'say').length,
        unchanged: same(heard, play({ ...o, listen: false })),
      });
      if (!refresh) continue;
      const moved = play({ ...o, influence: true });
      twice.push({
        alone: paired(heard),
        with: paired(moved),
        same: same(heard, moved),
      });
    }
    shadow.push({ name, games: group, wonEveryDay: refresh });
    if (refresh) pairs.push({ name, pairs: twice });
  }
  return { shadow, pairs };
}

export function influenceReport(games = TRIAL_GAMES): {
  text: string;
  gates: Gate[];
} {
  const { shadow, pairs } = trials(games);
  const set = people();
  const { tallies } = evaluate(set ?? { matches: [] }, labelRoles);
  const gates = releaseGates({
    shadow,
    pairs,
    sides: measures(set)
      ? { accusation: tallies.accusation, defense: tallies.defense }
      : null,
    playtests: false,
  });
  const text = [
    ...influenceHead,
    ...gateReport(gates),
    '',
    ...shadowReport(shadow),
    '',
    ...pairReport(pairs),
    '',
  ].join('\n');
  return { text, gates };
}
