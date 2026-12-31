import { type Team, type Curse } from './roles.ts';
import { type RoleScript } from './setup.ts';
import type { Allegiance } from '../comet.ts';
import type { DawnNews } from '../dawn-news.ts';
import type { OracleQuestion } from '../oracle.ts';
export type Phase =
  | 'lobby'
  | 'night'
  | 'discovery'
  | 'discussion'
  | 'nomination'
  | 'defense'
  | 'voting'
  | 'dayReview'
  | 'ended';
export const phaseName: Record<Phase, string> = {
  lobby: 'Gathering the town',
  night: 'Night',
  discovery: 'Discovery',
  discussion: 'Discussion',
  nomination: 'Nominations',
  defense: 'Defense',
  voting: 'Voting',
  dayReview: 'Execution review',
  ended: 'Game ended',
};
/**
 * The Storyteller's step that moves each day phase forward, as the day
 * card's button names it. The day's review has steps of its own.
 */
export const dayStep: Partial<Record<Phase, string>> = {
  discovery: 'Start discussion',
  discussion: 'Open nominations',
  nomination: 'End the day',
  defense: 'Start the vote',
  voting: 'Close the vote',
};
export type Player = {
  avatar?: string;
  /** The scene behind the avatar; none saved shows the first one. */
  backdrop?: string;
  deathEffect?: import('../cosmetics').DeathEffectId;
  dummy?: boolean;
  departed?: boolean;
  id: string;
  name: string;
  seat: number;
  role: string;
  shown: string;
  alive: boolean;
  publicAlive: boolean;
  ghost: boolean;
  poisoned: boolean;
  protected: boolean;
  master: string;
  used: boolean;
  nightDeath: number;
  notes: string;
  // Divine Celestials status. All optional for compatibility with older saves.
  acts?: string; // character whose night slot this player takes (Lost Soul)
  drunk?: boolean; // permanent malfunction (Dazed, Lost Soul, Moonshiner, Celestial)
  poisonUntil?: number; // poison persists until this night begins
  extraLife?: number;
  executed?: boolean;
  revived?: boolean; // Priest self-revival spent
  misses?: number; // Dreameater wrong guesses
  uses?: number; // saved data only: Quasar checks used before it was once a game
  // A Gravedigger's adopted ability and the player it came from.
  copy?: Copy;
  marked?: boolean; // the Shinigami's mark
  pref?: string; // Fateweaver's preferred redirect
  // Horrors of Fearville status.
  feared?: boolean; // ability malfunctions tonight (like poison)
  fearNight?: number; // carried fear: feared when this night begins
  charge?: string; // Executioner's target or Guardian's ward
  curse?: Curse; // Placed by the Storyteller on a Villager at setup
  fractured?: string; // Fractured curse: the second role (not dealt)
  fracturedTonight?: string; // Fractured curse: the role picked for tonight
  fracturedNext?: string; // Fractured curse: the role picked for the next night
};
export type Nomination = {
  id: string;
  by: string;
  target: string;
  votes: Record<string, boolean | null>;
  voterState?: Pick<
    Player,
    'id' | 'alive' | 'ghost' | 'departed' | 'role' | 'poisoned' | 'master'
  >[];
  spentGhosts?: string[];
  threshold: number;
  count?: number;
  invalid?: string[];
  /** At a closed vote: the answer a role replaced in the count. Only the
   * Storyteller is ever sent it. */
  sway?: Sway;
};
/** One player's vote that counts as another's: `own` is their own answer,
 * `counts` what is counted for them, null for no vote. */
export type Sway = {
  player: string;
  by: string;
  own: boolean | null;
  counts: boolean | null;
};
/** A player named on a message card; `role` only where the message says it. */
export type CardPlayer = { id: string; name: string; role?: string };
/** One piece of a message card, in the order it is read. */
export type CardPart =
  | { kind: 'text'; text: string }
  /** A role with its ability; `side` where the message says the alignment. */
  | { kind: 'role'; role: string; side?: 'good' | 'evil' | 'neutral' }
  /** A curse with its description. */
  | { kind: 'curse'; curse: string; side?: 'good' | 'evil' | 'neutral' }
  | { kind: 'players'; label?: string; players: CardPlayer[] }
  | { kind: 'roles'; label?: string; roles: string[] }
  /** What the player is told, in large type. `text` says it in words; the
   * players or roles it names are shown in its place. */
  | {
      kind: 'answer';
      label?: string;
      text: string;
      players?: CardPlayer[];
      roles?: string[];
    }
  /** Who visited whom in one night, by name, and who visited nobody. */
  | {
      kind: 'visits';
      visits: { from: string; to: string[] }[];
      nobody: string[];
    };
/** How a message the game wrote is laid out. It holds nothing `text` doesn't
 * say: no player or role that isn't named there. */
