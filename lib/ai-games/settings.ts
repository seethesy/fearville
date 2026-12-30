// The settings an AI game is started with. A game is its settings: the same
// ones, under the same build, play the same game choice for choice.
import { drawsFor } from '../game/cpu/draw.ts';
import { ARCHETYPES, SKILLS, type CpuSettings } from '../game/cpu/types.ts';
import {
  isStyle,
  scaled,
  shares,
  STYLE_PARTS,
  styleOf,
  type StorytellerStyle,
  type StyleWeights,
} from '../game/storyteller/styles.ts';
import { setupById, setupsFor } from '../game/storyteller/setups.ts';
import type { AskedSetup } from '../game/storyteller/deal.ts';
import { role, TEAM_NAMES, type Team } from '../game/types.ts';
import { requireThat as need, UserError } from '../http/response.ts';
import {
  drawCpus,
  isMixed,
  mixIssue,
  readMix,
  type CpuChoice,
  type Mix,
} from './mix.ts';
import {
  countsFor,
  pickedSetup,
  randomSet,
  rolesFor,
  roleSetIssue,
  type AiScript,
  type RoleSet,
} from './role-sets.ts';

export type SeatSettings = {
  name: string;
  avatar: string;
  /** The role this seat must hold, or '' for one drawn from the set. */
  role: string;
  cpu: CpuSettings;
};
/** A seat as an admin set it: how it plays may be drawn for each game. */
export type SeatChoice = Omit<SeatSettings, 'cpu'> & { cpu: CpuChoice };
export type RoleSettings =
  /** A new legal set for every game, drawn by its seed. */
  | { from: 'random' }
  /** One of the AI Storyteller's listed setups. */
  | { from: 'preset'; preset: string }
  | ({ from: 'picked' } & RoleSet);
export type GameSettings = {
  seed: string;
  script: AiScript;
  /** Seat 1 first. */
  seats: SeatSettings[];
  roles: RoleSettings;
  storyteller: StorytellerStyle;
};
/**
 * How much faster than at a real table the clock goes. Nobody can follow the
 * last one, which plays ten players in about half a minute.
 */
export const SPEEDS = [1, 2, 4, 8, 100] as const;
export type Speed = (typeof SPEEDS)[number];
export const FAST = 100 satisfies Speed;
export const speedName = (speed: number) =>
  speed === FAST ? 'Fast' : `${speed}x`;
export const MOST_GAMES = 100;
/** The most sets that are added to the queue with one press. */
export const MOST_SETS = 20;
/** The most games there may be to play, over all the runs in the queue. */
export const MOST_QUEUED = 2000;
/**
 * The most runs played side by side. Each has a thread of its own and rests
 * between two moments; it is a limit on what the server spends in a night.
 */
export const MOST_LANES = 5;
/** What an admin starts: `games` games with the same settings. */
export type RunSettings = Omit<GameSettings, 'seed' | 'seats'> & {
  seats: SeatChoice[];
  /** How many of each kind of player the table is to have. */
  mix?: Mix;
  speed: Speed;
  games: number;
  /** The seeds of older games, to play their deals again in this order. */
  seeds?: string[];
};
/** The seed of game `place` of a run: an older one's, or one of its own. */
export const seedOf = (
  run: string,
  place: number,
  { seeds }: Pick<RunSettings, 'seeds'>,
): string =>
  seeds?.[place - 1] ?? `${run.replaceAll('-', '').slice(0, 10)}-${place}`;
/** The settings of one game of a run: what was left open is drawn here. */
export function gameOf(
  { speed: _, games: __, seeds: ___, mix, ...run }: RunSettings,
  seed: string,
): GameSettings {
  const cpus = drawCpus(
    run.seats.map((s) => s.cpu),
    mix,
    seed,
  );
  return {
    ...run,
    seed,
    seats: run.seats.map((s, i) => ({ ...s, cpu: cpus[i] })),
  };
}

