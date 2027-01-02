import { rulesFor } from '../engine/script.ts';
// The server's turn at a table it runs: find the one thing the game is
// owed next, propose a legal step for it, check the proposal against the
// table as it now stands and apply it once. Everything here is a pure
// function of the game, the state kept beside it and the clock. Timers,
// storage and publication belong to the table object.
import { UserError } from '../../http/response.ts';
import type { Projection } from '../signals/graph.ts';
import { lean, type Lean } from '../signals/lean.ts';
import { healthy, tasks } from '../engine.ts';
import {
  choiceSpec,
  nightChoiceDeadlineFor,
  openChoiceWindow,
  pendingDeath,
  preventedBy,
  seatNeighbors,
  seats,
  team,
  type Task,
} from '../hms.ts';
import {
  bodyDoubleFor,
  mayorGoodRoles,
  bluffsNeeded,
  carpenterGap,
  detectiveAnswer,
  detectiveInPlay,
  hunterTriggers,
  monsterFearOptions,
} from '../hof.ts';
import { waitingClaims } from '../rules/shared.ts';
import { choiceFields, settledFields } from '../rules/settled.ts';
import { INTRODUCTIONS, OPENING_STEPS } from '../rules/waking.ts';
import { fracturedPlayers } from '../rules/curses.ts';
import { chargeVerdict } from '../rules/picks.ts';
import { awaitingTarget, newTargets } from '../rules/target.ts';
import { abandonGame } from '../lobby.ts';
import {
  fitsTable,
  HOF_RETIRED_ROLES,
  dealtRoles,
  scriptRoles,
  uuid,
  type DeathItem,
  type DirectorPause,
  type Game,
  type Phase,
  type Player,
} from '../types.ts';
import {
  clueOptions,
  digestOf,
  type ClueCandidate,
  type ClueOptions,
} from './clues.ts';
import {
  applyStep,
  type Step,
  type StepFields,
  type StepKind,
} from './effects.ts';
import {
  tableOf,
  type FavorSettings,
  type Said,
  type Table,
  type Weighed,
} from './evil.ts';
import { failedChoice, type FailedChoice } from './failed.ts';
import {
  fearChoice,
  fracturedChoice,
  hauntChoice,
  type HarmChoice,
} from './harm.ts';
import {
  clueFact,
  detectiveFact,
  type DeliveredFact,
  type StoredFact,
} from './facts.ts';
import { categoryOf, STORY_LINKS, type Opportunity } from './opportunities.ts';
import { storyNotes } from './recap.ts';
import { readTension, signsOf, type Tension } from './pacing.ts';
import {
  contextOf,
  FIRST_POLICY,
  NEUTRAL_POLICY,
  neutralPick,
  seededShare,
  POLICIES,
  POLICY_VERSION,
  rankClues,
  SECOND_POLICY,
  THIRD_POLICY,
  type PolicySpec,
  type Ranking,
} from './score.ts';
import { isOpen, threadBook } from './threads.ts';
import { setupsFor, type AutomaticSetup } from './setups.ts';
import { automaticScript, AUTOMATIC_SCRIPT } from './table.ts';
import { automaticRiteIssue } from './rite.ts';
import { riteReady, riteSetupIssues } from '../../rite/engine.ts';

/** The shape of the state kept beside the game. */
export const DIRECTOR_VERSION = 1;
/** Policies this build can continue a game under. */
export const SUPPORTED_POLICIES: readonly string[] = [
  POLICY_VERSION,
  THIRD_POLICY,
  SECOND_POLICY,
  FIRST_POLICY,
  NEUTRAL_POLICY,
];
/** What the server may spend on story-driven kills and impairment. */
export const LIVE_BUDGET = 0;
export const RECEIPT_LIMIT = 256;
export const FACT_LIMIT = 64;
/**
 * How long a stop may stand. A game still stopped this long after the stop
 * began is abandoned: everyone returns to the lobby and nothing of it is
 * kept.
 */
export const ABANDON_AFTER_MS = 24 * 60 * 60_000;

/** Fixed, content-free words for why the server stopped. */
export type SafeCode =
  | 'choice-missing'
  | 'state-missing'
  | 'state-mismatch'
  | 'state-replaced'
  | 'unsupported-version'
  | 'unsupported-task'
  | 'step-refused'
  | 'no-progress';

/**
 * What is kept of a decision once it is applied: nothing about which
 * options there were, how they scored or why one was picked.
 */
export type Receipt = {
  /** Opaque. The same decision always gets the same id. */
  id: string;
  /** The round, night or day and task occurrence it answered. */
  key: string;
  policy: string;
  /** The table revision the decision was committed as. */
  revision: number;
  /** The budget left after it. */
  budget: number;
  /** The kind of step that was applied. */
  effect: StepKind;
};
export type { StoredFact } from './facts.ts';
/**
 * The server's own state for one automatic game. It lives in the table
 * object's storage beside the game and is written in the same commit as
 * every step. It is never part of the game, so it is in no view, no
 * rewind snapshot and no saved copy outside the table object.
 */
export type DirectorState = {
  version: number;
  policy: string;
  round: string;
  /** Secret. Breaks ties and makes neutral picks; never leaves the table. */
  seed: string;
  /** Raised whenever earlier proposals must stop being valid. */
  epoch: number;
  /** Raised when a player withdraws consent to what was observed. */
  consent: number;
  budget: number;
  receipts: Receipt[];
  facts: StoredFact[];
  /**
   * The scored policy's settings as the round began: weights, thread
   * limits, pacing thresholds and story budget. Later releases do not
   * change them for this round. Absent under a policy that pins none.
   */
  tuning?: PolicySpec;
  /** The latest night's tension reading, when the policy reads tension. */
  tension?: Tension;
  /**
   * The story budget: scored choices that may still differ from the
   * neutral pick this round, and those already credited to each thread.
   */
  story?: { left: number; threads: Record<string, number> };
  /** Each scored clue choice made this round (bounded, oldest dropped). */
  opportunities?: Opportunity[];
  /** The game was reloaded from outside since the last step. */
  replaced?: boolean;
};

/** A step worked out from one revision of the table, not yet applied. */
export type Proposal = {
  round: string;
  epoch: number;
  consent: number;
  policy: string;
  /** The table revision it was worked out from. */
  revision: number;
  phase: Phase;
  night: number;
  day: number;
  /** Names the obligation and which occurrence of it this is. */
  key: string;
  /** The id of the player's submitted choice it read, or ''. */
  choice: string;
  step: Step;
  /** What the step delivers, recorded only if it is applied. */
  fact?: DeliveredFact;
  /** The scored clue choice it makes, recorded only if it is applied. */
  opportunity?: Opportunity;
  /**
   * Ranking the clues threw, so the clue is the neutral one, or weighing
   * public evidence did, so it is the one from the mechanics alone.
   */
  unranked?: { error: unknown };
  /**
   * Public evidence changed the clue: the watermark of what it was worked
   * out from. It may be applied only while that still stands.
   */
  evidence?: string;
  /**
   * How evidence weighed on the clue: the mechanical pick, the bounded
   * difference and the reason. For the caller alone; never committed.
   */
  leaning?: Lean;
  cost: number;
};
export type Refusal =
  | 'not-automatic'
  | 'paused'
  | 'stale-round'
  | 'stale-epoch'
  | 'stale-consent'
  | 'stale-policy'
  | 'stale-revision'
  | 'stale-phase'
  | 'stale-task'
  | 'stale-choice'
  | 'stale-evidence'
  | 'duplicate'
  | 'over-budget';
