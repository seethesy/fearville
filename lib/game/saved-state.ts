import { UserError } from '../http/response.ts';
import { normalizeAvatar } from './avatars.ts';
import { SCRIPTS, type Game, type Player, type SessionRecap } from './types.ts';

// Old tables without a script identifier also used the retired rules.
// Keep them intact in storage; changing a live table's rules would be unsafe.
const GAME_KEYS = new Set<string>(
  Object.keys({
    automatic: true,
    director: true,
    roleDistribution: true,
    cursed: true,
    roleSet: true,
    rite: true,
    online: true,
    squareKept: true,
    ranked: true,
    unrated: true,
    progression: true,
    deferredNightTasks: true,
    sandbox: true,
    gameStartedAt: true,
    gameEndedAt: true,
    sessionNumber: true,
    notebooks: true,
    mvpVotes: true,
    decisions: true,
    recaps: true,
    storyNotes: true,
    nightIntroductions: true,
    startTold: true,
    nightChoiceDeadlines: true,
    nightChoiceDeadline: true,
    nightChoicePausedAt: true,
    nightChoiceRound: true,
    nightChoiceTasks: true,
    script: true,
    nightChoices: true,
    nightResults: true,
    nightHold: true,
    nightByHand: true,
    hms: true,
    dawnAnnouncement: true,
    assignmentSeed: true,
    code: true,
    hostName: true,
    hostAvatar: true,
    hostBackdrop: true,
    phase: true,
    day: true,
    night: true,
    players: true,
    timers: true,
    deadline: true,
    remaining: true,
    nominationRemaining: true,
    nominees: true,
    nominators: true,
    ballots: true,
    active: true,
    done: true,
    bluffs: true,
    redHerring: true,
    execution: true,
    noExecution: true,
    winner: true,
    messages: true,
    messageReads: true,
    log: true,
    history: true,
  } satisfies Record<keyof Game, true>),
);

const PLAYER_KEYS = new Set<string>(
  Object.keys({
    avatar: true,
    backdrop: true,
    deathEffect: true,
    dummy: true,
    departed: true,
    id: true,
    name: true,
    seat: true,
    role: true,
    shown: true,
    alive: true,
    publicAlive: true,
    ghost: true,
    poisoned: true,
    protected: true,
    master: true,
    used: true,
    nightDeath: true,
    notes: true,
    acts: true,
    drunk: true,
    poisonUntil: true,
    extraLife: true,
    executed: true,
    revived: true,
    misses: true,
    uses: true,
    copy: true,
    marked: true,
    pref: true,
    feared: true,
    fearNight: true,
    charge: true,
    curse: true,
    fractured: true,
    fracturedTonight: true,
    fracturedNext: true,
  } satisfies Record<keyof Player, true>),
);
const RECAP_PLAYER_KEYS = new Set<string>(
  Object.keys({
    id: true,
    name: true,
    role: true,
    shown: true,
    roleId: true,
    team: true,
    seat: true,
    avatar: true,
    backdrop: true,
    alive: true,
    notebook: true,
  } satisfies Record<keyof SessionRecap['players'][number], true>),
);
function currentFields<T>(value: T, keys: Set<string>): T {
  return Object.fromEntries(
    Object.entries(value as object).filter(([key]) => keys.has(key)),
  ) as T;
}

// Retired presets load as their mapped avatar and color. Values that
// are neither presets nor photos are left for the view to replace.
function currentAvatar<T extends { avatar?: string }>(value: T): T {
  if (value.avatar !== undefined)
    value.avatar = normalizeAvatar(value.avatar) ?? value.avatar;
  return value;
}

const DIRECTOR_KEYS = new Set<string>(
  Object.keys({
    policy: true,
    round: true,
    pause: true,
    retried: true,
  } satisfies Record<keyof NonNullable<Game['director']>, true>),
);

function currentGame(game: Game, includeHistory = true): Game {
  const current = currentFields(game, GAME_KEYS);
  // Only the pinned policy and round are kept. A mark that lost either
  // still marks the game as automatic, so it stays sealed instead of
  // handing the table to a human Storyteller.
  if (current.director !== undefined) {
    const mark = currentFields(current.director ?? {}, DIRECTOR_KEYS) as {
      policy?: unknown;
      round?: unknown;
      pause?: NonNullable<Game['director']>['pause'];
      retried?: unknown;
    };
    current.director = {
      policy: typeof mark.policy === 'string' ? mark.policy : '',
      round: typeof mark.round === 'string' ? mark.round : '',
      ...(mark.pause && { pause: mark.pause }),
      ...(mark.retried === true && { retried: true }),
    };
  }
  current.players = game.players.map((player) =>
    currentAvatar(currentFields(player, PLAYER_KEYS)),
  );
  if (game.recaps)
    current.recaps = game.recaps.map((recap) => ({
      ...recap,
      players: recap.players.map((player) =>
        currentAvatar(currentFields(player, RECAP_PLAYER_KEYS)),
      ),
    }));
  if (includeHistory && game.history)
    current.history = game.history.map((entry) => ({
      ...entry,
      before: entry.before
        ? JSON.stringify(currentGame(JSON.parse(entry.before) as Game))
        : '',
    }));
  return current;
}

export function savedGame(state: string, includeHistory = true): Game {
  return savedGameValue(JSON.parse(state) as Game, includeHistory);
}

/** Validate and normalise an already parsed (or assembled) saved game. */
export function savedGameValue(game: Game, includeHistory = true): Game {
  if (!game.script || !Object.hasOwn(SCRIPTS, game.script))
    throw new UserError(
      'This saved table uses a retired script. Create a new table with Horrors of Fearville or Divine Celestials.',
    );
  return currentGame(game, includeHistory);
}
