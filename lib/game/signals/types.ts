// What the AI Storyteller may note about something said to everyone: which
// kind of statement it was, about whom, and how sure the reading is. A
// statement is only ever what somebody said. Nothing here says whether it is
// true, and nothing here describes a person.

/** The version of the rules in parse.ts. A change of theirs is a new one. */
export const PARSER_VERSION = 'claims-rules-1';

/** The kinds of statement the parser can recognize. */
export const CLASSES = [
  'self-claim',
  'accusation',
  'defense',
  'result',
  'vote-intent',
  'retraction',
  'hearsay',
] as const;
export type StatementClass = (typeof CLASSES)[number];

/** One explicit statement. Players are seat ids, roles role ids. */
export type Statement =
  | { kind: 'self-claim'; role: string }
  /** `of` is `evil`, `horror` or the Evil role the player is said to be. */
  | { kind: 'accusation'; about: string; of: string }
  | { kind: 'defense'; about: string; of: 'evil' | 'horror' }
  /**
   * What an ability showed about two players: whether one of them is the
   * Horror (`answer`), or that one of them is `role`. `night` is absent when
   * the speaker did not say, and `last` for "last night".
   */
  | {
      kind: 'result';
      targets: [string, string];
      night?: number | 'last';
      answer?: 'yes' | 'no';
      role?: string;
    }
  | { kind: 'vote-intent'; about: string; vote: 'yes' | 'no' }
  /** The speaker takes back something of their own, about `about` if named. */
  | { kind: 'retraction'; about?: string }
  /** What `by` is reported to have said. Never what the speaker states. */
  | { kind: 'hearsay'; by: string };

/** How firmly it was put. Apart from how sure the reading of it is. */
export type Strength = 'plain' | 'hedged';

export type Parsed = {
  statement: Statement;
  strength: Strength;
  /** How sure the parser is that this is what was said, from 0 to 1. */
  confidence: number;
};

/** A reading below this is never used. */
export const MIN_CONFIDENCE = 0.85;

/** Why a message, or a part of one, was left alone. */
export type Abstention =
  | 'long'
  | 'language'
  | 'command'
  | 'quotation'
  | 'question'
  | 'hypothetical'
  | 'joke'
  | 'reported'
  | 'unclear';

export type Reading = {
  parser: string;
  statements: Parsed[];
  /** Every reason a part of the message was left alone, each once. */
  abstained: Abstention[];
};

/** What the parser may know: names and roles everybody at the table knows. */
export type ReadContext = {
  speaker: string;
  players: readonly { id: string; name: string }[];
  /** The script's public list of roles, never who holds one. */
  roles: readonly { id: string; name: string; team: string }[];
};