export type Turn = {
  game: Game;
  director: DirectorState;
  /**
   * What was thrown while the turn was worked out and did not end it: a step
   * that could not be taken, or a clue ranking the neutral pick stood in
   * for. For the table object to log; never committed or shown.
   */
  faults?: { at: 'step' | 'ranking'; error: unknown }[];
};

// ---------------------------------------------------------------- starting

/** The active roles a table of `g`'s size may hold, and those it was dealt. */
const activeRoles = (g: Game) =>
  dealtRoles(g).filter(
    (r) =>
      fitsTable(r, g.players.length) &&
      !HOF_RETIRED_ROLES.some((x) => x.id === r.id),
  );

/**
 * Why a game may not be run by the server, or '' when it may. Only a dealt
 * game on its first night that is exactly one of the listed setups for its
 * size is supported: the setup's roles and curses, the Fractured second
 * role an out-of-play Villager, the Detective's uncursed Sinful Villager
 * exactly when a Detective is in play, the Executioner's target never the
 * Horror or the Jester and the masks the size needs, with no Sandbox or
 * custom counts, and no Night Rite but the server's own, every
 * seat in a vigil. An AI game names the `setup` it asked for, which need not be on a
 * list; every other rule stays.
 */
export function automaticIssue(g: Game, asked?: AutomaticSetup): string {
  const sorted = (ids: readonly string[]) => [...ids].sort().join(',');
  if (!rulesFor(g).automaticClues || g.script !== automaticScript(g))
    return 'script';
  // Only a table made for the server to run, never one people run.
  if (
    !g.automatic ||
    g.sandbox ||
    automaticRiteIssue(g, g.players.length) ||
    (g.rite?.config.enabled && riteSetupIssues(g).length) ||
    g.roleDistribution ||
    g.cursed !== undefined
  )
    return 'table-kind';
  if (
    g.phase !== 'night' ||
    g.night !== 1 ||
    g.done.some((key) => !OPENING_STEPS.includes(key.split(':')[0]))
  )
    return 'phase';
  const players = g.players;
  const setups = asked ? [asked] : setupsFor(players.length, g.script);
  if (!setups.length || players.some((p) => p.departed || !p.alive))
    return 'seats';
  const setup = setups.find(
    (s) => sorted(s.roles) === sorted(players.map((p) => p.role)),
  );
  if (!setup) return 'roles';
  const cursed = players.filter((p) => p.curse);
  if (
    sorted(cursed.map((p) => p.curse!)) !== sorted(setup.curses) ||
    cursed.some((p) => team(p.role) !== 'townsfolk')
  )
    return 'curses';
  const villagers = activeRoles(g)
    .filter((r) => r.team === 'townsfolk')
    .map((r) => r.id);
  const held = (id: string) => players.some((p) => p.role === id);
  for (const p of cursed.filter((p) => p.curse === 'fractured'))
    if (!p.fractured || !villagers.includes(p.fractured) || held(p.fractured))
      return 'fractured-role';
  const herring = players.find((p) => p.id === g.redHerring);
  if (
    detectiveInPlay(g)
      ? !herring || herring.curse || team(herring.role) !== 'townsfolk'
      : g.redHerring
  )
    return 'sinful-villager';
  for (const p of players.filter(
    (p) => p.role === 'executioner' || p.role === 'guardian',
  )) {
    const charge = players.find((q) => q.id === p.charge);
    if (!charge || chargeVerdict(p, charge)) return 'target';
  }
  const seconds = cursed.map((p) => p.fractured ?? '');
  if (
    g.bluffs.length !== bluffsNeeded(g, villagers) ||
    new Set(g.bluffs).size !== g.bluffs.length ||
    g.bluffs.some(
      (id) => !villagers.includes(id) || held(id) || seconds.includes(id),
    )
  )
    return 'masks';
  return '';
}

/**
 * Hands a freshly dealt game to the server. It marks the game, drops the
 * rewind history a human Storyteller's setup left and returns the state to
 * keep beside it. `seed` is the match's secret. `scored` is false to play
 * the whole game with neutral picks. `ai` is what an AI game sets for
 * itself: its setup, and the weights its AI Storyteller scores with.
 */
export function enableAutomatic(
  g: Game,
  seed: string,
  scored = true,
  ai?: { setup: AutomaticSetup; weights?: PolicySpec['weights'] },
): DirectorState {
  const issue = automaticIssue(g, ai?.setup);
  if (issue)
    throw new UserError('This game cannot be run automatically: ' + issue);
  const round = digestOf(`${seed}\nround\n${g.code}\n${g.gameStartedAt ?? 0}`);
  const policy = scored ? POLICY_VERSION : NEUTRAL_POLICY;
  g.director = { policy, round };
  g.history = [];
  // The round keeps its own copy of the policy's settings.
  const tuning = scored ? structuredClone(POLICIES[policy]) : undefined;
  if (tuning && ai?.weights) tuning.weights = { ...ai.weights };
  return {
    version: DIRECTOR_VERSION,
    policy,
    round,
    seed,
    epoch: 1,
    consent: 1,
    budget: LIVE_BUDGET,
    receipts: [],
    facts: [],
    ...(tuning && { tuning, opportunities: [] }),
    ...(tuning?.budget && {
      story: { left: tuning.budget.round, threads: {} },
    }),
  };
}

/**
 * Tonight's tension reading under a policy that reads tension: the one
 * already taken, or a new one on the first step of a later night. Read
 * from the game before that step, so a proposal and its commit read the
 * same. Outside the night, or under a policy that reads none, the last
 * reading stands.
 */
export function tensionFor(g: Game, d: DirectorState): Tension | undefined {
  const pacing = d.tuning?.pacing;
  if (!pacing || d.policy === NEUTRAL_POLICY || g.phase !== 'night')
    return d.tension;
  if (d.tension && d.tension.cycle >= g.night) return d.tension;
  const at = contextOf(g);
  const threads = d.tuning?.threads;
  const open = threads
    ? threadBook(d.facts, at, threads).threads.filter(isOpen).length
    : 0;
  const limit = threads ? (at.plus ? threads.plus : threads.standard) : 1;
  return readTension(signsOf(g, { open, limit }), g.night, d.tension, pacing);
}

// ---------------------------------------------------------------- obligations

/** The roles whose clue the scored policy chooses. */
export const SCORED: readonly string[] = ['hoflibrarian', 'teacher'];
/** Night slots with an explicit ruling of their own (`planRuled`). */
const RULED_TASKS = [
  'mayor',
  'hexer',
  'hofmedium',
  'bodydouble',
  'succubus',
  'ghoul',
  'exorcist',
];
/**
 * Standard tasks and the Plus night slots with explicit rulings, at every
 * table: a Standard one plays on with a Plus role it was dealt. A new Plus
 * role needs its own ruling before it can run.
 */
