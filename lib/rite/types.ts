export const PATTERNS = {
  board: 'Escape Fearville',
  grid: 'The Sphinx’s Riddles',
  ritual: 'Ritual of Divination',
  lab: 'Alchemist’s Laboratory',
} as const;
export type Pattern = keyof typeof PATTERNS;
/** Each puzzle's short name, for tables, chips and other tight places. */
export const PATTERN_SHORT: Record<Pattern, string> = {
  board: 'Escape',
  grid: 'Riddles',
  ritual: 'Ritual',
  lab: 'Alchemy',
};
/**
 * The vigils' names, in order: each one's puzzle (its short name with
 * `short`), numbered when two vigils share a puzzle ("Escape 1", "Escape 2").
 */
export function vigilNames(vigils: { kind: Pattern }[], short = false) {
  const names = short ? PATTERN_SHORT : PATTERNS;
  return vigils.map((v, i) => {
    const same = vigils.filter((w) => w.kind === v.kind);
    return same.length > 1
      ? `${names[v.kind]} ${vigils.slice(0, i + 1).filter((w) => w.kind === v.kind).length}`
      : names[v.kind];
  });
}
export type RiteConfig = {
  timed?: boolean;
  enabled: boolean;
  patterns: Pattern[];
  opensNight: number;
  threshold: number;
  lockSeconds: number;
  windowSeconds: number;
  ritualFirstNight: number;
  forgedPerEvil: number;
  notifyCompletion: boolean;
};
export const DEFAULT_CONFIG: RiteConfig = {
  timed: false,
  enabled: false,
  patterns: ['board', 'grid', 'ritual', 'lab'],
  opensNight: 2,
  threshold: 0.5,
  lockSeconds: 30,
  windowSeconds: 90,
  ritualFirstNight: 3,
  forgedPerEvil: 1,
  notifyCompletion: true,
};
export type Block = {
  id: string;
  kind: 'carriage' | 'wood' | 'crates' | 'car' | 'tree' | 'brick' | 'coach';
  x: number;
  y: number;
  len: 2 | 3;
  horiz: boolean;
  key?: boolean;
};
/** Squares along each side of an Escape board. */
export const BOARD_SIZES = [5, 6, 7] as const;
export type BoardSize = (typeof BOARD_SIZES)[number];
export type Vial = {
  id: string;
  shape: number;
  layers: number[];
  /** How many units it holds: 4 when absent. The same for a whole board. */
  units?: number;
};
/**
 * What a case is about: as many suspects as places and activities. Absent on
 * a case saved without one, which has all five suspects and places, the first
 * five activities and no killing.
 */
export type CaseScope = {
  suspects: number[];
  /** Side by side along the street, west to east. */
  places: number[];
  activities: number[];
  /** Where the killing happened, shown from the start. */
  scene?: number;
};
export type Triple = { character: number; location: number; activity: number };
export type Fact = {
  a: 'character' | 'location' | 'activity';
  x: number;
  b: 'character' | 'location' | 'activity';
  ys: number[];
  not?: boolean;
};
// Entities of The Sphinx's Riddles. Locations stand in LOCATIONS order along
// one street, west (0) to east (4), which relational clues refer to.
export type Ent = { cat: 'character' | 'location' | 'activity'; id: number };
export type Logic =
  | { t: 'is' | 'not'; a: Ent; b: Ent }
  | { t: 'oneOf' | 'none'; a: Ent; bs: Ent[] }
  | { t: 'set'; as: Ent[]; bs: Ent[] }
  | { t: 'distinct'; es: Ent[] }
  | { t: 'and' | 'xor' | 'if'; p: Logic; q: Logic }
  | {
      t: 'rel';
      a: Ent;
      b: Ent;
      r: 'next' | 'apart' | 'west' | 'westBy' | 'gap';
      n?: number;
    }
  | { t: 'at'; a: Ent; ps: number[] };
export type Clue = {
  id: string;
  // Legacy clue cards (games dealt before the varied riddles) carry facts.
  facts?: Fact[];
  logic?: Logic;
  pattern?: string;
  text: string;
  holder: string;
  revealNight: number;
  forged?: boolean;
};
export type ControlName =
  | 'candles'
  | 'offerings'
  | 'chalice'
  | 'dial'
  | 'incense';
