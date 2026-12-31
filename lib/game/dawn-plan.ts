// The dawn as the Storyteller decides it: who dies, what each death asks and
// what the table will be told. Pure, so the page and the server agree on one
// shape; the server works it out (lib/game/engine/announce.ts).
import type { CometNews } from './comet.ts';
import type { Field } from './types/state.ts';

/** What the Storyteller changed about the night's deaths. */
export type DawnChoices = {
  /** Players who die though the night did not kill them. */
  kill: string[];
  /** Players who live though the night would kill them. */
  spare: string[];
  /**
   * The answers each dying player's death asks for, by player and field, and
   * an Executioner's new `target`.
   */
  picks: Record<string, Record<string, string>>;
};
export const NO_CHOICES: DawnChoices = { kill: [], spare: [], picks: {} };

/** One death of the night, in the order they are worked out. */
export type DawnEvent = {
  player: string;
  /** Why they face death: "Attacked by the Wraith". */
  why: string;
  /** The Storyteller added it; the night did not. */
  added?: boolean;
  /** What would have stopped it, had the Storyteller not decided it. */
  despite?: string;
  /** Why they live after all; absent when they die. */
  lives?: string;
  /** Who dies in their place; they live. */
  instead?: string;
  /** What has to be settled, and what stands there now. */
  asks: Field[];
  /** What else follows from this death. */
  notes: string[];
  /** The answer that is still missing. */
  missing?: string;
};

/** A new target an Executioner needs before the morning, or another pick the
 * night's deaths leave, with a title and what stands after the player's name. */
export type DawnTarget = {
  player: string;
  ask: Field;
  title?: string;
  text?: string;
};

export type DawnPlan = {
  events: DawnEvent[];
  /** The picks these deaths leave once they have happened. */
  targets?: DawnTarget[];
  /** Everyone the table will be told of, in the order it is announced. */
  announced: string[];
  /** What each Comet found out, told to everyone after the deaths. */
  comets?: CometNews[];
  /** Dead players who are back at dawn. */
  returns: string[];
  /** What keeps a player nobody attacked from dying tonight. */
  shields: Record<string, string>;
  /** What has to be settled before the dawn can be announced. */
  missing: string | null;
  /** The team these deaths make win, by the rules. */
  winner: string;
};