const SUPPORTED_TASKS: readonly string[] = [
  ...INTRODUCTIONS,
  'deaths',
  'fractured',
  ...scriptRoles(AUTOMATIC_SCRIPT)
    .filter((r) => !HOF_RETIRED_ROLES.some((x) => x.id === r.id))
    .map((r) => r.id),
  ...RULED_TASKS,
  'tracker',
  'sphinx',
];
const DAY: readonly Phase[] = [
  'discovery',
  'discussion',
  'nomination',
  'defense',
  'voting',
  'dayReview',
];

/** What a step answers: a night task, a queued death, dawn or the day's end. */
export type Owed =
  | { kind: 'night-task'; task: Task }
  | { kind: 'death'; death: DeathItem }
  | { kind: 'dawn' }
  | { kind: 'target'; player: string }
  | Extract<Step, { kind: 'declaration' }>
  | { kind: 'day-end' };
export type Obligation =
  /** Nothing to do before `until` (or until something else changes). */
  | { kind: 'wait'; until: number | null }
  | { kind: 'step'; key: string; owed: Owed }
  /** These night tasks' choices ran out of time unanswered. */
  | { kind: 'ask'; tasks: string[] }
  /** The game cannot go on by a supported step. */
  | { kind: 'halt'; code: SafeCode };

// When every Vengeful declaration still owed has had its window: one night
// choice length from the moment its owner could first declare (their death
// by day, or the dawn after their death at night). 0 with none owed.
export function declarationsSettle(g: Game): number {
  const s = g.hms;
  if (!s?.hag) return 0;
  const window = (g.timers.nightChoice ?? 60) * 1000;
  const owed = Object.keys(s.hag).filter((id) =>
    g.players.some((p) => p.id === id && p.curse === 'vengeful' && !p.departed),
  );
  return Math.max(0, ...owed.map((id) => (s.owedSince?.[id] ?? 0) + window));
}

// Night choices a seat still owes: asked for tonight, not yet answered.
// A pass the player sent is an answer.
export function missingChoices(g: Game) {
  return (g.nightChoiceTasks ?? []).filter(
    (t) =>
      !g.done.includes(t.key) && choiceSpec(g, t) && !g.nightChoices?.[t.key],
  );
}

// When the first night's private introductions have been up for one
// ordinary window. Dawn waits for it, so they are never cut short.
function introductionsEnd(g: Game) {
  if (g.night !== 1) return 0;
  const ids = new Set(
    Object.values(g.nightIntroductions ?? {}).map((i) => i.id),
  );
  if (!ids.size) return 0;
  const sent = g.messages.filter((m) => ids.has(m.id)).map((m) => m.at);
  return Math.max(0, ...sent) + (g.timers.nightChoice ?? 60) * 1000;
}

// The new target an Executioner waits for. The lost one names the occurrence.
function targetOwed(g: Game, at: string): Obligation | null {
  const [p] = awaitingTarget(g);
  return p
    ? {
        kind: 'step',
        key: `${at}/target/${p.id}/${p.charge}`,
        owed: { kind: 'target', player: p.id },
      }
    : null;
}

/** The one thing the game is owed next, read from the game alone. */
export function obligation(g: Game, now: number): Obligation {
  const mark = g.director;
  const wait = (until: number | null = null): Obligation => ({
    kind: 'wait',
    until,
  });
  if (!mark || mark.pause) return wait();
  const death = pendingDeath(g);
  if (DAY.includes(g.phase)) {
    const at = `${mark.round}/d${g.day}`;
    // A queued death is settled before anything else the day owes.
    if (death)
      return {
        kind: 'step',
        key: `${at}/death/${death.id}`,
        owed: { kind: 'death', death },
      };
    // Declarations are ruled on in the order they were made.
    const claim = waitingClaims(g)[0];
    if (claim)
      return {
        kind: 'step',
        key: `${at}/${claim.role}/${claim.player}/${claim.target}`,
        owed: {
          kind: 'declaration',
          claim: claim.id,
          role: claim.role,
          player: claim.player,
          target: claim.target,
        },
      };
    // A target who died today is replaced once everything else is settled.
    const aimless = targetOwed(g, at);
    if (aimless) return aimless;
    if (g.phase === 'dayReview' && g.deadline && now < g.deadline)
      return wait(g.deadline);
    // Nominations, votes and the day's timers belong to the players and
    // the clock. The server acts again once the review is reached: first
    // to carry out the vote, then, with any execution settled, to end the
    // day.
    if (g.phase !== 'dayReview') return wait();
    // A Vengeful declaration still owed keeps its window: the day does not
    // end before its owner has had one night choice length to make it,
    // counted from when they could first declare.
    const settle = declarationsSettle(g);
    if (now < settle) return wait(settle);
    return {
      kind: 'step',
      key: `${at}/day-end/${g.execution ? 2 : 1}`,
      owed: { kind: 'day-end' },
    };
  }
  if (g.phase !== 'night') return wait();
  const at = `${mark.round}/n${g.night}`;
  // The whole choice window stays open: what a seat is shown during it is
  // never cut short, however fast the choices arrive.
  const opens = g.nightChoiceDeadline ?? 0;
  if (now < opens) return wait(opens);
  // A choice still owed stops the queue: expiry alone never stands in for
  // the player. While a window is open the server waits it out; once all
  // have closed, every seat that still owes one is asked again at once.
  const missing = missingChoices(g);
  const open = missing
    .map((t) => nightChoiceDeadlineFor(g, t))
    .filter((deadline) => now < deadline);
  if (open.length) return wait(Math.min(...open));
  if (missing.length) return { kind: 'ask', tasks: missing.map((t) => t.key) };
  if (death)
    return {
      kind: 'step',
      key: `${at}/death/${death.id}`,
      owed: { kind: 'death', death },
    };
  const task = tasks(g).find((t) => !t.done);
  if (task) {
    if (!SUPPORTED_TASKS.includes(task.role))
      return { kind: 'halt', code: 'unsupported-task' };
    return {
      kind: 'step',
      key: `${at}/${task.key}`,
      owed: { kind: 'night-task', task },
    };
  }
  // The Medium can reopen the Nightstalker's private glimpse without
  // creating a choice to wait for.
  const glimpse = g.hms?.woken?.target;
  const shown = Math.max(
    introductionsEnd(g),
    glimpse ? (g.nightChoiceDeadlines?.['sphinx:' + glimpse] ?? 0) : 0,
  );
  if (now < shown) return wait(shown);
  // The Night Rite's window runs to its end: dawn never closes it early,
  // and its vigils' results are settled by the dawn that follows.
  if (!riteReady(g, now)) return wait(g.rite?.windowEnd ?? null);
  // The last pick of the night, so that nobody who dies tonight is given.
  const aimless = targetOwed(g, at);
  if (aimless) return aimless;
  return { kind: 'step', key: `${at}/dawn`, owed: { kind: 'dawn' } };
}

// ---------------------------------------------------------------- proposing

