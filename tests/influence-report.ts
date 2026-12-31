// The report on public influence, for the script that writes it and the
// test that keeps it current, and the larger run it quotes.
import { existsSync, readFileSync } from 'node:fs';
import { evaluate } from '../lib/game/signals/evaluate.ts';
import {
  chanceReport,
  pairRow,
  recordedPairs,
  stands,
  type ChanceRow,
  type InfluenceRecord,
  type PairRow,
} from '../lib/game/signals/influence-record.ts';
import {
  gateReport,
  influenceHead,
  NEEDED_CHOICES,
  pairReport,
  recordNote,
  releaseGates,
  shadowReport,
  type Gate,
  type PairedGame,
  type TrialGroup,
} from '../lib/game/signals/influence-report.ts';
import { measures } from '../lib/game/signals/report.ts';
import { labelRoles, people } from './claims-report.ts';
import { play, type Trial, type TrialOptions } from './signals-trial.ts';

/** Games of each kind that the report plays each time it is written. */
export const TRIAL_GAMES = 12;
/** Players in every game: the most a table with a Night Rite can have. */
const SEATS = 10;
/** The larger run: games at each chance, and matched pairs of each script. */
export const CHANCE_GAMES = 200;
export const PAIR_GAMES = 500;
const CHANCES = [0.25, 0.5, 0.75, 1];
const RECORD_COMMAND =
  'node --experimental-strip-types scripts/generate-influence-report.mjs record';

const SCRIPTS = [
  { name: 'Standard', script: 'horrors' },
  { name: 'Plus', script: 'horrorsPlus' },
] as const;
const KINDS = [
  ...SCRIPTS.map((s) => ({ ...s, refresh: false })),
  ...SCRIPTS.map((s) => ({
    ...s,
    name: `${s.name}, every night`,
    refresh: true,
  })),
];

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
const playedTwice = (heard: Trial, o: TrialOptions): PairRow => {
  const moved = play({ ...o, influence: true });
  return pairRow({
    alone: paired(heard),
    with: paired(moved),
    same: same(heard, moved),
  });
};
function byChance(o: TrialOptions): ChanceRow {
  const t = play(o);
  const later = t.scenes.filter((s) => s.category !== 'first-night');
  const count = (of: (s: (typeof later)[number]) => boolean) =>
    later.filter(of).length;
  return [
    Number(t.won),
    later.length,
    count((s) => s.impaired),
    count((s) => s.lean.why === 'kept' || s.lean.why === 'changed'),
    count((s) => s.lean.why === 'changed'),
  ];
}

/** One game of the larger run, by its place in the record. */
export type RecordJob = {
  kind: 'chance' | 'pair';
  group: number;
  game: number;
};
const chanceGroups = SCRIPTS.flatMap(({ name, script }) =>
  CHANCES.map((chance) => ({ name, script, chance })),
);
export const recordJobs = (
  chances = CHANCE_GAMES,
  pairs = PAIR_GAMES,
): RecordJob[] => [
  ...chanceGroups.flatMap((_, group) =>
    Array.from({ length: chances }, (_, game) => ({
      kind: 'chance' as const,
      group,
      game,
    })),
  ),
  ...SCRIPTS.flatMap((_, group) =>
    Array.from({ length: pairs }, (_, game) => ({
      kind: 'pair' as const,
      group,
      game,
    })),
  ),
];
export function playJob({ kind, group, game }: RecordJob): ChanceRow | PairRow {
  const seed = 'trial-' + (game + 1);
  if (kind === 'chance') {
    const { script, chance } = chanceGroups[group];
    return byChance({ seed, script, rite: chance, seats: SEATS });
  }
  const o = {
    seed,
    script: SCRIPTS[group].script,
    refresh: true,
    seats: SEATS,
  };
  return playedTwice(play(o), o);
}
/** The record of what every job came to, in the order of `jobs`. */
export function recordOf(
  jobs: readonly RecordJob[],
  rows: readonly (ChanceRow | PairRow)[],
): InfluenceRecord {
  const of = (kind: RecordJob['kind'], group: number) =>
    rows.filter((_, i) => jobs[i].kind === kind && jobs[i].group === group);
  return {
    command: RECORD_COMMAND,
    seats: SEATS,
    chances: chanceGroups.map(({ name, chance }, i) => ({
      name,
      chance,
      games: of('chance', i) as ChanceRow[],
    })),
    pairs: SCRIPTS.map(({ name }, i) => ({
      name,
      pairs: of('pair', i) as PairRow[],
    })),
  };
}
export const RECORD = new URL('fixtures/influence-runs.json', import.meta.url);
const recorded = (): InfluenceRecord =>
  existsSync(RECORD)
    ? (JSON.parse(readFileSync(RECORD, 'utf8')) as InfluenceRecord)
    : recordOf([], []);

/** Plays the games of the report, and the first of the larger run again. */
export function trials(games: number): {
  shadow: TrialGroup[];
  again: Pick<InfluenceRecord, 'chances' | 'pairs'>;
} {
  const shadow: TrialGroup[] = [];
  const pairs: InfluenceRecord['pairs'] = [];
  for (const { name, script, refresh } of KINDS) {
    const group: TrialGroup['games'][number][] = [];
    const twice: PairRow[] = [];
    for (let i = 1; i <= games; i++) {
      const o: TrialOptions = {
        seed: 'trial-' + i,
        script,
        refresh,
        seats: SEATS,
      };
      const heard = play(o);
      group.push({
        seed: o.seed,
        scenes: heard.scenes,
        observations: heard.observations,
        messages: heard.events.filter((e) => e.type === 'say').length,
        unchanged: same(heard, play({ ...o, listen: false })),
      });
      if (refresh) twice.push(playedTwice(heard, o));
    }
    shadow.push({ name, games: group });
    if (refresh)
      pairs.push({
        name: SCRIPTS.find((s) => s.script === script)!.name,
        pairs: twice,
      });
  }
  // The surest win is the one that gives the most to compare.
  const chances = chanceGroups.flatMap(({ name, chance }, group) =>
    chance === 1
      ? [
          {
            name,
            chance,
            games: Array.from(
              { length: games },
              (_, game) =>
                playJob({ kind: 'chance', group, game }) as ChanceRow,
            ),
          },
        ]
      : [],
  );
  return { shadow, again: { chances, pairs } };
}

export function influenceReport(games = TRIAL_GAMES): {
  text: string;
  gates: Gate[];
} {
  const { shadow, again } = trials(games);
  const record = recorded();
  const fresh = stands(record, again);
  const set = people();
  const { tallies } = evaluate(set ?? { matches: [] }, labelRoles);
  const gates = releaseGates({
    shadow,
    record: fresh ? record : null,
    sides: measures(set)
      ? { accusation: tallies.accusation, defense: tallies.defense }
      : null,
    playtests: false,
  });
  const text = [
    ...influenceHead,
    ...gateReport(gates),
    '',
    ...recordNote(record, fresh),
    ...chanceReport(record, NEEDED_CHOICES),
    '',
    ...pairReport(recordedPairs(record)),
    '',
    ...shadowReport(shadow),
    '',
  ].join('\n');
  return { text, gates };
}
