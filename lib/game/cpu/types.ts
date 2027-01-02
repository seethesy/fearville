// A CPU player: a seat played by coded rules. What it is given is what a
// person in that seat has: its own view of the table, what everybody at the
// table can see and hear, and what it remembers of both. No file in this
// folder may reach the game itself (tests/cpu-sight.test.ts): the table that
// seats the CPUs (lib/ai-games/match.ts) hands each its own view.
import type { GameView } from '../view.ts';

export const ARCHETYPES = [
  'Sleuth',
  'Leader',
  'Follower',
  'Quiet',
  'Bluffer',
  'Chaotic',
  'Breaker',
] as const;
export type Archetype = (typeof ARCHETYPES)[number];
/** Least able first. */
export const SKILLS = ['New', 'Casual', 'Skilled', 'Expert'] as const;
export type Skill = (typeof SKILLS)[number];
export type CpuSettings = {
  archetype: Archetype;
  skill: Skill;
  /**
   * How often, from 0 to 100, it acts on a hunch instead of the best option it
   * can see (hunch.ts). Missing in games set up to choose at random.
   */
  hunches?: number;
  /**
   * The chance, from 0 to 100, of a random legal choice. Only games that have
   * no `hunches` use it.
   */
  randomness: number;
};
/** Why a player does not take the best option they can see. */
export const HUNCHES = ['near', 'gut', 'first', 'follow', 'slip'] as const;
export type HunchKind = (typeof HUNCHES)[number];

/** The parts of a seat's own view a CPU reads. */
export type SeatView = Pick<
  GameView,
  | 'phase'
  | 'day'
  | 'night'
  | 'players'
  | 'character'
  | 'nightChoice'
  | 'glimpse'
  | 'active'
  | 'ballots'
  | 'leader'
  | 'messages'
  | 'controls'
  | 'roleDistribution'
>;
/**
 * The parts of the view of somebody with no seat: what the whole table
 * sees, and nothing a seat alone was told.
 */
export type OpenView = Pick<
  GameView,
  | 'script'
  | 'phase'
  | 'day'
  | 'night'
  | 'players'
  | 'ballots'
  | 'dawnAnnouncement'
  | 'cursedCount'
  | 'roleDistribution'
  | 'messages'
>;

/** What a night ability came to, as its player was told it. */
export type Result =
  | { ability: 'detective'; seats: [string, string]; yes: boolean }
  | { ability: 'judge'; seats: [string, string]; same: boolean }
  | {
      ability: 'hoflibrarian' | 'teacher';
      seats: [string, string];
      role: string;
    }
  | { ability: 'carpenter'; gap: number }
  | { ability: 'mayor'; roles: string[] }
  | { ability: 'watchman'; seat: string; visitors: string[] }
  | { ability: 'tracker'; seat: string; visited: string[] }
  | { ability: 'mortician'; seat: string; roles: string[] }
  | { ability: 'apothecary'; seat: string; yes: boolean }
  /** `curse` is '' when there was none. */
  | { ability: 'exorcist'; seat: string; curse: string }
  /** A visit that tells its player nothing. */
  | { ability: 'doctor' | 'bodydouble' | 'hofmedium'; seat: string };
/** A result and the night it is of. */
export type Learned = { night: number; result: Result };

/** What an accusation rests on, as it is said. */
export type Ground =
  /** An ability's result: whose, and of which night. */
  | { kind: 'result'; by: string; night: number }
  /** Claims that cannot all be true: theirs, or theirs and another's. */
  | { kind: 'clash'; with?: string }
  /** What they did when somebody was voted on. */
  | { kind: 'vote'; on: string }
  | { kind: 'tell'; tell: TellKind }
  /** They have not said what their role is. */
  | { kind: 'silent' }
  /** They keep talking to somebody alone. */
  | { kind: 'close'; to: string }
  | { kind: 'hunch' }
  /** Nothing but another player's accusation. */
  | { kind: 'voice'; of: string };

/** What players say of themselves: their role, and what a night told them. */
export type Fact =
  | { kind: 'role'; role: string }
  | { kind: 'result'; night: number; result: Result };
/** Everything one player can say to the table. */
export type Claim =
  | Fact
  /** What `by` told them in private, passed on. */
  | { kind: 'told'; by: string; fact: Fact }
  /** `ground` is missing in games from before a reason was given. */
  | {
      kind: 'accuse';
      target: string;
      of: 'horror' | 'evil';
      ground?: Ground;
    }
  /** For somebody: themselves, or another player. */
  | { kind: 'defend'; target: string }
  | { kind: 'ask'; target: string; about: 'role' | 'result' }
  /** Asks the town to execute them. */
  | { kind: 'dare' }
  /** How they plan to vote on somebody. */
  | { kind: 'vote'; target: string; yes: boolean };
/** Something the table could notice while a CPU player spoke (tells.ts). */
export type TellKind = 'slow' | 'changed' | 'detail' | 'eyes';
export type Spoken = {
  /** Its place in everything said this game, from 1. */
  n: number;
  day: number;
  by: string;
  claim: Claim;
  tell?: TellKind;
  /**
   * Everybody who was there, the speaker too, when it was said in private.
   * Missing for what the whole table heard.
   */
  with?: string[];
};
/** A line said in private, as each of those inside remembers it. */
export type Whispered = Spoken & {
  with: string[];
  /** How many lines the whole table had heard by then. */
  after: number;
};
/** What somebody is said to have claimed. */
export type Heard = Spoken & {
  /** Who passed it on, when it did not come from `by` themselves. */
  via?: string;
};
/** A private conversation that is going on. */
export type Room = { id: number; seats: string[] };

