import type {
  CardPart,
  Claim,
  DeclarationKind,
  Game,
  Player,
  Command,
  HmsState,
  NightChoice,
  NightResult,
  CurseWarning,
  SetupCheck,
  DeathItem,
  Nomination,
  Sway,
  RoleDef,
  Option,
  Actor,
  Field,
} from '../types.ts';
import type { Ledger, Task } from '../rules/shared.ts';
import type { DawnNews } from '../dawn-news.ts';
import type { DawnChoices, DawnTarget } from '../dawn-plan.ts';
import type { OracleSheet } from '../oracle.ts';
import type { NightFields } from '../rules/settled.ts';
import type { ChoiceSpec } from '../rules/choices.ts';
import type { AnswerParts } from '../rules/night-answer.ts';
/**
 * Sends the acting player what they are told: the text, and the parts of its
 * card. `raw` is what a player who must not learn their ability is told
 * instead (an Amnesiac, a retired Lost Soul). Text without parts is the
 * Storyteller's own wording and gets no card.
 */
export type SendResult = (
  text: string,
  parts?: CardPart[],
  raw?: [text: string, parts: CardPart[]],
) => void;
export type ResolveAbilityContext = {
  r: string;
  shown: Player[];
  hits: string[];
  s: HmsState;
  p: Player;
  fine: boolean;
  send: SendResult;
  H: Player[];
  told: Player[]; // the targets the player chose, before any redirect
  summary: string;
  readonly info: string;
  choice: NightChoice | undefined;
  isST: boolean;
  pass: boolean;
  once: () => void;
  holder: Ledger; // whose limited uses this ability spends
  count: number;
  // What the task came to, for the Storyteller's path of the night.
  came?: (result: NightResult) => void;
};

/** A Traveler at the end of the game: whether they win by the rules. */
export type TravelerGoal = {
  id: string;
  name: string;
  /** The role's name. */
  role: string;
  won: boolean;
  /** How the end itself meets their goal. */
  why?: string;
  /** They win alone or not at all, never beside a side. */
  alone?: true;
};

/** What declaring one role's ability in public asks for and comes to. */
export type ClaimRule = {
  /** The player's command. */
  action: string;
  what: DeclarationKind;
  /** The ability in a few words, for the list of declarations. */
  does: string;
  /** The end of "I am the Vigilante, and …". */
  says(target: string): string;
  /** Why nobody can declare it now, the same for everybody; '' when anyone
   * can. */
  closed(g: Game): string;
  /** Whom `by` may name. */
  targets(g: Game, by: string): Player[];
  /** It is always about one player, whom the table already knows. */
  one?: boolean;
  /** Too late for this target: it does nothing any more. */
  lost?(target: Player): boolean;
  /** The public line once it works. Without the player who declares, where
   * the line names them it says `{who}`. */
  result(g: Game, target: string, player?: string): string;
  /** Carries it out and tells the table. The Storyteller's summary, or ''
   * for the public line. */
  works(g: Game, claim: Claim, c: Command, now: number): string;
};

export type MediumRules = {
  role: string;
  /** Whether this Medium has already woken somebody tonight. */
  woke(g: Game, medium: Player): boolean;
  /**
   * Whom their choice wakes: nobody when the ability fails, and nobody yet
   * while another choice, one not yet `final`, may still make it fail.
   */
  reaches(
    g: Game,
    medium: Player,
    choice: NightChoice,
    final: (task: { key: string }) => boolean,
  ): Player | undefined;
  wake(
    g: Game,
    medium: Player,
    target: Player,
    now: number,
    deadline: number,
  ): void;
};