export type MessageCard = {
  title: string;
  parts: CardPart[];
  /** Glossary terms for the ability behind the message, chosen by its role
   * alone, so they never tell whether the ability worked. */
  hints?: string[];
};
export type Message = {
  participants?: string[];
  id: string;
  from: string;
  to: string;
  text: string;
  at: number;
  kind: 'chat' | 'info' | 'correction';
  /** On the Storyteller's private answer to a player's night choice: the
   * card it answers (`choiceAnswerKey`), so the player's own Tonight card
   * can show it. */
  answers?: string;
  /** Only on a message the game wrote to one player. A message a person
   * wrote, and one saved without a card, shows its text. */
  card?: MessageCard;
};
export type Log = { id: string; text: string; at: number; public: boolean };
export type NightChoice = {
  id: string;
  target: string;
  target2: string;
  target3?: string;
  text?: string;
  // Rows of a player and their role; the player is '' where roles are named
  // alone (the Prophet).
  guesses?: { player: string; role: string }[];
  pass?: boolean;
  flag?: boolean; // optional yes/no (Wraith: stay hidden)
  fearTarget?: string; // Saved data only. The Monster chooses only the victim.
  pick?: string; // value from the spec's pick list (Voodoo Doctor: the curse)
  /** Players named beside the visit, any number of them (the Shinigami's free
   * marks). */
  also?: string[];
  /** Where Vayu sends each visitor who is not to come. */
  sends?: { visitor: string; to: string }[];
  /** The held ability Wukong uses tonight, and what it asks for. With a visit
   * as well it is used only if that visit leaves the night's action free. */
  use?: HeldUse;
};
export type HeldUse = Pick<NightChoice, 'guesses' | 'pick' | 'also'> & {
  role: string;
  target?: string;
};
export type DeathItem = {
  id: string;
  player: string;
  cause: string;
  // false until the night's death step (Horror kills wait for Spirit/Insomniac)
  ready: boolean;
  night: boolean;
  impaired?: boolean; // the killing ability was drunk or poisoned
  redirected?: boolean; // already moved by a Fateweaver
  quiet?: true; // the town hears who died and never why
  by?: string; // killing character (Horrors of Fearville)
  monsterFear?: string; // Saved data only. resolveDeath validates a fresh Storyteller pick.
  bodyguard?: { player: string; decision?: boolean }; // offer after a confirmed fatal outcome
  spare?: string; // suggested reason the death does not happen
  certain?: boolean; // nothing prevents it (the Dreameater's third miss)
  claim?: boolean; // a declaration's kill: its end is told in one public line
  act?: string; // the same for every death of one act, such as a reap
};
/** A public declaration that waits for the Storyteller's ruling. The role is
 * the one the player says they are, never proof that they are. */