/** The players, in seat order. A table takes as many as it has seats. */
export const CPU_NAMES = [
  'Mara',
  'Bram',
  'Ilse',
  'Oskar',
  'Wren',
  'Juno',
  'Tobias',
  'Petra',
  'Anselm',
  'Nell',
  'Corin',
  'Vesna',
  'Hugo',
  'Tilda',
  'Emil',
  'Rosa',
  'Linus',
  'Greta',
  'Ivo',
  'Sabine',
];
const PICTURES = ['witch', 'wizard', 'scarf', 'horned'];
const COLORS = [
  'rose',
  'periwinkle',
  'sea',
  'moss',
  'lilac',
  'gold',
  'ember',
  'sky',
];
/** Where the Hunches slider stands until it is moved. */
export const HUNCHES_AT_FIRST = 20;
/** Seat `n` as a new game offers it, from 0. */
export const defaultSeat = (i: number): SeatChoice => ({
  name: CPU_NAMES[i],
  avatar: `${PICTURES[i % PICTURES.length]}:${COLORS[(i * 3 + Math.floor(i / 8)) % COLORS.length]}`,
  role: '',
  cpu: {
    archetype: '',
    skill: '',
    hunches: HUNCHES_AT_FIRST,
    randomness: 0,
  },
});

/** Why these roles cannot be dealt to these seats, or ''. */
export function rolesIssue(
  script: AiScript,
  seats: readonly Pick<SeatSettings, 'role'>[],
  roles: RoleSettings,
): string {
  const players = seats.length;
  const counts = countsFor(script, players);
  const fixed = seats.map((s) => s.role).filter(Boolean);
  if (roles.from === 'random') {
    // The rest is drawn, so only what is fixed to a seat can be wrong.
    if (!counts)
      return roleSetIssue(script, players, { roles: [], curses: [] });
    const allowed = rolesFor(script, players).map((r) => r.id);
    const stray = fixed.find((id) => !allowed.includes(id));
    if (stray)
      return `${role(stray)?.name ?? 'That role'} cannot be in this game.`;
    for (const team of Object.keys(counts.teams) as Team[]) {
      const n = fixed.filter((id) => role(id)?.team === team).length;
      if (n > counts.teams[team])
        return `${TEAM_NAMES[team]}: ${n} picked, ${counts.teams[team]} needed.`;
    }
  } else {
    const set = setOf(script, players, roles);
    if (!set) return 'Choose a preset for this many players.';
    const issue = roleSetIssue(script, players, set);
    if (issue) return issue;
    const missing = fixed.find((id) => !set.roles.includes(id));
    if (missing)
      return `${role(missing)?.name ?? 'That role'} is on a seat but not among the roles.`;
  }
  return new Set(fixed).size === fixed.length
    ? ''
    : 'Two seats cannot hold the same role.';
}
function setOf(
  script: AiScript,
  players: number,
  roles: Exclude<RoleSettings, { from: 'random' }>,
): RoleSet | null {
  if (roles.from === 'picked') return roles;
  const preset = setupsFor(players, script).find((s) => s.id === roles.preset);
  return preset
    ? { roles: [...preset.roles], curses: [...preset.curses] }
    : null;
}

/** What the AI Storyteller is asked to deal and how it is to score. */
export function askedOf(
  s: GameSettings,
): AskedSetup & { scored: boolean; weights?: ReturnType<typeof shares> } {
  const issue = rolesIssue(s.script, s.seats, s.roles);
  if (issue) throw new UserError(issue);
  const kept = s.seats.map((x) => x.role).filter(Boolean);
  let n = 0;
  const draw = drawsFor(s.seed, 'roles');
  const set =
    s.roles.from === 'random'
      ? randomSet(s.script, s.seats.length, () => draw(String(n++)), kept)
      : setOf(s.script, s.seats.length, s.roles);
  if (!set) throw new UserError('These roles cannot be dealt.');
  const listed = s.roles.from === 'preset' ? setupById(s.roles.preset) : null;
  const { weights } = s.storyteller;
  return {
    setup: listed ?? pickedSetup(set),
    fixed: Object.fromEntries(
      s.seats.flatMap((x, i) => (x.role ? [[i + 1, x.role]] : [])),
    ),
    scored: !!weights,
    ...(weights && { weights: shares(weights) }),
  };
}

