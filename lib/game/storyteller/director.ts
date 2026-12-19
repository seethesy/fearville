// The server's turn at a table it runs: find the one thing the game is
// owed next, propose a legal step for it, check the proposal against the
// table as it now stands and apply it once. Everything here is a pure
// function of the game, the state kept beside it and the clock. Timers,
// storage and publication belong to the table object.
import { UserError } from '../../http/response.ts';
import { healthy, tasks } from '../engine.ts';
import {
  choiceSpec,
  nightChoiceDeadlineFor,
  openChoiceWindow,
  pendingDeath,
  preventedBy,
  type Task,
} from '../hms.ts';
import { detectiveAnswer, isHof, monsterFearOptions } from '../hof.ts';
import { presetById } from '../hof/presets.ts';
import { abandonGame } from '../lobby.ts';
import {
  uuid,
  type DeathItem,
  type DirectorPause,
  type Game,
  type Phase,
} from '../types.ts';
import { clueOptions, digestOf } from './clues.ts';
import {
  applyStep,
  type Step,
  type StepFields,
  type StepKind,
} from './effects.ts';
import { clueFact, detectiveFact, type DeliveredFact } from './facts.ts';
import {
  NEUTRAL_POLICY,
  neutralPick,
  POLICY_VERSION,
  rankClues,
} from './score.ts';

/** The shape of the state kept beside the game. */
export const DIRECTOR_VERSION = 1;
/** Policies this build can continue a game under. */
export const SUPPORTED_POLICIES: readonly string[] = [
  POLICY_VERSION,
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
const LANTERNS = 'horrors-8-lanterns';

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
export type StoredFact = DeliveredFact & {
  /** The table revision that delivered it. */
  rev: number;
};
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
  | 'duplicate'
  | 'over-budget';
export type Turn = { game: Game; director: DirectorState };

// ---------------------------------------------------------------- starting

/**
 * Why a game may not be run by the server, or '' when it may. Only the
 * eight-seat Lanterns deal on its first night is supported: the listed
 * roles, one Amnesiac, the Detective's uncursed Sinful Villager and three
 * masks, with no ranked play, Sandbox or Night Rite.
 */
export function automaticIssue(g: Game): string {
  const preset = presetById(LANTERNS);
  const sorted = (ids: readonly string[]) => [...ids].sort().join(',');
  if (!preset || !isHof(g) || g.script !== 'horrors') return 'script';
  // Only a table made for the server to run, never one people run.
  if (!g.automatic || g.sandbox || g.ranked || g.rite?.config.enabled)
    return 'table-kind';
  if (g.phase !== 'night' || g.night !== 1 || g.done.length) return 'phase';
  if (
    g.players.length !== preset.players ||
    g.players.some((p) => p.departed || !p.alive)
  )
    return 'seats';
  if (sorted(g.players.map((p) => p.role)) !== sorted(preset.roles))
    return 'roles';
  const cursed = g.players.filter((p) => p.curse);
  if (cursed.length !== 1 || cursed[0].curse !== 'amnesiac') return 'curses';
  const herring = g.players.find((p) => p.id === g.redHerring);
  if (!herring || herring.curse) return 'sinful-villager';
  if (g.bluffs.length !== 3) return 'masks';
  return '';
}

/**
 * Hands a freshly dealt game to the server. It marks the game, drops the
 * rewind history a human Storyteller's setup left and returns the state to
 * keep beside it. `seed` is the match's secret. `scored` is false to play
 * the whole game with neutral picks.
 */
export function enableAutomatic(
  g: Game,
  seed: string,
  scored = true,
): DirectorState {
  const issue = automaticIssue(g);
  if (issue)
    throw new UserError('This game cannot be run automatically: ' + issue);
  const round = digestOf(`${seed}\nround\n${g.code}\n${g.gameStartedAt ?? 0}`);
  const policy = scored ? POLICY_VERSION : NEUTRAL_POLICY;
  g.director = { policy, round };
  g.history = [];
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
  };
}

// ---------------------------------------------------------------- obligations

const INTRODUCTIONS = ['minioninfo', 'demoninfo'];
const SCORED = ['hoflibrarian', 'teacher'];
// Abilities whose result the engine computes from the player's choice.
const ENGINE = ['carpenter', 'detective', 'watchman', 'monster', 'deaths'];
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
  | { kind: 'day-end' };