export type Claim = {
  id: string;
  player: string;
  role: string;
  target: string;
  // The claim was real when it was made, and spent the ability. Storyteller
  // only: it says whether the claim is true.
  spent?: boolean;
  /** Wukong made it with an ability that a failed visit gave them. */
  hollow?: true;
};
/** An ability somebody took on from another player. */
export type Copy = {
  role: string;
  /** That player, who keeps count of its uses. */
  from: string;
  /** They were impaired as they gained it, so it never works. Only the
   * Storyteller knows, and its uses are counted here. */
  hollow?: true;
  used?: boolean;
  uses?: number;
};
export type DawnChange = {
  id: string;
  kind: 'revive' | 'become' | 'copy'; // 'become': retired
  player: string;
  role: string;
  by: string;
  from?: string; // whose ability a Gravedigger or a Star-crossed player takes on
  hollow?: true; // as in `Copy`
};
export type Visit = {
  from: string;
  to: string;
  role: string;
  night?: number;
  hidden?: boolean; // a Wraith chose not to be detected
};
/** Three questions for one night. */
export type OracleNight = { night: number; questions: OracleQuestion[] };
/** A Red Tulip a Horror's ability killed. */
export type Tulip = {
  player: string;
  /** `killed`: they hear of it at dawn. `asked`: they have a curse to choose.
   * `chosen`: the Storyteller says whose curse that is. */
  state: 'killed' | 'asked' | 'chosen' | 'done';
  /** The curses their page lists. */
  curses: string[];
  /** Their ability fails: whatever they choose breaks nothing. */
  fails?: true;
  chosen?: string;
};
/** One night of a Vayu, from the moment every other choice is final. */
export type VayuRound = {
  night: number;
  /** Who is visiting them, as the list on their page says. None yet while the
   * Storyteller still has to pick it. */
  visitors?: string[];
  /** Their ability did not work when they acted: no visit is moved. */
  fails?: true;
  /** The visits that were moved, once their step is done. */
  sent?: { visitor: string; to: string }[];
};
/** An ability Wukong gained from a player they visited. */
export type Held = {
  role: string;
  /** The night of that visit. They can use it from the next day on. */
  night: number;
  used?: boolean;
  uses?: number;
  /** The visit failed, so this does too. Only the Storyteller knows. */
  hollow?: true;
};
/** What a Wukong's own page says of what they hold. */
export type WukongHoldings = {
  lives: number;
  abilities: {
    role: string;
    /** How many uses are left, or null for any number. */
    left: number | null;
  }[];
};
export type WukongState = {
  held: Held[];
  /** Lives that failed visits seemed to give. They prevent no death. */
  hollowLives?: number;
  /** The day they last used a held ability on. */
  day?: number;
  /** What tonight's step opened: the answer of the player they visited, false
   * (`hollow`) where that visit failed, and the held ability they use. */
  tonight?: { night: number; lesson?: string; hollow?: true; use?: string };
  /** Players they marked with the Shinigami's ability, and since which night,
   * as in `HmsState.sentMarks`: `player` is empty where no mark is left, and
   * `as` whom they take that player for, where the two differ. */
  marks?: { player: string; night: number; free?: true; as?: string }[];
  /** The latest list of everybody's roles they sent in. */
  list?: { roles: { player: string; role: string }[]; right: boolean };
  /** Their page as the night began: the night changes it only at dawn. */
  page?: WukongHoldings;
};
export type HmsState = {
  /** How many played when the game began. Tables saved by an older version
   * have none, and keep the rules they started with. */
  startPlayers?: number;
  visits: Visit[];
  nightStartDead: string[];
  deathQueue: DeathItem[];
  dawnChanges: DawnChange[];
  constellation?: {
    owner: string;
    members: string[];
    linked: boolean;
  };
  stargazer: Record<string, string>;
  astrologist: Record<string, string[]>;
  infected?: { target: string; by: string; night: number };
  medium?: { medium: string; target: string; night: number };
  channel?: { id: string; a: string; b: string; night: number };
  stRole?: string; // ability granted to the Storyteller by a Zealot
  stNight?: number; // the granted ability acts from the night after this one
  stUsed?: boolean;
  // `night` is when the Nightmare found their player; the redirect
  // works on a later night only, and only on `nightmareRedirectNight`.
  nightmare?: { player: string; bound: string; used: boolean; night?: number };
  nightmareRedirectTarget?: string;
  nightmareRedirectNight?: number;
  pendingMarks?: string[]; // the Shinigami's marks that take effect at dawn
  // Marks that took no visit: a revived player's, while they are marked.
  freeMarks?: string[];
  /** What the Comets found tonight, announced to everyone at dawn. */
  comet?: { player: string; evil: boolean; alignment?: Allegiance }[];
  eclipse?: { target: string; night: number }; // tonight's Eclipse shield
  /** Whom each Solar Eclipse visited that night: they die in the next
   * Discovery. Only the Storyteller knows. */
  eclipsed?: { player: string; night: number }[];
  nova?: { players: string[]; night: number }; // tonight's Nova saves
  // Whom each Black Hole chose. The Villagers among them are Sinful while it
  // works.
  blackHoles?: { player: string; targets: string[] }[];
  // Whom each Phobos sits on tonight: everyone else who visits them is feared.
  phobos?: { player: string; target: string; night: number }[];
  blackhole?: { target: string; night: number }; // old saved tables only
  // Ill Omen curses placed at the next dawn
  omens?: { player: string; curse: string; second: string }[];
  polestar?: { player: string; target: string; day: number };
  /** The Star-crossed players who have learned who their lover is. */
  loversTold?: string[];
  /** The Star-crossed players whose lover died or left, and when. */
  loversLost?: Record<string, { night: number; day?: boolean }>;
  /** The lover a Star-crossed player was told of, where that was not true. */
  loversNamed?: Record<string, { player: string; role: string }>;
  /** Who has learned that their lover is lost, or will at the next dawn.
   * `nothing`: they still have to hear that they gain nothing. */
  loversHeard?: Record<string, { nothing?: boolean }>;
  /** Who died in a Dying Star's supernova that day, and the votes that had
   * closed by then. */
  supernova?: { day: number; dead: string[]; voted: string[] };
  /** What each Red Tulip's ability came to. One who stands here has used it. */
  tulips?: Tulip[];
  /** Whose role each Loki takes on at the next dawn (`chosen`: they picked them
   * at night), or that they wait for the first player to die. */
  loki?: Record<
    string,
    'waits' | { from: string; role: string; chosen?: boolean }
  >;
  /** Who was dead when a Loki died: the last roles they know. */
  lokiKnew?: Record<string, string[]>;
  /** Players whose role is new this morning: tonight is their first night. */
  lateStart?: string[];
  /** What an Aurora's execution told everyone, and the day it did. */
  aurora?: { player: string; day: number; evil: number };
  /** The Amaterasu skips this night. Only they and the Storyteller know. */
  skipNight?: number;
  prophetReveal?: string[]; // old saved tables only
  // An invoked Prophet's cost, two death attempts on Night 2.
  prophecy?: { night: number; players: string[] };
  // Fear that ends at the dawn after `night` (Phobos, plague,
  // Red Giant), kept apart from `poisonUntil`, which ends at a dusk.
  fearUntilDawn?: { player: string; night: number }[];
  // The Oracles' questions: every one shown (by `questionKey`), tonight's
  // three, and those approved for the coming night.
  oracle?: Record<
    string,
    { asked: string[]; tonight?: OracleNight; next?: OracleNight }
  >;
  // The night just finished: Villagers feared, the visits as they landed, and
  // who was dead when it began.
  lastNight?: { feared: string[]; visits: Visit[]; dead: string[] };
  /** Everyone brought back to life this game, and by whom. */
  revived?: { player: string; by: string }[];
  /** The deaths each Isis undoes at the next dawn, oldest first. `act` is the
   * same for players who died at the same time. */
  isis?: Record<string, { player: string; act: string }[]>;
  vayu?: Record<string, VayuRound>;
  wukong?: Record<string, WukongState>;
  /** The player each Stargazer takes the watched one for: the one they picked,
   * where Vayu sent that visit on. */
  watchedAs?: Record<string, string>;
  /** Where the Shinigami's marks are not where they take them to be. `mark` is
   * the player who bears it, empty where it failed or fell away, and `as` the
   * player they believe marked, empty once that one has died. */
  sentMarks?: { mark: string; as: string }[];
  // Which of a multi-target player's visits the Nightmare moves.
  nightmareRedirectSlot?: number;
  questions: Record<string, string>; // Diviner questions this night
  // Horrors of Fearville. All optional so older saves load.
  history?: Visit[]; // every visit this game (Mortician)
  saves?: string[]; // players saved tonight
  wanderer?: { player: string; target: string }; // tonight's Lost Wanderer
  bodyDouble?: { player: string; target: string }; // tonight's working Body Double
  psychic?: Record<string, string>; // retired Psychic → role type visited last night (saved tables)
  hag?: Record<string, boolean>; // killed Hag → declaration still owed
  avenged?: string[]; // Vengeful players who have made the one declaration they get
  owedSince?: Record<string, number>; // Vengeful: when the owner could first declare (death by day, or the dawn after)
  // Declarations awaiting their ruling, in the order they were made.
  claims?: Claim[];
  // How often each player has declared each role this game, true or not.
  claimed?: Record<string, Record<string, number>>;
  // The role each Fractured player was given last night, for the day after it.
  dayRoles?: Record<string, string>;
  // Saved tables only: a kill declared before `claims` held every kind.
  vigilante?: { player: string; target: string };
  // Each player's latest public declaration, for their own day page.
  declared?: Record<
    string,
    { day: number; what: DeclarationKind; target?: string }
  >;
  // A ruled Vigilante kill by day, for its public announcement once the
  // target dies of it (`died`). `named`: the public declaration named the
  // Vigilante.
  declaredKill?: {
    id: string;
    player: string;
    target: string;
    named: boolean;
    day: number;
    died?: boolean;
  };
  // retired Researcher declarations (saved tables)
  research?: Record<
    string,
    { guesses: { player: string; role: string }[]; correct: boolean }
  >;
  executed?: string[]; // everyone executed this game, in order
  // the dead player the Medium woke on this night
  woken?: { medium: string; target: string; night: number };
  travelerWins?: string[]; // Travelers who have won, or have met their goal while the game runs
  // Executioners whose target died, but not by execution, or left the table,
  // and Star-crossed players who got the role during the game.
  targetsOwed?: string[];
  // The goals met before a Jester won alone: `travelerWins` holds only the Jester then.
  goalsMet?: string[];
  // The Succubus's working visit: on that day the target's vote on
  // each nomination is replaced by the Succubus's at the tally.
  succubus?: { player: string; target: string; day: number };
  magistrate?: { player: string; target: string }; // saved tables only, like `vigilante`
  pardon?: { player: string; target: string; day: number }; // a working pardon: nobody is executed that day
  juror?: Record<string, string[]>; // Juror → executed players they voted yes on
};
/** Nights on which the notebook's owner believes a player was cursed or
 * feared. The owner's guess only: the game never reads it. */