type Planned =
  | {
      step: Step;
      fact?: DeliveredFact;
      opportunity?: Opportunity;
      unranked?: { error: unknown };
      evidence?: string;
      leaning?: Lean;
    }
  | { halt: SafeCode };

// The id of the player's choice a step for `owed` reads, or ''.
const choiceRead = (g: Game, owed: Owed) =>
  (owed.kind === 'night-task' && g.nightChoices?.[owed.task.key]?.id) || '';

/**
 * How the game's policy ranks the clues a working role may be given now.
 * Reading only. It is worked out again for every choice and never kept: a
 * receipt says nothing about the options there were.
 */
export function rankedClues(
  g: Game,
  d: DirectorState,
  options: ClueOptions,
): Ranking {
  const mode = tensionFor(g, d)?.mode;
  const recipient = options.candidates[0]?.recipient;
  return rankClues({
    options,
    facts: d.facts,
    seed: d.seed,
    recipientAlive: !!g.players.find((p) => p.id === recipient)?.alive,
    policy: d.policy,
    at: contextOf(g),
    ...(d.tuning && { tuning: d.tuning }),
    ...(mode && { mode }),
    ...(d.story && { spent: d.story.threads }),
  });
}

/** How a working role's clue is chosen now, and the clue chosen. */
export type ClueChoice = {
  options: ClueOptions;
  /** Null under the neutral policy, or when ranking them threw. */
  ranking: Ranking | null;
  unranked?: { error: unknown };
  neutral: string | null;
  /** The story budget still lets the pick differ from the neutral one. */
  budgetLeft: boolean;
  /** Null when no clue is legal. */
  picked: string | null;
  /** What public evidence made of it, under a policy that ranks. */
  leaning?: Lean;
};
/**
 * The clue a working Librarian or Teacher is given now. Reading only. A pick
 * that differs from the neutral one spends story budget; with none left the
 * neutral pick is given instead. `evidence` is the table's public talk,
 * where the game may use it: it can only move the pick among near ties, and
 * without it the pick is the mechanical one.
 */
export function clueChoice(
  g: Game,
  d: DirectorState,
  task: string,
  evidence: Projection | null = null,
): ClueChoice {
  const options = clueOptions(g, task);
  const neutral = neutralPick(
    options.candidates.map((c) => c.id),
    d.seed,
    task,
  );
  let ranking: Ranking | null = null;
  let unranked: { error: unknown } | undefined;
  if (d.policy !== NEUTRAL_POLICY && options.candidates.length)
    try {
      ranking = rankedClues(g, d, options);
    } catch (error) {
      unranked = { error };
    }
  const budgetLeft = !d.story || d.story.left > 0;
  const best = ranking?.selected ?? neutral;
  const mechanical = best !== neutral && !budgetLeft ? neutral : best;
  let leaning: Lean | undefined;
  if (ranking)
    try {
      leaning = lean(
        ranking,
        mechanical,
        budgetLeft,
        (id) =>
          options.candidates.find((c) => c.id === id)?.proposition.seats ?? [],
        evidence,
      );
    } catch (error) {
      unranked = { error };
    }
  return {
    options,
    ranking,
    ...(unranked && { unranked }),
    neutral,
    budgetLeft,
    picked: leaning ? leaning.selected : mechanical,
    ...(leaning && { leaning }),
  };
}

/**
 * The picks behind a step: what the seed drew each from, and the pick. One
 * weighed by what helps Evil also has every choice there was, best first,
 * and whether Evil is so far ahead that it eased off.
 */
export type Draws = {
  from: readonly string[];
  picked: string | null;
  weighed?: readonly Weighed[];
  eased?: boolean;
  like?: FailedChoice['like'];
}[];
function drawn(
  ids: readonly string[],
  seed: string,
  key: string,
  draws?: Draws,
): string | null {
  const picked = neutralPick(ids, seed, key);
  draws?.push({ from: ids, picked });
  return picked;
}

/** What the policy favors, or undefined where it draws every pick evenly. */
const favorOf = (d: DirectorState) =>
  d.policy === NEUTRAL_POLICY ? undefined : d.tuning?.favor;

// What a player whose ability fails is told, under a policy that weighs it:
// the answer that helps Evil most, or null for an ability that tells nothing.
function planFailed(
  g: Game,
  d: DirectorState,
  task: Task,
  me: Player,
  fields: StepFields,
  key: string,
  draws?: Draws,
  talk?: readonly Said[],
): { fields: StepFields; fact?: DeliveredFact } | null {
  const favor = favorOf(d);
  const choice =
    favor &&
    failedChoice(
      tableOf(g, talk),
      task,
      me,
      fields,
      activeRoles(g),
      favor,
      seededShare(d.seed, key),
    );
  if (!choice?.from.length) return null;
  const picked = neutralPick(choice.from, d.seed, key);
  draws?.push({ ...choice, picked });
  const answer = choice.weighed.find((o) => o.id === picked)!.fields;
  if (task.role === 'detective') {
    const [a, b] = [fields.target, fields.target2].map((id) =>
      g.players.find((p) => p.id === id)!,
    );
    return {
      fields: answer,
      fact: askedFact(g, me, a, b, () => answer.info as 'Yes' | 'No').fact,
    };
  }
  if (!SCORED.includes(task.role)) return { fields: answer };
  const seatIds =
    task.role === 'teacher'
      ? seatNeighbors(g, me).map((q) => q.id)
      : [String(answer.target), String(answer.target2)];
  return {
    fields: answer,
    fact: clueFact(
      g,
      failedClue(task, me, seatIds.sort(), String(answer.reveal), answer),
    ),
  };
}
// A clue an impaired Librarian or Teacher may be given.
const failedClue = (
  task: Task,
  me: Player,
  seatIds: string[],
  role: string,
  fields: StepFields,
): ClueCandidate => ({
  id: `${task.key}/${seatIds.join('+')}/${role}`,
  task: task.key,
  ability: task.role as ClueCandidate['ability'],
  recipient: me.id,
  proposition: { kind: 'oneOf', seats: seatIds, role },
  fields: fields as Record<string, string>,
  impact: 'information',
});