// ------------------------------------------------------- what is sent in

type Fields = Record<string, unknown>;
const fields = (v: unknown): Fields =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Fields) : {};
const texts = (v: unknown): string[] => {
  need(
    Array.isArray(v) && v.length <= 40 && v.every((x) => typeof x === 'string'),
    'Choose the roles again.',
  );
  return v as string[];
};
function readSeat(v: unknown, i: number): SeatChoice {
  const s = fields(v);
  const cpu = fields(s.cpu);
  const base = defaultSeat(i);
  need(
    ['', ...ARCHETYPES].some((a) => a === cpu.archetype),
    `Choose how ${base.name} plays.`,
  );
  need(
    ['', ...SKILLS].some((x) => x === cpu.skill),
    `Choose how well ${base.name} plays.`,
  );
  // A set of games from before there were hunches has Randomness alone, and is
  // played by it.
  const old = cpu.hunches === undefined;
  const given = Number(old ? cpu.randomness : cpu.hunches);
  need(
    Number.isInteger(given) && given >= 0 && given <= 100,
    `${old ? 'Randomness' : 'Hunches'} is a whole number from 0 to 100.`,
  );
  return {
    ...base,
    role: typeof s.role === 'string' ? s.role : '',
    cpu: {
      archetype: cpu.archetype as CpuChoice['archetype'],
      skill: cpu.skill as CpuChoice['skill'],
      ...(old ? { randomness: given } : { hunches: given, randomness: 0 }),
    },
  };
}
function readRoles(v: unknown): RoleSettings {
  const r = fields(v);
  if (r.from === 'random') return { from: 'random' };
  if (r.from === 'preset' && typeof r.preset === 'string')
    return { from: 'preset', preset: r.preset };
  need(r.from === 'picked', 'Choose the roles.');
  return { from: 'picked', roles: texts(r.roles), curses: texts(r.curses) };
}
function readStyle(v: unknown): StorytellerStyle {
  const s = fields(v);
  if (isStyle(s.style)) return styleOf(s.style);
  need(s.style === 'custom', 'Choose a style for the AI Storyteller.');
  const given = fields(s.weights);
  const weights = scaled(
    Object.fromEntries(
      STYLE_PARTS.map((p) => [p, Number(given[p])]),
    ) as StyleWeights,
  );
  need(weights, 'Give at least one part of the score a weight.');
  return { style: 'custom', weights };
}
/** The settings in a request, or a `UserError` that says what is wrong. */
export function readRun(input: unknown): RunSettings {
  const v = fields(input);
  need(
    v.script === 'horrors' || v.script === 'horrorsPlus',
    'Choose Standard or Plus.',
  );
  need(
    Array.isArray(v.seats) && v.seats.length <= CPU_NAMES.length,
    'Choose how many players there are.',
  );
  const seats = (v.seats as unknown[]).map(readSeat);
  const roles = readRoles(v.roles);
  const mix = readMix(v.mix, seats.length);
  need(mix, 'Choose the table mix again.');
  const issue =
    rolesIssue(v.script, seats, roles) ||
    mixIssue(
      seats.map((s) => s.cpu),
      mix,
    );
  need(!issue, issue);
  need(
    SPEEDS.some((x) => x === v.speed),
    'Choose a speed.',
  );
  need(
    Number.isInteger(v.games) &&
      Number(v.games) >= 1 &&
      Number(v.games) <= MOST_GAMES,
    `Start 1 to ${MOST_GAMES} games at a time.`,
  );
  return {
    script: v.script,
    seats,
    ...(isMixed(mix) && { mix }),
    roles,
    storyteller: readStyle(v.storyteller),
    speed: v.speed as Speed,
    games: Number(v.games),
  };
}