export type NoteMarks = { cursed?: number[]; feared?: number[] };
/** One player as the notebook's owner sees them. `note` and `marks` are
 * optional so notebooks saved without them still load. */
export type PlayerNote = {
  role: string;
  /** '' | 'confirmed' | 'suspected' (shown as Confirmed and Maybe). */
  confidence: string;
  note?: string;
  marks?: NoteMarks;
};
export type Notebook = {
  roles: Record<string, number>;
  players: Record<string, PlayerNote>;
  text: string;
};
export type Decision = {
  id: string;
  at: number;
  actor: string;
  text: string;
  playerIds?: string[];
  day?: number;
  night?: number;
};
/**
 * One fixed-template line explaining a turn of a game the AI Storyteller
 * ran, filled from results the server delivered and recorded with their
 * provenance. It names seats by id and never says what anyone believed.
 * `seats` lists every seat it names, so it can be dropped with any of them.
 */
export type StoryNote =
  | {
      /** A Detective's Yes that a registration explains. */
      kind: 'red-herring';
      night: number;
      seats: string[];
      detective: string;
      /** The two seats the Yes was about. */
      asked: string[];
      /** The seat that registered as a Horror, and the role it was dealt. */
      seat: string;
      role: string;
      via: 'designated' | 'curse';
    }
  | {
      /** Two results that cannot both be true; the second matches the deal. */
      kind: 'contradiction';
      night: number;
      seats: string[];
      wrong: { recipient: string; night: number };
      right: { recipient: string; night: number };
      seat: string;
      role: string;
    }
  | {
      /** A clue that, read with two earlier ones, places a role on a seat. */
      kind: 'revelation';
      night: number;
      seats: string[];
      recipient: string;
      earlier: string[];
      seat: string;
      role: string;
    };