// The step for one night task. A scored clue uses the game's policy. Under
// the neutral policy, if scoring fails, or once the story budget is spent,
// the neutral pick among the same legal options stands in: a clue is always
// given. An impaired role's answer is not bound to the truth. A policy that
// favors something weighs every answer (`planFailed`); under any other each
// has a neutral rule over the answers the engine accepts for its field, fixed
// by the match's secret and this task, never by the story.
function planTask(
  g: Game,
  d: DirectorState,
  task: Task,
  key: string,
  draws?: Draws,
  evidence?: Projection | null,
  talk?: readonly Said[],
): Planned {
  if (choiceSpec(g, task) && !g.nightChoices?.[task.key])
    return { halt: 'step-refused' };
  const fields = choiceFields(g, task);
  const step = (extra: StepFields = {}): Step => ({
    kind: 'night-task',
    task: task.key,
    fields: { ...fields, ...extra },
  });
  const pick = (ids: readonly string[]) => drawn(ids, d.seed, key, draws);
  const me = g.players.find((p) => p.id === task.player);
  // Which of their two roles somebody who became Fractured tonight has. Their
  // own choice for it then opens.
  if (task.role === 'fractured') {
    if (!me?.fractured) return { halt: 'step-refused' };
    const role = drawnOrWeighed(
      g,
      d,
      key,
      [me.role, me.fractured],
      (t, favor) => fracturedChoice(t, me, favor),
      draws,
    )!;
    return { step: step({ role }) };
  }
  if (!me) return { step: step() };
  // Nothing is left to decide: the player's choice and the engine's answer.
  // The Detective's also leaves a fact behind.
  const settled = settledFields(g, task);
  if (settled && task.role !== 'detective')
    return {
      step: { kind: 'night-task', task: task.key, fields: settled },
    };
  const impaired = !healthy(me);
  const failed =
    impaired && planFailed(g, d, task, me, fields, key, draws, talk);
  if (failed && !SCORED.includes(task.role))
    return {
      step: step(failed.fields),
      ...(failed.fact && { fact: failed.fact }),
    };
  if (RULED_TASKS.includes(task.role))
    return planRuled(g, task, me, step, pick);
  if (SCORED.includes(task.role)) {
    // A round that pins its settings records each scored clue choice.
    const measured = d.policy !== NEUTRAL_POLICY && !!d.tuning;
    const mode = tensionFor(g, d)?.mode;
    const choice = {
      key,
      category: categoryOf(g, task.role),
      role: task.role,
      ...(mode && { mode }),
    };
    if (impaired) {
      const planned = failed
        ? { step: step(failed.fields), fact: failed.fact }
        : impairedClue(g, d, me, task, key, step, draws);
      if ('halt' in planned || !measured || !planned.fact) return planned;
      return {
        ...planned,
        opportunity: {
          ...choice,
          impaired: true,
          available: false,
          eligible: false,
          changed: false,
          delivered: false,
          link: 'impaired',
          fact: planned.fact.id,
        },
      };
    }
    const chosen = clueChoice(g, d, task.key, evidence);
    const { options, neutral, ranking, unranked, budgetLeft, picked } = chosen;
    const clue = options.candidates.find((c) => c.id === picked);
    if (!clue) return { halt: 'unsupported-task' };
    const fact = clueFact(g, clue);
    if (!measured || !ranking)
      return { step: step(clue.fields), fact, ...(unranked && { unranked }) };
    const links = new Map(
      ranking.ranked.map((r) => [r.id, r.features.connection.reason]),
    );
    const story = (id: string | null) => (id && links.get(id)) || '';
    const given = ranking.ranked.find((r) => r.id === picked);
    const available = options.candidates.some((c) =>
      STORY_LINKS.includes(story(c.id)),
    );
    return {
      step: step(clue.fields),
      fact,
      ...(unranked && { unranked }),
      ...(evidence && { leaning: chosen.leaning }),
      ...(chosen.leaning?.why === 'changed' && {
        evidence: evidence?.watermark,
      }),
      opportunity: {
        ...choice,
        available,
        eligible: available && options.candidates.length > 1 && budgetLeft,
        changed: picked !== neutral,
        delivered: STORY_LINKS.includes(story(picked)),
        link: story(picked),
        ...(given?.thread && { thread: given.thread }),
        fact: fact.id,
      },
    };
  }
  return planAnswer(g, task, me, fields, step, pick);
}

// The Detective's answer about two players, or about a Body Double who stands
// in for one, and the fact it leaves behind.
function askedFact(
  g: Game,
  me: Player,
  a: Player,
  b: Player,
  answered: (first: Player, second: Player) => 'Yes' | 'No',
) {
  const first = bodyDoubleFor(g, me, 'detective', a.id) ?? a;
  const second = bodyDoubleFor(g, me, 'detective', b.id) ?? b;
  const answer = answered(first, second);
  const fact = detectiveFact(g, me, first, second, answer);
  if (first !== a || second !== b) fact.asked = [a.id, b.id].sort();
  return { answer, fact };
}

function planAnswer(
  g: Game,
  task: Task,
  me: Player,
  fields: StepFields,
  step: (extra?: StepFields) => Step,
  pick: (ids: readonly string[]) => string | null,
): Planned {
  const impaired = !healthy(me);
  // A coin fixed by the secret and this task, for a Yes or No the truth
  // does not bind.
  const coin = () => pick(['No', 'Yes']) as 'Yes' | 'No';
  // What really happened, or one other living seat, picked the same way.
  const seatOrTruth = () => {
    const others = g.players
      .filter(
        (p) =>
          p.publicAlive &&
          !p.departed &&
          p.id !== me.id &&
          p.id !== fields.target,
      )
      .map((p) => p.id);
    const picked = pick(['', ...others]);
    const name = g.players.find((p) => p.id === picked)?.name;
    return step(name ? { info: name } : {});
  };
  switch (task.role) {
    case 'detective': {
      const [a, b] = [fields.target, fields.target2].map((id) =>
        g.players.find((p) => p.id === id),
      );
      if (!a || !b) return { halt: 'step-refused' };
      const { answer, fact } = askedFact(g, me, a, b, (first, second) =>
        impaired ? coin() : detectiveAnswer(g, first, second),
      );
      return { step: step(impaired ? { info: answer } : {}), fact };
    }
    case 'judge':
    case 'apothecary':
      return { step: step(impaired ? { info: coin() } : {}) };
    case 'watchman':
    case 'tracker':
      return { step: impaired ? seatOrTruth() : step() };
    case 'mortician': {
      // The recorded visits, or one role of the script by name.
      if (!impaired) return { step: step() };
      const names = activeRoles(g).map((r) => r.name);
      const info = pick(['', ...names]);
      return { step: step(info ? { info } : {}) };
    }
    case 'carpenter': {
      // The engine's number, or any number of seats the table allows.
      if (!impaired)
        return carpenterGap(g) === null
          ? { halt: 'unsupported-task' }
          : { step: step() };
      const gaps = Array.from(
        { length: Math.floor(seats(g).length / 2) },
        (_, i) => String(i + 1),
      );
      return { step: step({ info: pick(gaps)! }) };
    }
  }
  // Any other impaired ability has no neutral rule, so the server gives no
  // answer at all.
  if (impaired) return { halt: 'unsupported-task' };
  return { step: step() };
}

function planRuled(
  g: Game,
  task: Task,
  me: Player,
  step: (extra?: StepFields) => Step,
  pick: (ids: readonly string[]) => string | null,
): Planned {
  switch (task.role) {
    case 'mayor': {
      const held = mayorGoodRoles(g, me);
      const good1 = pick(held);
      const good2 = pick(held.filter((r) => r !== good1));
      const mask = pick(g.bluffs.filter((r) => !held.includes(r)));
      if (!good1 || !good2 || !mask) return { halt: 'unsupported-task' };
      return { step: step({ good1, good2, mask }) };
    }
    case 'hexer': {
      // Only a new Fractured player's second role is left to pick.
      const spare = activeRoles(g).filter(
        (r) =>
          r.team === 'townsfolk' &&
          !g.bluffs.includes(r.id) &&
          !g.players.some((p) => p.role === r.id || p.fractured === r.id),
      );
      const fracturedRole = pick(spare.map((r) => r.id));
      return fracturedRole
        ? { step: step({ fracturedRole }) }
        : { halt: 'unsupported-task' };
    }
    // An impaired Exorcist breaks nothing. Unweighed, they are told the truth.
    case 'exorcist':
      return { step: step() };
    default:
      return { halt: 'unsupported-task' };
  }
}