export interface ScriptRules {
  setupChecks(g: Game): SetupCheck[];
  start(g: Game, c: Command): void;
  retiredRoles?: readonly RoleDef[];
  tasks(g: Game): Task[];
  choice(g: Game, t: Task): ChoiceSpec | null;
  beginNight?(g: Game, now: number): void;
  /** Why a night asks nothing of a player who would act by their role; with
   * no player, what the Storyteller is told about it. */
  nightNote?(g: Game, p: Player | null): string;
  /** What the Storyteller still has to settle before the coming night. */
  nightWaits?(g: Game): string;
  /** The same before the next dawn, whether or not the night is played. */
  dawnWaits?(g: Game): string;
  /** What the dawn screen asks besides the deaths, with what is picked so far,
   * and the command that settles it once nothing is missing. */
  dawnPicks?(
    g: Game,
    picks: DawnChoices['picks'],
  ): { asks: DawnTarget[]; command?: Command };
  /** Whether a night task of the script's own needs nothing from the
   * Storyteller; undefined leaves it to the shared rules. */
  settled?(
    g: Game,
    t: Task,
    p: Player,
    fields: NightFields,
  ): boolean | undefined;
  /** Curses that suit a role badly at this table. The Storyteller alone reads
   * them, and they block nothing. */
  curseWarnings?(g: Game): CurseWarning[];
  /** The Oracles' questions to approve before the coming night. */
  questionSheets?(g: Game): OracleSheet[];
  /** The Medium, whose choice wakes a dead player the moment it is known. */
  medium?: MediumRules;
  /** The choice that answers to everybody else's: its round opens once those
   * are final, and the night goes on after it. */
  lastChoice?: {
    /** The least time it stays open. */
    seconds: number;
    /** Whether a round has still to open tonight. */
    due(g: Game): boolean;
    open(g: Game, deadline: number): void;
    /** Whether this player is still waiting for theirs. */
    waits(g: Game, p: Player): boolean;
  };
  keepVisits?: boolean;
  /** Whoever this visit reaches in place of the player it was meant for. */
  redirect?(g: Game, p: Player, r: string, id: string): Player | undefined;
  /** The role whose ability `redirect` is, as the Storyteller reads it. */
  redirectedBy?: string;
  resolve(
    g: Game,
    t: Task,
    c: Command,
    now: number,
    ctx: ResolveAbilityContext,
  ): string;
  prevent(g: Game, d: DeathItem): string;
  guardian?(g: Game, p: Player): Player | undefined;
  bodyguard?(g: Game, p: Player): Player | undefined;
  validateDeath(g: Game, p: Player, d: DeathItem, c: Command): void;
  afterKill(g: Game, p: Player, d: DeathItem, c: Command, now: number): void;
  action(
    g: Game,
    a: { id: string; host: boolean },
    c: Command,
    now: number,
  ): string | null;
  /** What the night leaves for the morning, and what the town is told of it. */
  dawn?(g: Game, now: number): DawnNews | void;
  /** A player has left the table for good, during the game. */
  left?(g: Game, p: Player, now: number): void;
  /** What has to happen before Discovery is over, however it ends. Returns why
   * it can't be over yet, or ''. */
  endDiscovery?(g: Game, now: number): string;
  reviewSeconds?(g: Game): number;
  tally?(g: Game, b: Nomination, at: number, corrected?: string): void;
  /** The one answer a role replaces when this vote is counted, as things
   * stand. Asking changes nothing. */
  sway?(g: Game, b: Nomination): Sway | undefined;
  pardoned?(g: Game): boolean;
  /** The roles whose ability is declared in public, by role id. */
  claims?: Readonly<Record<string, ClaimRule>>;
  finish?(g: Game, at: number): void;
  /** Every Traveler, with whether they win if the game ends now. */
  travelerGoals?(g: Game): TravelerGoal[];
  /** Who wins if the Jester does; nobody when none is in play. */
  jester?(g: Game): Player | undefined;
  /** Makes the Jester the only winner. */
  crownJester?(g: Game, p: Player): void;
  winHints?(g: Game): string[];
  winner(g: Game): string;
  editSeat(g: Game, p: Player, c: Command): void;
  roles: readonly RoleDef[];
  presets?: boolean;
  detective?: boolean;
  automaticClues?: boolean;
  deathMarks?: boolean;
  hiddenRoles?: boolean;
  poisonedFear?: boolean;
  woken?(g: Game, p: Player): boolean;
  glimpse?(
    g: Game,
    p: Player | undefined,
    now: number,
  ): {
    id: string;
    night: number;
    deadline: number | null;
    entries: { seat: number; name: string; role: string; alive: boolean }[];
  } | null;
  controls(
    g: Game,
    a: Actor,
    ps: Option[],
    add: (
      action: string,
      title: string,
      description: string,
      fields?: Field[],
      danger?: boolean,
    ) => void,
  ): void;
  nightFields(
    g: Game,
    t: Task,
    ps: Option[],
    fields: Field[],
    notes: string[],
    chosen: (string | undefined)[],
  ): void;
  // What an information role is told, for the Storyteller's page.
  nightAnswer?(g: Game, t: Task, p: Player): AnswerParts | null;
  curseNotes?(p: Player, notes: string[]): void;
  deathFields(
    g: Game,
    d: DeathItem,
    v: Player,
    ps: Option[],
    fields: Field[],
    notes: string[],
  ): void;
  deathNotes(g: Game, d: DeathItem, v: Player, notes: string[]): void;
}
let select: (g: Game) => ScriptRules;
export function registerScripts(lookup: typeof select) {
  select = lookup;
}
export function rulesFor(g: Game): ScriptRules {
  return select(g);
}