export type SessionRecap = {
  progression?: import('../../social/progression.ts').ProgressionSnapshot;
  ranked?: boolean;
  id: string;
  ended: number;
  started?: number;
  number?: number;
  winner: string;
  script: RoleScript;
  players: {
    id: string;
    name: string;
    role: string;
    shown: string;
    roleId?: string;
    team?: Team;
    seat?: number;
    avatar?: string;
    backdrop?: string;
    alive?: boolean;
    notebook?: Notebook;
  }[];
  decisions: Decision[];
  messages?: Message[];
  votes?: Record<string, string[]>;
  travelerWins?: string[]; // Travelers who met their own goal
  /** The Village Square transcript of this game (Online Play tables). */
  square?: string;
  /**
   * Set when the AI Storyteller ran this game. It has no Storyteller to
   * credit, to rate or to count MVP votes from.
   */
  storyteller?: 'ai';
  /** Who ran the game, as the table saw them. Older recaps have neither. */
  hostName?: string;
  hostAvatar?: string;
  hostBackdrop?: string;
  /** A finished game the AI Storyteller ran: how its story turned. */
  storyNotes?: StoryNote[];
};
/** A Discovery house: a private conversation some seats are visiting. */
export type House = {
  id: string;
  /** The seat that owns it and answers its door. Never the Storyteller. */
  owner: string;
  locked: boolean;
  created: number;
  /** The owner it passed on from, and when: what its occupants are told. */
  handed?: { from: string; at: number };
  /** Guests its owner sent to the Square. Only an invitation readmits one. */
  removed?: string[];
};
/**
 * An invitation into a house, or a knock at its door. It carries no text,
 * waits 30 seconds for its answer and moves nobody by itself.
 */
export type HouseRequest = {
  id: string;
  kind: 'invite' | 'knock';
  house: string;
  /** The player invited in, or knocking. Never the Storyteller. */
  player: string;
  /** The owner who invited, or whose door it is. */
  owner: string;
  at: number;
  expires: number;
  /** A knock: the connection that knocked, which an approval admits. */
  session?: string;
  /** A knock: the knocker's visit when they knocked; empty in the Square. */
  origin?: string;
  /** A knock: its sender has moved since and must confirm before entering. */
  moved?: boolean;
};
/** After a decline, the same request cannot be made again until `until`. */
export type HouseCooldown = {
  kind: HouseRequest['kind'];
  house: string;
  player: string;
  until: number;
};
/** A seat's current visit to a house. A seat without one is in the Square. */
export type HouseVisit = {
  id: string;
  house: string;
  /** The one live connection the visit belongs to. */
  session: string;
  since: number;
};
/**
 * A place held for a seat whose connection was lost. Its visit has ended;
 * for 30 seconds the seat may come back to the same house on a new
 * connection, and an owner's house stays theirs meanwhile.
 */
export type HouseReservation = {
  house: string;
  /** The connection that was lost. */
  session: string;
  at: number;
  until: number;
};
/**
 * Whether the AI Storyteller may read what is said to everyone at a table it
 * runs. Present once the organizer offers it. It is agreed in the lobby by
 * each player for themselves, holds for one game and ends for all of that game
 * when anyone takes it back. It holds who agreed, never what was said.
 */