export type Obligation =
  /** Nothing to do before `until` (or until something else changes). */
  | { kind: 'wait'; until: number | null }
  | { kind: 'step'; key: string; owed: Owed }
  /** These night tasks' choices ran out of time unanswered. */
  | { kind: 'ask'; tasks: string[] }
  /** The game cannot go on by a supported step. */
  | { kind: 'halt'; code: SafeCode };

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
    // Nominations, votes and the day's timers belong to the players and
    // the clock. The server acts again once the review is reached: first
    // to carry out the vote, then, with any execution settled, to end the
    // day.
    if (g.phase !== 'dayReview') return wait();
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
    if (![...INTRODUCTIONS, ...SCORED, ...ENGINE].includes(task.role))
      return { kind: 'halt', code: 'unsupported-task' };
    return {
      kind: 'step',
      key: `${at}/${task.key}`,
      owed: { kind: 'night-task', task },
    };
  }
  const shown = introductionsEnd(g);
  if (now < shown) return wait(shown);
  return { kind: 'step', key: `${at}/dawn`, owed: { kind: 'dawn' } };
}

// ---------------------------------------------------------------- proposing

// A player's submitted choice, field for field, as the engine reads it.
function choiceFields(g: Game, task: Task): StepFields {
  const c = g.nightChoices?.[task.key];
  if (!c) return {};
  return {
    choiceId: c.id,
    ...(c.pass
      ? { pass: true }
      : {
          target: c.target,
          target2: c.target2,
          ...(c.target3 && { target3: c.target3 }),
        }),
    ...(c.flag !== undefined && { hidden: c.flag }),
    ...(c.pick !== undefined && { curse: c.pick }),
  };
}

type Planned = { step: Step; fact?: DeliveredFact } | { halt: SafeCode };

// The id of the player's choice a step for `owed` reads, or ''.
const choiceRead = (g: Game, owed: Owed) =>
  (owed.kind === 'night-task' && g.nightChoices?.[owed.task.key]?.id) || '';

// The step for one night task. A scored clue uses the game's policy. Under
// the neutral policy, or if scoring fails, the neutral pick among the same
// legal options stands in.
function planTask(g: Game, d: DirectorState, task: Task, key: string): Planned {
  const fields = choiceFields(g, task);
  const step = (extra: StepFields = {}): Step => ({
    kind: 'night-task',
    task: task.key,
    fields: { ...fields, ...extra },
  });
  if (SCORED.includes(task.role)) {
    const options = clueOptions(g, task.key);
    if (!options.candidates.length) return { halt: 'unsupported-task' };
    const neutral = () =>
      neutralPick(
        options.candidates.map((c) => c.id),
        d.seed,
        task.key,
      );
    let picked: string | null;
    try {
      picked =
        d.policy === NEUTRAL_POLICY
          ? neutral()
          : rankClues({
              options,
              facts: d.facts,
              seed: d.seed,
              recipientAlive: !!g.players.find((p) => p.id === task.player)
                ?.alive,
            }).selected;
    } catch {
      picked = neutral();
    }
    const clue = options.candidates.find((c) => c.id === picked);
    if (!clue) return { halt: 'unsupported-task' };
    return { step: step(clue.fields), fact: clueFact(g, clue) };
  }
  const me = g.players.find((p) => p.id === task.player);
  const impaired = !!me && !healthy(me);
  if (task.role === 'detective' && me) {
    const [a, b] = [fields.target, fields.target2].map((id) =>
      g.players.find((p) => p.id === id),
    );
    if (!a || !b) return { halt: 'step-refused' };
    // An impaired answer is not bound to the truth. The neutral rule is a
    // coin fixed by the match's secret and this task, not by the story.
    const answer = impaired
      ? (neutralPick(['No', 'Yes'], d.seed, key) as 'Yes' | 'No')
      : detectiveAnswer(g, a, b);
    return {
      step: step(impaired ? { info: answer } : {}),
      fact: detectiveFact(g, me, a, b, answer),
    };
  }
  if (task.role === 'watchman' && me && impaired) {
    // The neutral rule for an impaired lookout: what really happened, or
    // one other living seat, picked the same way.
    const others = g.players
      .filter(
        (p) =>
          p.publicAlive &&
          !p.departed &&
          p.id !== me.id &&
          p.id !== fields.target,
      )
      .map((p) => p.id);
    const picked = neutralPick(['', ...others], d.seed, key);
    const name = g.players.find((p) => p.id === picked)?.name;
    return { step: step(name ? { info: name } : {}) };
  }
  // The engine turns an impaired Monster's visit into a kill that fails.
  // Any other impaired ability has no neutral rule, so the server gives no
  // answer at all.
  if (impaired && task.role !== 'monster') return { halt: 'unsupported-task' };
  return { step: step() };
}