// A clue for an impaired Librarian or Teacher: the neutral pick among every
// clue the engine accepts in form, true or not. A Librarian's names two
// other seats and a Villager role of the script; a Teacher's names a role
// of the script. The fact it leaves is recorded as unsound.
function impairedClue(
  g: Game,
  d: DirectorState,
  me: Player,
  task: Task,
  key: string,
  step: (extra: StepFields) => Step,
  draws?: Draws,
): Planned {
  const candidates: ClueCandidate[] = [];
  const add = (seatIds: string[], id: string, fields: Record<string, string>) =>
    candidates.push(failedClue(task, me, seatIds, id, fields));
  if (task.role === 'teacher') {
    const pair = seatNeighbors(g, me)
      .map((q) => q.id)
      .sort();
    for (const r of activeRoles(g)) add(pair, r.id, { reveal: r.id });
  } else {
    const others = seats(g).filter((q) => q.id !== me.id);
    const villagers = activeRoles(g).filter((r) => r.team === 'townsfolk');
    for (const [i, a] of others.entries())
      for (const b of others.slice(i + 1))
        for (const r of villagers)
          add([a.id, b.id].sort(), r.id, {
            target: a.id,
            target2: b.id,
            reveal: r.id,
          });
  }
  if (!candidates.length) return { halt: 'unsupported-task' };
  const picked = drawn(
    candidates.map((c) => c.id),
    d.seed,
    key,
    draws,
  );
  const clue = candidates.find((c) => c.id === picked)!;
  return { step: step(clue.fields), fact: clueFact(g, clue) };
}

/**
 * A pick of whom something happens to: weighed by what helps Evil under a
 * policy that favors something, else drawn evenly from `ids`.
 */
function drawnOrWeighed(
  g: Game,
  d: DirectorState,
  key: string,
  ids: readonly string[],
  weighed: (t: Table, favor: FavorSettings) => HarmChoice,
  draws?: Draws,
): string | null {
  const favor = favorOf(d);
  if (!favor || !ids.length) return drawn(ids, d.seed, key, draws);
  const choice = weighed(tableOf(g), favor);
  const picked = neutralPick(choice.from, d.seed, key);
  draws?.push({ ...choice, picked });
  return picked;
}

// The step that settles a queued death. A Monster's kill that goes through
// frightens one of the engine's living neighbors of the victim, and a
// working Hunter's night death takes one living Haunt with them. The match's
// secret and the night or day alone settle what the choice leaves open. A
// death that is prevented selects nobody.
function planDeath(
  g: Game,
  d: DirectorState,
  death: DeathItem,
  key: string,
  draws?: Draws,
): Planned {
  const at = key.slice(0, key.indexOf('/death/'));
  const victim = g.players.find((p) => p.id === death.player);
  const fields: StepFields = {};
  if (victim?.alive && !preventedBy(g, death)) {
    const near = monsterFearOptions(g, victim, death);
    const feared = near.length
      ? drawnOrWeighed(
          g,
          d,
          at + '/fear',
          near.map((p) => p.id),
          (t, favor) => fearChoice(t, near, favor),
          draws,
        )
      : null;
    if (feared) fields.monsterFear = feared;
    if (hunterTriggers(g, victim, death)) {
      const haunts = g.players
        .filter((q) => q.alive && !q.departed && team(q.role) === 'minion')
        .map((q) => q.id);
      const haunt = drawnOrWeighed(
        g,
        d,
        at + '/hunter',
        haunts,
        hauntChoice,
        draws,
      );
      if (haunt) fields.hunterHaunt = haunt;
    }
  }
  return { step: { kind: 'death', death: death.id, fields } };
}

// Ends the day and picks, for each Fractured player, which of their two roles
// they have in the night it begins.
function planDayEnd(g: Game, d: DirectorState, draws?: Draws): Planned {
  const roles = Object.fromEntries(
    fracturedPlayers(g).map((p) => [
      'fractured_' + p.id,
      drawnOrWeighed(
        g,
        d,
        `${d.round}/n${g.night + 1}/fractured:${p.id}`,
        [p.role, p.fractured!],
        (t, favor) => fracturedChoice(t, p, favor),
        draws,
      )!,
    ]),
  );
  return {
    step: { kind: 'day-end', ...(Object.keys(roles).length && { roles }) },
  };
}

// An Executioner's new target: a pick among everybody the rules allow, fixed
// by the match's secret and the target who was lost.
function planTarget(
  g: Game,
  d: DirectorState,
  player: string,
  key: string,
  draws?: Draws,
): Planned {
  const p = g.players.find((q) => q.id === player)!;
  const ids = newTargets(g, p).map((q) => q.id);
  const target = drawn(ids, d.seed, key, draws);
  return target
    ? { step: { kind: 'target', player, target } }
    : { halt: 'step-refused' };
}

/**
 * The step the server would take now, or null when there is nothing to
 * do. Reading only: the game and the state are left as they are. Each neutral
 * pick behind the step is added to `draws`, for an AI game's log. The live
 * table asks for none. `evidence` is the table's public talk, where the game
 * may use it to choose among true clues; `talk` is what an AI game's players
 * have said aloud, for what a failed ability is told.
 */
export function propose(
  g: Game,
  d: DirectorState,
  revision: number,
  now: number,
  draws?: Draws,
  evidence?: Projection | null,
  talk?: readonly Said[],
): Proposal | { halt: SafeCode } | { ask: string[] } | null {
  const o = obligation(g, now);
  if (o.kind === 'wait') return null;
  if (o.kind === 'ask') return { ask: o.tasks };
  if (o.kind === 'halt') return { halt: o.code };
  const owed = o.owed;
  const planned: Planned =
    owed.kind === 'night-task'
      ? planTask(g, d, owed.task, o.key, draws, evidence, talk)
      : owed.kind === 'death'
        ? planDeath(g, d, owed.death, o.key, draws)
        : owed.kind === 'day-end'
          ? planDayEnd(g, d, draws)
          : owed.kind === 'target'
            ? planTarget(g, d, owed.player, o.key, draws)
            : { step: owed };
  if ('halt' in planned) return planned;
  return {
    round: d.round,
    epoch: d.epoch,
    consent: d.consent,
    policy: d.policy,
    revision,
    phase: g.phase,
    night: g.night,
    day: g.day,
    key: o.key,
    choice: choiceRead(g, owed),
    step: planned.step,
    ...(planned.fact && { fact: planned.fact }),
    ...(planned.opportunity && { opportunity: planned.opportunity }),
    ...(planned.unranked && { unranked: planned.unranked }),
    ...(planned.evidence !== undefined && { evidence: planned.evidence }),
    ...(planned.leaning && { leaning: planned.leaning }),
    cost: 0,
  };
}

// ---------------------------------------------------------------- committing