export type Listening = {
  /** The seats whose players agreed: for the next game, or for this one. */
  agreed: string[];
  /**
   * From a game's start: the seats it was agreed for, which are every player
   * of that game. Absent in the lobby.
   */
  seats?: string[];
  /** Off for the rest of this game: it ended, or it never began. */
  closed?: true;
  /**
   * What the notice the players agreed under says reading may do, by its
   * name (`LISTENING_TERMS`). Absent: it may change nothing.
   */
  terms?: string;
};
/**
 * Online Play: who can talk where. A table without it is played in person
 * and has no channels; the Storyteller switches between the two.
 * It holds who is where, never what was said.
 */
export type OnlineState = {
  /** The Village Square transcript, from this lobby to the game's end. */
  transcript: string;
  /** Discovery only. */
  houses: House[];
  /** Seat id (`host` for the Storyteller) to its visit. Discovery only. */
  visits: Record<string, HouseVisit>;
  /** Seat id to the place held for it after a lost connection. Discovery only. */
  reserved?: Record<string, HouseReservation>;
  /** Invitations and knocks waiting for an answer. Discovery only. */
  requests?: HouseRequest[];
  /** Requests that were declined a moment ago. Discovery only. */
  cooldowns?: HouseCooldown[];
  /** Seats whose ordinary chat the Storyteller restricted, this game. */
  restricted?: string[];
  /** The Discovery whose 30-second warning was given. */
  warned?: string;
  /**
   * The Storyteller called everyone to the Village Square: no house can be
   * opened or entered until the Storyteller opens the houses again or
   * Discovery ends. Discovery only.
   */
  recalled?: true;
  /**
   * Seat id to the owner of the house the Storyteller closed around that
   * seat, so its view can say why it is in the Square. It lasts until the
   * seat next moves. Discovery only.
   */
  closed?: Record<string, string>;
  /** A table the server runs: the players' say in what the server reads. */
  listening?: Listening;
  /** Who may be in which voice room, and who the Storyteller muted. */
  voice?: VoiceState;
};
/**
 * One seat's right to be in one voice room, on one connection. `room` and
 * `speaker` are random ids, the only names the voice service is given. Neither
 * lets anyone in: that takes a pass the table signs for the seat itself.
 */
export type VoiceGrant = {
  /** A player's id, or `host` for the Storyteller. */
  seat: string;
  session: string;
  /** `square`, `house:<id>`, or `broadcast` for the Storyteller to everyone. */
  channel: string;
  /** The house visit it belongs to. */
  visit?: string;
  room: string;
  speaker: string;
  /** The seat may be heard, not only hear. */
  speak: boolean;
};
export type VoiceState = {
  grants: VoiceGrant[];
  /** Players the Storyteller muted, this game. */
  muted?: string[];
  /** The Storyteller muted every player, this game. */
  quiet?: true;
};
/** This game's Village Square while its table is in person. */
export type KeptSquare = Pick<
  OnlineState,
  'transcript' | 'restricted' | 'voice'
>;
export type RoleSet = {
  /** The preset it came from (lib/game/hof/presets.ts); unset once edited. */
  preset?: string;
  /** Role ids, at most one per seat. */
  roles: string[];
  /** Curse ids to place on Villagers in the Setup step. */
  curses: string[];
  /** The Storyteller plays with roles that are kept apart. */
  together?: true;
};
/**
 * Marks a game the server runs without a human Storyteller. It pins the
 * scoring policy and the round the game belongs to. It holds nothing about
 * any choice the server made; that is kept beside the game, in the table's
 * own storage, and never in a view, a snapshot or the saved copy.
 */
export type DirectorMark = {
  /** The scoring policy this game was started under. */
  policy: string;
  /** The round's id: a new game at the same table gets a new one. */
  round: string;
  /** Set while the server has stopped and is waiting for people. */
  pause?: DirectorPause;
  /**
   * The organizer asked the server to try again and no step has succeeded
   * since. A stop that follows has no further retry to wait for.
   */
  retried?: boolean;
};
/**
 * Why automatic play has stopped. `code` is a fixed word from a short list
 * and says nothing about roles, seats or choices.
 */
