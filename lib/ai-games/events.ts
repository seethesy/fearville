// What happens in an AI game, in order. The log a game keeps is this list:
// its Markdown and its JSON are both made from it, so they hold the same.
import type {
  Claim,
  Decision,
  HunchKind,
  Plot,
  TellKind,
} from '../game/cpu/types.ts';
import type { Feature } from '../game/storyteller/score.ts';
import type { Phase } from '../game/types.ts';
import type { WinningSide } from '../game/winner.ts';

/** How a CPU came to a choice. */
export type Weighed = {
  label: string;
  why: string;
  /** Null for a random choice it had not weighed. */
  score: number | null;
  random: boolean;
  /** Set for a hunch: its kind, and how much worse it scored than the best. */
  hunch?: { kind: HunchKind; cost: number };
  considered: { label: string; score: number }[];
  /** How many legal choices there were. */
  legal: number;
};
export const weighed = <T>(d: Decision<T>): Weighed => ({
  label: d.label,
  why: d.why,
  score: d.score,
  random: d.random,
  ...(d.hunch && { hunch: d.hunch }),
  considered: d.considered,
  legal: d.legal,
});

/** One answer the AI Storyteller could have given. */
export type TellerOption = {
  label: string;
  chosen?: true;
  /** Missing for a style that scores nothing. */
  score?: number;
  parts?: Record<Feature, number>;
  /** Taken off the total for naming the same seats again. */
  penalty?: number;
};
/** How the AI Storyteller came to an answer the rules leave open. */
export type TellerChoice = {
  how: 'scored' | 'drawn' | 'only';
  why: string;
  options: TellerOption[];
  /** How many it was drawn from, when they are too many to list. */
  of?: number;
};
/** Something a night ability did to a player, true whatever anybody is told. */
export type Effect = {
  seat: string;
  what: 'feared' | 'cured' | 'cursed' | 'uncursed';
  /** The curse, for the last two. */
  curse?: string;
};

/** The rules an AI game is held to after every step (checks.ts). */
export const CHECKS = {
  deaths: 'The dead stay dead, and by day everybody can see who they are',
  votes: 'Only players who may vote are counted, and the count is right',
  execution: 'Only the player who led the vote is executed',
  winner: 'The side that won is the one the living players say',
  curses: 'A curse sits on a Villager, one at most',
  roles: 'Nobody’s role changes',
  order: 'Nights and the parts of a day follow each other',
  truth: 'A working ability is told the truth',
  views: 'No view shows what its player may not know',
  private: 'What is said in private is heard by nobody else',
  legal: 'A legal choice is accepted',
  refused: 'A move the rules forbid is refused',
  errors: 'Nothing breaks',
} as const;
export type CheckName = keyof typeof CHECKS;