/** What everybody at the table knows for certain, kept as it happened. */
export type PublicRecord = {
  script: string;
  seats: { id: string; name: string; seat: number }[];
  /** How many of each team the setup holds. */
  counts: {
    good: number;
    /** How many of the Good players are cursed. */
    cursed: number;
    neutral: number;
    haunts: number;
    horrors: number;
  };
  deaths: {
    seat: string;
    /** The night or day it happened on. */
    n: number;
    at: 'night' | 'day';
    cause: 'night' | 'execution' | 'declaration';
  }[];
  ballots: {
    day: number;
    by: string;
    target: string;
    votes: Record<string, boolean | null>;
    /** Null until the count is public. */
    count: number;
    threshold: number;
  }[];
  /** Declarations made to the whole table, and what came of each. */
  declared: {
    day: number;
    by: string;
    what: 'kill' | 'pardon' | 'death';
    target: string;
    /** The role the words named, or ''. */
    role: string;
    worked: boolean | null;
  }[];
  /** What was said aloud. Nothing said in private is in here. */
  spoken: Spoken[];
  /** Who stands together in private now, as everybody can see. */
  rooms: Room[];
  /** Who was seen together: everybody inside each time somebody came in. */
  together: { day: number; seats: string[] }[];
};

/** What Evil players settled the last time they met (plot.ts). */
export type Plot = {
  day: number;
  /** Who was there. */
  seats: string[];
  /** Whom to push for execution that day, or ''. */
  push: string;
  /** Which of them the town suspects most, or '' when it is nobody. */
  danger: string;
  /** Whom the Horror should kill the night after, or ''. */
  kill: string;
  /** Who claims what from then on. */
  claims: Record<string, string>;
};

/** What a CPU remembers of its own seat. */
export type Mind = {
  seat: string;
  cpu: CpuSettings;
  /** Its role as its own card names it, or '' when the card does not. */
  role: string;
  /** Both roles of a Fractured player. */
  roles: string[];
  /** The curse its card shows, or ''. */
  curse: string;
  side: 'good' | 'evil' | 'neutral';
  /** It is the Horror. */
  horror: boolean;
  /** The other Evil players it was told of. */
  mates: string[];
  /** Who the Horror is, once told. */
  boss: string;
  masks: string[];
  /** The Executioner's target or the Guardian's ward. */
  charge: string;
  /** The role a Fractured player was told they have tonight. */
  tonight: string;
  /** The night a Medium last woke it. */
  woken: number;
  /** Roles seen in a Nightstalker's glimpse, by seat. */
  glimpsed: Record<string, string>;
  results: Learned[];
  /** What was said in private while it was there, by itself too. */
  heard: Whispered[];
  /** Its own night choices. */
  visits: { night: number; seats: string[]; role: string }[];
  /** Its messages are read up to here. */
  read: { at: number; texts: string[] };
  /** The role it tells the table it has when it lies, or ''. */
  bluff: string;
  /** Why it left the role Evil agreed on for it, if it did. */
  strayed?: string;
  /** The claims Evil agreed on, by seat: the first, then others to fall back on. */
  pact?: Record<string, string[]>;
  /** What it made up for that role. */
  made: Learned[];
  /** The last plan it made with others of its side. */
  plot?: Plot;
  /** Other roles it told some players it has, and what it made up for each. */
  tales?: Record<string, Learned[]>;
  /** The last day on which it said why it keeps something to itself. */
  kept?: number;
  /** Whom it suspected first. */
  first?: string;
  /** First impressions, from -1 to 1 for each seat. Missing in games from
   * before there were any. */
  leans?: Record<string, number>;
  /** Somebody it likes or distrusts for no reason, up to a day. */
  gut?: { seat: string; good: boolean; until: number };
};

/** One of the choices a CPU weighed. */
export type Option<T> = {
  value: T;
  /** Reads on its own in the log: "Bram", "Mara and Oskar", "yes". */
  label: string;
  /** 0 to 1. */
  score: number;
  why: string;
  /** The players it is about. */
  on?: string[];
  /**
   * What it does to them: works against them before the table, harms them at
   * night, looks into them, or helps them.
   */
  tone?: 'against' | 'harm' | 'probe' | 'for';
};
export type Decision<T> = {
  value: T;
  label: string;
  why: string;
  /** Null for a random choice that was not weighed. */
  score: number | null;
  random: boolean;
  /** Set for a hunch: its kind, and how much worse it scored than the best. */
  hunch?: { kind: HunchKind; cost: number };
  /** The other choices it weighed, best first. */
  considered: { label: string; score: number }[];
  /** How many legal choices there were. */
  legal: number;
};
/** A number from 0 up to 1 for a label: the same label, the same number. */
export type Draw = (label: string) => number;

/** What a CPU decides from. */
export type Sight = { view: SeatView; open: PublicRecord; mind: Mind };