export type DirectorPause = {
  /** Fresh for every pause, and replaced whenever the pause changes. */
  id: string;
  /**
   * `choice`: a required night choice is missing. `integrity`: the server
   * could not take its next step and the organizer may ask it to try
   * again. `sealed`: the game cannot be continued at all.
   */
  reason: 'choice' | 'integrity' | 'sealed';
  code: string;
  at: number;
  /**
   * `choice` only: the private window each missing choice has now, by night
   * task. A window goes when its choice arrives; the pause goes with the
   * last one.
   */
  windows?: Record<string, ChoiceWindow>;
  /**
   * No retry is left to wait for, so the organizer may cancel the round:
   * every missing choice's window ran out (`choice`), the server stopped
   * again after it was asked to try again (`integrity`), or the game
   * cannot be continued at all (`sealed`).
   */
  lapsed?: boolean;
};
/** One seat's renewed time to send a night choice it missed. */
export type ChoiceWindow = {
  /** Fresh for every window. A reply must quote it. */
  id: string;
  /** A reply counts only before this moment. */
  deadline: number;
};
/**
 * Marks a table with no human Storyteller: the server deals and runs every
 * game at it. The player who made the table is its organizer. They hold an
 * ordinary seat and a short list of commands (`ORGANIZER_ACTIONS`), never
 * the Storyteller's view or tools, and nobody takes their place.
 */