/** Why a proposal no longer fits the table, or null when it still does. */
export function staleness(
  g: Game,
  d: DirectorState,
  p: Proposal,
  revision: number,
  now: number,
  evidence?: Projection | null,
): Refusal | null {
  const mark = g.director;
  if (!mark) return 'not-automatic';
  if (mark.pause) return 'paused';
  if (p.round !== d.round || p.round !== mark.round) return 'stale-round';
  if (p.epoch !== d.epoch) return 'stale-epoch';
  if (p.consent !== d.consent) return 'stale-consent';
  if (p.policy !== d.policy || p.policy !== mark.policy) return 'stale-policy';
  if (p.revision !== revision) return 'stale-revision';
  if (p.phase !== g.phase || p.night !== g.night || p.day !== g.day)
    return 'stale-phase';
  if (d.receipts.some((r) => r.key === p.key)) return 'duplicate';
  const o = obligation(g, now);
  if (o.kind !== 'step' || o.key !== p.key) return 'stale-task';
  if (choiceRead(g, o.owed) !== p.choice) return 'stale-choice';
  // What moved the clue was taken back, or is no longer to be used.
  if (p.evidence !== undefined && p.evidence !== evidence?.watermark)
    return 'stale-evidence';
  if (p.cost > d.budget) return 'over-budget';
  return null;
}

/**
 * Applies a proposal if it still fits the table at `revision`, and returns
 * the game and the state to write together as the next revision. The step,
 * the receipt, the budget and the delivered fact change together or not at
 * all. A refused proposal changes nothing; a step the engine refuses throws.
 * `evidence` is the table's public talk as it stands now, for a proposal it
 * moved. Nothing of it is written.
 */
export function commitProposal(
  g: Game,
  d: DirectorState,
  p: Proposal,
  revision: number,
  now: number,
  evidence?: Projection | null,
): Turn | { refused: Refusal } {
  const refused = staleness(g, d, p, revision, now, evidence);
  if (refused) return { refused };
  const game = structuredClone(g);
  applyStep(game, p.step, now);
  const budget = d.budget - p.cost;
  const tension = tensionFor(g, d);
  const o = p.opportunity;
  // A changed pick spends one from the round and one from its thread.
  const story =
    d.story && o?.changed
      ? {
          left: d.story.left - 1,
          threads: o.thread
            ? {
                ...d.story.threads,
                [o.thread]: (d.story.threads[o.thread] ?? 0) + 1,
              }
            : d.story.threads,
        }
      : d.story;
  const receipt: Receipt = {
    id: digestOf(`${d.seed}\nreceipt\n${p.key}`),
    key: p.key,
    policy: d.policy,
    revision: revision + 1,
    budget,
    effect: p.step.kind,
  };
  return {
    game,
    director: {
      ...d,
      budget,
      ...(tension && { tension }),
      ...(story && { story }),
      ...(o && {
        opportunities: [...(d.opportunities ?? []), o].slice(-RECEIPT_LIMIT),
      }),
      receipts: [...d.receipts, receipt].slice(-RECEIPT_LIMIT),
      facts: p.fact
        ? [
            ...d.facts,
            {
              ...p.fact,
              rev: revision + 1,
              epoch: d.epoch,
              source: p.key,
              ...(p.choice && { choice: p.choice }),
              receipt: receipt.id,
            },
          ].slice(-FACT_LIMIT)
        : d.facts,
    },
  };
}

// ---------------------------------------------------------------- turns

function paused(
  g: Game,
  d: DirectorState | undefined,
  reason: DirectorPause['reason'],
  code: SafeCode,
  now: number,
): Turn {
  const game = structuredClone(g);
  // A sealed game has no retry at all, and a stop that follows the
  // organizer's request to try again has used the one it had.
  const spent = reason === 'sealed' || !!game.director!.retried;
  game.director = {
    ...game.director!,
    // Fresh for every pause. The id carries no meaning and names nothing.
    pause: {
      id: uuid(),
      reason,
      code,
      at: now,
      ...(spent && { lapsed: true }),
    },
  };
  const base: DirectorState = d ?? emptyState(game);
  const { replaced: _replaced, ...kept } = base;
  // Stopping makes every earlier proposal stale.
  return { game, director: { ...kept, epoch: base.epoch + 1 } };
}

// Stops the game for the choices that ran out of time. Each missing seat
// gets one fresh private window; nothing is chosen for anyone.
function asked(g: Game, d: DirectorState, keys: string[], now: number): Turn {
  const game = structuredClone(g);
  const { retried: _retried, ...mark } = game.director!;
  game.director = {
    ...mark,
    pause: { id: uuid(), reason: 'choice', code: 'choice-missing', at: now },
  };
  for (const key of keys) openChoiceWindow(game, key, now);
  return { game, director: { ...d, epoch: d.epoch + 1 } };
}

// While stopped for choices the server does one thing: once every window
// has run out it notes that, so the organizer can be told a way out exists.
// A reply or a new window takes the note away again.
function lapsed(g: Game, d: DirectorState, now: number): Turn | null {
  const pause = g.director?.pause;
  if (pause?.reason !== 'choice' || pause.lapsed) return null;
  const windows = Object.values(pause.windows ?? {});
  if (windows.some((w) => now < w.deadline)) return null;
  const game = structuredClone(g);
  game.director = { ...game.director!, pause: { ...pause, lapsed: true } };
  return { game, director: d };
}

// A stop that has stood for the whole bound ends the game with no result.
const abandonAt = (pause: DirectorPause) => pause.at + ABANDON_AFTER_MS;
function abandoned(g: Game, d: DirectorState | undefined, now: number): Turn {
  const game = structuredClone(g);
  abandonGame(game, now);
  // The lobby is not automatic: the table drops this state with the mark.
  return { game, director: d ?? emptyState(g) };
}
function finished(g: Game, d: DirectorState | undefined): Turn {
  const game = structuredClone(g);
  delete game.director;
  // What the recap may tell of the story is kept before the facts go: only
  // for a game that reached a result, from results with their provenance.
  const notes = d && g.winner ? storyNotes(g, d.facts, d.tuning?.threads) : [];
  if (notes.length) game.storyNotes = notes;
  // The table drops this state with the mark.
  return { game, director: d ?? emptyState(g) };
}
const emptyState = (g: Game): DirectorState => ({
  version: DIRECTOR_VERSION,
  policy: g.director?.policy ?? '',
  round: g.director?.round ?? '',
  seed: '',
  epoch: 0,
  consent: 0,
  budget: LIVE_BUDGET,
  receipts: [],
  facts: [],
});

/** Why the state kept beside a game cannot continue it, or null. */
export function restoreIssue(
  g: Game,
  d: DirectorState | undefined,
): SafeCode | null {
  const mark = g.director;
  if (!mark) return null;
  if (!d) return 'state-missing';
  if (
    d.version !== DIRECTOR_VERSION ||
    !SUPPORTED_POLICIES.includes(d.policy) ||
    !SUPPORTED_POLICIES.includes(mark.policy)
  )
    return 'unsupported-version';
  if (d.policy !== mark.policy || d.round !== mark.round || !mark.round)
    return 'state-mismatch';
  return null;
}