export type EventBody =
  /** A night or a part of a day begins. `timer` is how long its clock runs. */
  | { type: 'phase'; timer?: number }
  /** A choice made at night. `targets` is empty for a pass. */
  | {
      type: 'visit';
      seat: string;
      role: string;
      targets: string[];
      pick?: string;
      hidden?: boolean;
      choice: Weighed;
    }
  /** `target` is '' for a player who nominates nobody. */
  | { type: 'nominate'; seat: string; target: string; choice: Weighed }
  | {
      type: 'vote';
      seat: string;
      target: string;
      yes: boolean | null;
      choice: Weighed;
    }
  /** `target` is '' for a player who keeps the ability. */
  | {
      type: 'declare';
      seat: string;
      what: 'kill' | 'pardon' | 'death';
      target: string;
      choice: Weighed;
    }
  /**
   * Evil settles who will claim which role, in a whisper no other player
   * hears: for each, the claim and the ones to fall back on.
   */
  | { type: 'pact'; plans: { seat: string; roles: string[] }[] }
  /**
   * Evil players alone in a private conversation settle what to do next. Each
   * says what they heard first. Only they know of it.
   */
  | {
      type: 'plot';
      plan: Plot;
      told: { seat: string; text: string }[];
      /** One of them had settled it with somebody else before. */
      again?: true;
    }
  /**
   * A player goes to talk in private: with somebody they take aside, or in a
   * conversation that is going on. `room` names it, and `with` is who is in
   * it besides them. Everybody can see it.
   */
  | {
      type: 'join';
      seat: string;
      room: number;
      with: string[];
      begins?: true;
      choice: Weighed;
    }
  /** Somebody would rather not talk to `by` in private. */
  | { type: 'refuse'; seat: string; by: string; choice: Weighed }
  /**
   * Players leave a private conversation. `left` is who goes on with it: it
   * ends with fewer than two, and all of them do when Discovery is over.
   */
  | {
      type: 'leave';
      seats: string[];
      room: number;
      left: string[];
      over?: true;
    }
  /** `claim` is null for a player who says nothing. */
  | {
      type: 'say';
      seat: string;
      claim: Claim | null;
      text: string;
      /** The private conversation it was said in, and who heard it there. */
      room?: number;
      to?: string[];
      /** Whether a claimed role or result is the one they have. False, too,
       * for an accusation whose reason they made up. */
      honest?: boolean;
      /** What an Evil player told others before that this is not: another
       * role, or another suspect that day, and who heard it. */
      differs?: { to: string[]; text: string };
      /** Whom a Good player trusts as they share something in private, or keep
       * it to themselves, and why they keep it. */
      trusts?: string[];
      keeps?: string;
      /** What the whole table could notice as they said it. */
      tell?: TellKind;
      choice: Weighed;
    }
  /**
   * The AI Storyteller settles an ability. `seat` is '' when it tells Evil
   * who their team is.
   */
  | {
      type: 'tell';
      seat: string;
      role: string;
      sent: { seat: string; text: string }[];
      /** Whether the answer is so; missing for an ability that gives none. */
      true?: boolean;
      /** The ability was not working: feared, or the player is a Drunk. */
      impaired?: true;
      effects: Effect[];
      choice?: TellerChoice;
    }
  /** A death the rules called for, and whether it came to pass. */
  | {
      type: 'death';
      seat: string;
      cause: string;
      died: boolean;
      /** What stopped it. */
      spared?: string;
      /** The player a Monster’s kill frightens. */
      feared?: string;
      /** The Haunt a Hunter takes along. */
      haunt?: string;
      /** How the AI Storyteller picked those two. */
      choice?: TellerChoice;
    }
  | { type: 'dawn'; died: string[] }
  /** The vote on a nominee closes. */
  | {
      type: 'ballot';
      by: string;
      target: string;
      yes: string[];
      no: string[];
      silent: string[];
      /** Dead players whose one vote went. */
      spent: string[];
      /** A vote the Succubus’s took the place of. */
      swayed?: { seat: string; by: string };
      count: number;
      needed: number;
      passed: boolean;
      /** Who leads the day’s votes now; '' for nobody. */
      leader: string;
      tied: boolean;
    }
  /** The AI Storyteller rules on a kill or a pardon a player declared. */
  | {
      type: 'ruling';
      seat: string;
      what: 'kill' | 'pardon';
      target: string;
      works: boolean;
    }
  /** The day’s execution. `seat` is '' when there is none, `why` says why. */
  | { type: 'execution'; seat: string; why: string }
  /** Who each player suspects most as the day ends. */
  | {
      type: 'beliefs';
      seats: {
        seat: string;
        /**
         * An Evil player who knows the Horror. Theirs is who the table has
         * most against, not who they suspect.
         */
        knows?: true;
        top: { seat: string; chance: number }[];
      }[];
    }
  /** A move that was refused, or should have been. */
  | {
      type: 'attempt';
      seat: string;
      tried: string;
      expected: 'accepted' | 'refused';
      accepted: boolean;
      happened: string;
      /** Whether that is what the rules say. */
      ok: boolean;
      /** What a Breaker is after. */
      why?: string;
    }
  /** A rule did not hold. `step` repeats it (replay in match.ts). */
  | { type: 'check'; check: CheckName; found: string; step: number }
  | {
      type: 'end';
      ending: Ending;
      why: string;
    };
export type Ending =
  /** `neutral` names the Neutral players who won too, or the Jester who won
   * alone. */
  | { kind: 'won'; winner: WinningSide; neutral: string[] }
  /** The game stopped moving. `last` says after what. */
  | { kind: 'stuck'; reason: string; last: string };
export type MatchEvent = {
  /** Its place in the game, from 1. */
  n: number;
  /** Table time since the first night began, in milliseconds. */
  at: number;
  phase: Phase;
  /** The night or the day it belongs to. */
  cycle: number;
} & EventBody;