export type AutomaticTable = {
  /** Explicit server-side opt-in for controlled Plus games only. */
  plus?: true;
  /** The organizer's seat. Empty once they have left the table. */
  organizer: string;
  /** The account the organizer's rights belong to. Never in a view. */
  account: string;
};
export type Game = {
  /** Present only at a table the server runs. It outlasts each game. */
  automatic?: AutomaticTable;
  /** Present only in automatic play. A game without it is run by people. */
  director?: DirectorMark;
  roleDistribution?: Record<Team, number>;
  cursed?: number; // Horrors of Fearville: custom number of cursed Villagers
  // Horrors of Fearville: the Storyteller's role set, chosen from a
  // preset or edited by hand, before the roles are placed on seats. Lobby
  // only and Storyteller only: never in a player's view.
  roleSet?: RoleSet;
  rite?: import('../../rite/types.ts').RiteState;
  online?: OnlineState;
  /**
   * Set when the table went from online to in person during this game or its
   * lobby: what a switch back needs. Never in a view.
   */
  squareKept?: KeptSquare;
  /** This game changes ratings: settled as it starts (`lib/social/records.ts`). */
  ranked?: boolean;
  /** Rated was turned off for the next game here (`lib/game/rated.ts`). */
  unrated?: true;
  progression?: import('../../social/progression.ts').ProgressionSnapshot;
  deferredNightTasks?: string[];
  sandbox?: boolean;
  gameStartedAt?: number;
  gameEndedAt?: number;
  sessionNumber?: number;
  notebooks?: Record<string, Notebook>;
  mvpVotes?: Record<string, string[]>;
  decisions?: Decision[];
  recaps?: SessionRecap[];
  /**
   * Set once a game the AI Storyteller ran has finished, for its recap
   * only: no view, message, decision or log entry carries it.
   */
  storyNotes?: StoryNote[];
  nightIntroductions?: Record<string, { id: string; text: string }>;
  /** What each player was told privately on the first night, by the night task
   * it came from, apart from answers to their own night choice. Their
   * character card repeats it. */
  startTold?: Record<string, { task: string; text: string }[]>;
  nightChoiceDeadlines?: Record<string, number>;
  nightChoiceDeadline?: number;
  /**
   * When the Storyteller paused tonight's choice time. Every deadline still
   * ahead at that moment stands still until they resume, which moves it on
   * by as long as the pause lasted (lib/game/rules/choice-clock.ts).
   */
  nightChoicePausedAt?: number;
  nightChoiceRound?: string;
  nightChoiceTasks?: {
    key: string;
    role: string;
    player: string;
    name: string;
    done: boolean;
  }[];
  script?: RoleScript;
  nightChoices?: Record<string, NightChoice>;
  /** What tonight's finished tasks came to, by task key. Storyteller only. */
  nightResults?: Record<string, NightResult>;
  /** What tonight's tasks will tell the players, all at the same time. */
  nightHold?: NightHold;
  /**
   * The Storyteller took a step of the night back, so the app finishes no
   * task by itself until they have dealt with one.
   */
  nightByHand?: boolean;
  hms?: HmsState;
  dawnAnnouncement?: {
    id: string;
    night: number;
    names: string[];
    playerIds?: string[];
  } & DawnNews;
  assignmentSeed?: string;
  code: string;
  hostName: string;
  /** The Storyteller's picture at this table. A table without one shows `hostPicture`. */
  hostAvatar?: string;
  hostBackdrop?: string;
  phase: Phase;
  day: number;
  night: number;
  players: Player[];
  timers: Record<string, number>;
  deadline: number | null;
  remaining: number;
  nominationRemaining: number;
  nominees: string[];
  nominators: string[];
  ballots: Nomination[];
  active: Nomination | null;
  done: string[];
  bluffs: string[];
  redHerring: string;
  execution: string;
  /** The Storyteller's ruling that a day has no execution. It holds for that
   * day and the night after it. `spared` is the leader they let live, which
   * no player is told before the recap. */
  noExecution?: { day: number; spared?: string };
  winner: string;
  messages: Message[];
  /** By player: how far each side has read their private conversation. */
  messageReads?: Record<string, { host?: number; player?: number }>;
  log: Log[];
  history: { id: string; text: string; before: string; at: number }[];
};
export type Actor = {
  id: string;
  host: boolean;
  credentialHash?: string;
  /** The admin account watching a live table. Never acts. */
  observer?: boolean;
};
/** Member id of an admin observer credential. Never a seat. */
export const OBSERVER_ID = 'admin-observer';
export type Command = { action: string; [key: string]: unknown };
/** What a night task came to, as the Storyteller's path of the night says it. */
export type NightResult = {
  /** The players it was about, as its player chose them. */
  to?: string[];
  /** What was told or chosen, in a few words. */
  answer?: string;
  /** The player was told something that is not true. */
  untrue?: boolean;
  /** Players it reached without a visit. */
  also?: string[];
  passed?: boolean;
  skipped?: boolean;
  /** The app finished it: nothing about it was the Storyteller's to decide. */
  auto?: boolean;
};
/** Results of the night that no player's view shows yet. */
export type NightHold = {
  messages: Message[];
  /** What each player's card showed before tonight changed their curse. */
  faces: Record<string, Pick<Player, 'curse' | 'fractured'>>;
  /** `startTold` as it was before, where the first night has added to it. */
  told?: Game['startTold'];
};
export type Option = {
  value: string;
  label: string;
  /** Greyed out in a Storyteller picker (see lib/game/eligibility.ts). */
  disabled?: boolean;
  /** Why the option is greyed out, or a note on an enabled option. */
  reason?: string;
  /** A soft rule: "Override standard rules" makes a disabled option choosable. */
  soft?: boolean;
  /** When a decision to go back to was made. */
  at?: number;
};
export type Field = {
  key: string;
  label: string;
  /** `timer` is the Storyteller's Timers stepper: seconds, changed by minus
   * and plus. The client builds it from a timer's text field. */
  type:
    | 'text'
    | 'number'
    | 'select'
    | 'textarea'
    | 'checkbox'
    | 'hidden'
    | 'timer';
  value?: string | number | boolean;
  options?: Option[];
  required?: boolean;
  min?: number;
  max?: number;
  hint?: string;
};
export type Control = {
  action: string;
  title: string;
  description: string;
  fields: Field[];
  danger?: boolean;
  /** The rulings the description runs together, for a page that lists them. */
  notes?: string[];
  /** The dialog's submit button, when it should not repeat the title. */
  submitLabel?: string;
  /** Why the control cannot be used yet. It shows disabled, with this beside it. */
  reason?: string;
  /** The table waits for this: a player declared, or owes a declaration. */
  waiting?: true;
  /** A declaration anybody may make: the role, and what declaring it does. */
  claim?: { role: string; does: string };
};
export const uuid = () => crypto.randomUUID();
export function newOnline(): OnlineState {
  return { transcript: uuid(), houses: [], visits: {} };
}
export function newPlayer(name: string, seat: number): Player {
  return {
    id: uuid(),
    name,
    seat,
    role: '',
    shown: '',
    alive: true,
    publicAlive: true,
    ghost: true,
    poisoned: false,
    protected: false,
    master: '',
    used: false,
    nightDeath: 0,
    notes: '',
  };
}
export function newGame(
  code: string,
  name: string,
  picture?: { avatar?: string; backdrop?: string },
): Game {
  return {
    ...(picture?.avatar && { hostAvatar: picture.avatar }),
    ...(picture?.backdrop && { hostBackdrop: picture.backdrop }),
    script: 'horrors',
    assignmentSeed: uuid(),
    decisions: [],
    recaps: [],
    code,
    hostName: name,
    phase: 'lobby',
    day: 0,
    night: 0,
    players: [],
    timers: {
      nightChoice: 60,
      discovery: 180,
      discussion: 120,
      nomination: 60,
      defense: 60,
      voting: 60,
    },
    deadline: null,
    remaining: 0,
    nominationRemaining: 0,
    nominees: [],
    nominators: [],
    ballots: [],
    active: null,
    done: [],
    bluffs: [],
    redHerring: '',
    execution: '',
    winner: '',
    messages: [],
    log: [],
    history: [],
  };
}

/** What a player told the whole table they declare. */
export type DeclarationKind =
  | 'kill' // Vigilante
  | 'pardon' // Magistrate
  | 'roles' // retired Researcher
  | 'death' // Vengeful, retired Hag
  | 'shield' // Sunlight
  | 'supernova'; // Dying Star