/**
 * Takes the scoring out of a game that is under way: the game and its
 * state change to the neutral policy together, and every proposal worked
 * out before stops being valid. What was already applied stays. Null when
 * the game is already played that way, or cannot be continued whatever
 * its policy. A game never changes back.
 */
export function withoutScoring(
  g: Game,
  d: DirectorState | undefined,
): Turn | null {
  const mark = g.director;
  if (!mark || !d || restoreIssue(g, d) || d.policy === NEUTRAL_POLICY)
    return null;
  const game = structuredClone(g);
  game.director = { ...mark, policy: NEUTRAL_POLICY };
  return {
    game,
    director: { ...d, policy: NEUTRAL_POLICY, epoch: d.epoch + 1 },
  };
}

/**
 * One turn of the server at the table: the next game and state to commit
 * together, or null when there is nothing to do yet. A step that cannot be
 * taken stops the game with a safe code instead of being forced. `evidence`
 * is the table's public talk, where the game may use it, and `talk` what the
 * players of an AI game have said aloud.
 */
export function directorTurn(
  g: Game,
  d: DirectorState | undefined,
  revision: number,
  now: number,
  evidence?: Projection | null,
  talk?: readonly Said[],
): Turn | null {
  const mark = g.director;
  if (!mark) return null;
  // A finished game owes nothing more. Its mark goes, and with it the
  // state kept beside the game: the secret, the receipts and the facts
  // are not kept past the round they belong to.
  if (g.phase === 'ended') return finished(g, d);
  const broken = restoreIssue(g, d);
  if (mark.pause && now >= abandonAt(mark.pause)) return abandoned(g, d, now);
  if (mark.pause && (mark.pause.reason !== 'choice' || !broken))
    return lapsed(g, d!, now);
  // Without its own state, or under a version this build does not know,
  // the game is sealed: it is never handed to a human Storyteller and
  // never continued on a guess.
  if (broken) return paused(g, d, 'sealed', broken, now);
  if (d!.replaced) return paused(g, d, 'integrity', 'state-replaced', now);
  // Whatever is thrown on the way goes back with the turn.
  const faults: NonNullable<Turn['faults']> = [];
  const withFaults = (turn: Turn): Turn =>
    faults.length ? { ...turn, faults } : turn;
  const stopped = (error: unknown): Turn => {
    faults.push({ at: 'step', error });
    return withFaults(paused(g, d, 'integrity', 'step-refused', now));
  };
  let proposal: ReturnType<typeof propose>;
  try {
    proposal = propose(g, d!, revision, now, undefined, evidence, talk);
  } catch (error) {
    return stopped(error);
  }
  if (!proposal) return null;
  if ('ask' in proposal) return asked(g, d!, proposal.ask, now);
  if ('halt' in proposal) return paused(g, d, 'integrity', proposal.halt, now);
  if (proposal.unranked)
    faults.push({ at: 'ranking', error: proposal.unranked.error });
  try {
    const done = commitProposal(g, d!, proposal, revision, now, evidence);
    if ('refused' in done)
      return withFaults(
        paused(
          g,
          d,
          'integrity',
          done.refused === 'duplicate' ? 'no-progress' : 'step-refused',
          now,
        ),
      );
    // A step was taken, so an earlier request to try again has worked.
    if (done.game.director?.retried) {
      const { retried: _retried, ...mark } = done.game.director;
      done.game.director = mark;
    }
    return withFaults(done);
  } catch (error) {
    return stopped(error);
  }
}

/**
 * When the table should next give the server a turn: `now` when a step is
 * ready, a later time when it is waiting on the clock, or null when only
 * people can move the game on.
 */
export function directorWake(
  g: Game,
  d: DirectorState | undefined,
  now: number,
): number | null {
  const mark = g.director;
  if (!mark) return null;
  if (g.phase === 'ended') return now;
  const pause = mark.pause;
  // A stop is left alone until people act or its bound runs out.
  if (pause && pause.reason !== 'choice') return abandonAt(pause);
  if (restoreIssue(g, d)) return now;
  if (pause) {
    // One wake when the last window runs out, then nothing until a person
    // acts or the bound runs out: an unanswered window never becomes a loop.
    if (pause.lapsed) return abandonAt(pause);
    const ends = Object.values(pause.windows ?? {}).map((w) => w.deadline);
    return ends.length ? Math.min(Math.max(...ends), abandonAt(pause)) : now;
  }
  if (d!.replaced) return now;
  const o = obligation(g, now);
  return o.kind === 'wait' ? o.until : now;
}

// ---------------------------------------------------------------- storage

/**
 * The state to keep after the game was reloaded from outside the table
 * object (an administrator's revision, or a saved copy that refused the
 * table's write). Receipts of revisions that were thrown away go with
 * them. Their facts stay, marked corrected: the player was told and the
 * delivery happened, but a branch that was thrown away is evidence for
 * nothing and opens no thread. The opportunity records of those turns go
 * too and give back the story budget they spent, so a choice played again
 * spends it once. A tension reading taken on a
 * night the game no longer reached is dropped and read again. Every
 * earlier proposal becomes stale, and the next turn stops for the
 * organizer. A game that is no longer automatic keeps nothing.
 */
export function directorAfterReload(
  loaded: Game,
  previous: DirectorState | undefined,
  kept: number | undefined,
): DirectorState | undefined {
  if (!loaded.director || !previous) return undefined;
  const survives = (revision: number) => kept === undefined || revision <= kept;
  const receipts = previous.receipts.filter((r) => survives(r.revision));
  // The turns thrown away are the latest ones, so their receipts are still
  // kept: their choices give back what they spent.
  const gone = new Set(
    previous.receipts.filter((r) => !survives(r.revision)).map((r) => r.key),
  );
  const opportunities = previous.opportunities?.filter((o) => !gone.has(o.key));
  const undone = (previous.opportunities ?? []).filter(
    (o) => gone.has(o.key) && o.changed,
  );
  const story = previous.story && {
    left: previous.story.left + undone.length,
    threads: undone.reduce<Record<string, number>>(
      (spent, o) =>
        o.thread ? { ...spent, [o.thread]: (spent[o.thread] ?? 1) - 1 } : spent,
      previous.story.threads,
    ),
  };
  const { tension, ...rest } = previous;
  return {
    ...rest,
    ...(tension && tension.cycle <= loaded.night && { tension }),
    ...(opportunities && { opportunities }),
    ...(story && { story }),
    epoch: previous.epoch + 1,
    receipts,
    facts: previous.facts.map((f) =>
      survives(f.rev) || f.corrected !== undefined
        ? f
        : { ...f, corrected: (kept ?? f.rev) + 1 },
    ),
    replaced: true,
  };
}

/**
 * Forgets what was observed of the players when one withdraws consent:
 * nothing a player made public is kept as such, and proposals that read it
 * become stale. Receipts and the steps already applied stay as they are.
 */
export function withdrawConsent(d: DirectorState): DirectorState {
  return {
    ...d,
    consent: d.consent + 1,
    facts: d.facts.map(({ shared: _shared, ...fact }) => fact),
  };
}