// The step that settles a queued death. A Monster's kill that goes through
// frightens one of the engine's living neighbors of the victim: which one
// is a neutral pick, fixed by the match's secret and the night or day
// alone. A death that is prevented selects nobody.
function planDeath(
  g: Game,
  d: DirectorState,
  death: DeathItem,
  key: string,
): Planned {
  const tag = key.slice(0, key.indexOf('/death/')) + '/fear';
  const victim = g.players.find((p) => p.id === death.player);
  const fields: StepFields = {};
  if (victim?.alive && !preventedBy(g, death)) {
    const near = monsterFearOptions(g, victim, death).map((p) => p.id);
    const feared = near.length ? neutralPick(near, d.seed, tag) : null;
    if (feared) fields.monsterFear = feared;
  }
  return { step: { kind: 'death', death: death.id, fields } };
}

/**
 * The step the server would take now, or null when there is nothing to
 * do. Reading only: the game and the state are left as they are.
 */
export function propose(
  g: Game,
  d: DirectorState,
  revision: number,
  now: number,
): Proposal | { halt: SafeCode } | { ask: string[] } | null {
  const o = obligation(g, now);
  if (o.kind === 'wait') return null;
  if (o.kind === 'ask') return { ask: o.tasks };
  if (o.kind === 'halt') return { halt: o.code };
  const owed = o.owed;
  const planned: Planned =
    owed.kind === 'night-task'
      ? planTask(g, d, owed.task, o.key)
      : owed.kind === 'death'
        ? planDeath(g, d, owed.death, o.key)
        : { step: { kind: owed.kind } };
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
  if (p.cost > d.budget) return 'over-budget';
  return null;
}

/**
 * Applies a proposal if it still fits the table at `revision`, and returns
 * the game and the state to write together as the next revision. The step,
 * the receipt, the budget and the delivered fact change together or not at
 * all. A refused proposal changes nothing; a step the engine refuses throws.
 */
export function commitProposal(
  g: Game,
  d: DirectorState,
  p: Proposal,
  revision: number,
  now: number,
): Turn | { refused: Refusal } {
  const refused = staleness(g, d, p, revision, now);
  if (refused) return { refused };
  const game = structuredClone(g);
  applyStep(game, p.step, now);
  const budget = d.budget - p.cost;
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
      receipts: [...d.receipts, receipt].slice(-RECEIPT_LIMIT),
      facts: p.fact
        ? [...d.facts, { ...p.fact, rev: revision + 1 }].slice(-FACT_LIMIT)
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
 * taken stops the game with a safe code instead of being forced.
 */
export function directorTurn(
  g: Game,
  d: DirectorState | undefined,
  revision: number,
  now: number,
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
  let proposal: ReturnType<typeof propose>;
  try {
    proposal = propose(g, d!, revision, now);
  } catch {
    return paused(g, d, 'integrity', 'step-refused', now);
  }
  if (!proposal) return null;
  if ('ask' in proposal) return asked(g, d!, proposal.ask, now);
  if ('halt' in proposal) return paused(g, d, 'integrity', proposal.halt, now);
  try {
    const done = commitProposal(g, d!, proposal, revision, now);
    if ('refused' in done)
      return paused(
        g,
        d,
        'integrity',
        done.refused === 'duplicate' ? 'no-progress' : 'step-refused',
        now,
      );
    // A step was taken, so an earlier request to try again has worked.
    if (done.game.director?.retried) {
      const { retried: _retried, ...mark } = done.game.director;
      done.game.director = mark;
    }
    return done;
  } catch {
    return paused(g, d, 'integrity', 'step-refused', now);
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
 * table's write). Receipts and facts of revisions that were thrown away go
 * with them, every earlier proposal becomes stale, and the next turn stops
 * for the organizer. A game that is no longer automatic keeps nothing.
 */
export function directorAfterReload(
  loaded: Game,
  previous: DirectorState | undefined,
  kept: number | undefined,
): DirectorState | undefined {
  if (!loaded.director || !previous) return undefined;
  const survives = (revision: number) => kept === undefined || revision <= kept;
  return {
    ...previous,
    epoch: previous.epoch + 1,
    receipts: previous.receipts.filter((r) => survives(r.revision)),
    facts: previous.facts.filter((f) => survives(f.rev)),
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