export type Altar = { control: ControlName; value: number }[];
export type Page = {
  control: ControlName;
  entries: { symbols: number[]; value: number }[];
};
export type RitualRule = {
  control: ControlName;
  kind: 'shift' | 'mirror' | 'link';
  amount?: number;
  source?: ControlName;
};
export type Ritual = {
  performer: string;
  omensHolder: string;
  keeper: string;
  controls: ControlName[];
  target: Altar;
  altar: Altar;
  omens: number[][];
  rules?: RitualRule[];
  decoys?: number[][];
  attempts: { night: number; ok: boolean }[];
  doneNight?: number;
};
export type Turn = {
  order: string[];
  cursor: number;
  start: number;
  deadline: number;
  snapshots: Record<string, Block[] | Vial[]>;
  log: { player: string; at: number; kind: string; detail?: string }[];
  token: string;
  vote?: {
    id: string;
    kind: 'undo' | 'reset';
    caller: string;
    deadline: number;
    ballots: Record<string, boolean>;
  };
  voteResult?: { id: string; passed: boolean };
  ruined?: string;
};
export type BoardState = {
  type: 'board';
  /** Absent on a board saved with no size of its own: 6 by 6 (`boardSize`). */
  size?: BoardSize;
  blocks: Block[];
  original: Block[];
  nightStart?: Block[];
  par: number;
  distance?: number | null;
  solved: boolean;
  turn?: Turn;
};
export type LabState = {
  type: 'lab';
  vials: Vial[];
  original: Vial[];
  nightStart: Vial[];
  par: number;
  distance?: number | null;
  solved: boolean;
  history: { night: number; before: Vial[]; from: string; to: string }[];
  turn?: Turn;
};
export type GridState = {
  type: 'grid';
  scope?: CaseScope;
  solution: Triple[];
  clues: Clue[];
  placements: Record<string, Triple[]>;
  submissions: Record<string, Triple[]>;
};
export type RitualState = {
  type: 'ritual';
  book: Page[];
  rituals: Record<string, Ritual>;
};
export type Squad = {
  id: string;
  kind: Pattern;
  members: string[];
  completeNight?: number;
  state: BoardState | LabState | GridState | RitualState;
};
export type Plan = { id: string; kind: Pattern; members: string[] };
/** How many vigils a table needs: as many as a Shuffle makes. */
export function vigilCount(players: number) {
  return Math.max(1, Math.round(players / 3));
}
/** The patterns a team of `size` can play: Divination needs exactly three. */
export function fittingPatterns(patterns: Pattern[], size: number) {
  return patterns.filter((k) => k !== 'ritual' || size === 3);
}
/**
 * The vigils with each one whose pattern is not among `patterns` moved to one
 * that is and that fits its team. The teams stay as placed. An empty vigil
 * counts as a team of `emptySize`.
 */
export function movePlans(
  plans: Plan[],
  patterns: Pattern[],
  emptySize = 0,
): Plan[] {
  if (!patterns.length) return plans;
  return plans.map((p, i) => {
    if (patterns.includes(p.kind)) return p;
    const fits = fittingPatterns(patterns, p.members.length || emptySize);
    const list = fits.length ? fits : patterns;
    return { ...p, kind: list[i % list.length] };
  });
}
/**
 * Saved vigils plus empty ones up to `vigilCount`, for the Storyteller to fill
 * seat by seat. New vigils take the enabled patterns in order, with
 * Divination only where the team would be three; a vigil whose pattern was
 * turned off moves to one that is on. Nobody is placed here.
 */
export function vigilSlots(
  plans: Plan[],
  players: number,
  patterns: Pattern[],
): Plan[] {
  if (!patterns.length) return plans;
  const count = vigilCount(players),
    size = Math.floor(players / count),
    extra = players % count;
  const slots = movePlans(plans, patterns, size);
  for (let i = slots.length; i < count; i++) {
    const fits = fittingPatterns(patterns, size + Number(i < extra));
    const list = fits.length ? fits : patterns;
    let n = i + 1;
    while (slots.some((p) => p.id === `vigil-${n}`)) n++;
    slots.push({
      id: `vigil-${n}`,
      kind: list[i % list.length],
      members: [],
    });
  }
  return slots;
}
export type RiteState = {
  generation?: import('./generation-settings.ts').NightGeneration;
  config: RiteConfig;
  seed: string;
  epoch: string;
  status: 'dormant' | 'open' | 'complete';
  plans: Plan[];
  squads: Squad[];
  prepared?: Record<string, BoardState | LabState>;
  preparing?: Record<string, number>;
  pendingRedeal?: string[];
  timerless?: boolean;
  lockUntil?: number;
  windowEnd?: number;
  resolvedNight: number;
  completedNight?: number;
  infoNight?: number;
  refreshPlayers?: string[];
  rewardApplied?: boolean;
};
