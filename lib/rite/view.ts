import type { Actor, Game } from '../game/types.ts';
import {
  vigilNames,
  DEFAULT_CONFIG,
  type Pattern,
  type Squad,
  type Block,
  type CaseScope,
  type BoardSize,
  type Vial,
  type Triple,
  type Page,
  type Altar,
  type RitualRule,
} from './types.ts';
import { boardSize, settledBoard } from './board.ts';
import { KILLING } from './grid/vocabulary.ts';
import { riteHeld, riteNow } from './engine/lock.ts';
import { riteSetupIssues } from './engine/setup.ts';
export type RitePuzzleView = {
  type: 'board' | 'lab' | 'grid' | 'ritual';
  /** Escape: squares along each side of the board. */
  size?: BoardSize;
  blocks?: Block[];
  vials?: Vial[];
  phase: 'day' | 'lock' | 'wait' | 'turn' | 'locked' | 'done';
  deadline?: number;
  turn?: string;
  vote?: {
    id: string;
    kind: 'undo' | 'reset';
    deadline: number;
    canVote: boolean;
    answered: boolean;
  };
  voteResult?: { id: string; passed: boolean };
  ruined?: string;
  canUndo?: boolean;
  clues?: {
    id: string;
    hidden: boolean;
    revealNight: number;
    text?: string;
    forged?: boolean;
  }[];
  /** Crack the Case: who, where and what the case is about. */
  scope?: CaseScope;
  placements?: Triple[];
  submission?: Triple[];
  /** The answer of a solved case: who the killer was, and where. */
  culprit?: { character: number; location: number };
  book?: Page[];
  altar?: Altar;
  omens?: number[][];
  rules?: RitualRule[];
  keeperRules?: RitualRule[];
  omensFor?: string;
  keeperFor?: string;
  myOmensHolder?: string;
  myKeeper?: string;
  usedTonight?: boolean;
  result?: boolean;
  performed?: boolean;
  firstAttemptNight?: number;
};
// A read never writes, so a saved board is settled for the view alone.
const settled = (s: Squad): Squad =>
  s.state.type === 'board' ? { ...s, state: settledBoard(s.state) } : s;
export function riteView(g: Game, a: Actor, at: number) {
  const r = g.rite;
  // While the Storyteller has the night choices paused, a lock still running
  // stands still: it has no time to count down to.
  const held = riteHeld(g);
  const now = riteNow(g, at);
  if (a.host)
    return {
      host: true as const,
      enabled: r?.config.enabled ?? false,
      config: r?.config ?? { ...DEFAULT_CONFIG, enabled: false },
      plans: r?.plans ?? [],
      // What still blocks the start (unplaced seats, team sizes).
      issues:
        g.phase === 'lobby' || r?.status === 'dormant'
          ? riteSetupIssues(g)
          : [],
      squads: (r?.squads ?? []).map(settled),
      status: r?.status ?? 'dormant',
      epoch: r?.epoch ?? '',
      lockUntil: r?.lockUntil && r.lockUntil + (at - now),
      windowEnd: r?.windowEnd && r.windowEnd + (at - now),
      needed: r ? Math.ceil(r.config.threshold * r.squads.length) : 0,
      preparing:
        !!r?.config.enabled &&
        (r.pendingRedeal?.length ||
          (r.status === 'dormant' &&
            r.plans.some(
              (p) =>
                (p.kind === 'board' || p.kind === 'lab') &&
                p.members.length >= 2 &&
                !r.prepared?.[`${p.id}:${p.kind}:${p.members.length}`],
            ))),
    };
  if (
    !r?.config.enabled ||
    !g.players.some((p) => p.id === a.id && !p.departed)
  )
    return null;
  const s = r.squads.find((s) => s.members.includes(a.id)),
    plan = s ?? r.plans.find((s) => s.members.includes(a.id));
  if (!plan) return null;
  // The vigil is named after its puzzle, as the Storyteller's lists name it.
  const list: { kind: Pattern }[] = s ? r.squads : r.plans;
  const base = {
    host: false as const,
    enabled: true,
    opensNight: r.config.opensNight,
    redealing: !!r.pendingRedeal?.includes(plan.id),
    status: r.status,
    epoch: r.epoch,
    lockUntil: g.phase === 'night' && !held ? r.lockUntil : undefined,
    windowEnd: g.phase === 'night' && !held ? r.windowEnd : undefined,
    squad: {
      id: plan.id,
      kind: plan.kind,
      title: vigilNames(list)[list.indexOf(plan)],
      members: plan.members.map((id) => ({
        id,
        name: g.players.find((p) => p.id === id)?.name ?? 'Player',
      })),
    },
  };
  if (!s || r.pendingRedeal?.includes(s.id)) return { ...base, puzzle: null };
  const { state } = settled(s);
  let phase: RitePuzzleView['phase'] = s.completeNight
    ? 'done'
    : r.status === 'complete'
      ? 'locked'
      : g.phase !== 'night'
        ? 'day'
        : r.lockUntil !== undefined && now < r.lockUntil
          ? 'lock'
          : r.windowEnd !== undefined && now >= r.windowEnd
            ? 'locked'
            : 'wait';
  const puzzle: RitePuzzleView = { type: s.kind, phase };
  if (!held) puzzle.deadline = phase === 'lock' ? r.lockUntil : r.windowEnd;
  if (state.type === 'board' || state.type === 'lab') {
    const t = state.turn,
      current = t?.order[t.cursor % t.order.length] === a.id;
    const snapshot = t?.snapshots[a.id];
    if (phase === 'wait' && state.solved) phase = 'done';
    else if (phase === 'wait') phase = current && !t?.vote ? 'turn' : 'wait';
    puzzle.phase = phase;
    const board =
      g.phase !== 'night' || s.completeNight
        ? state.type === 'board'
          ? state.blocks
          : state.vials
        : current
          ? state.type === 'board'
            ? state.blocks
            : state.vials
          : (snapshot ?? state.nightStart ?? state.original);
    if (state.type === 'board') {
      puzzle.size = boardSize(state);
      puzzle.blocks = structuredClone(board as Block[]);
    } else {
      puzzle.vials = structuredClone(board as Vial[]);
      puzzle.canUndo = current && state.history.at(-1)?.night === g.night;
    }
    if (phase === 'turn' && t) {
      puzzle.turn = t.token;
      if (t.deadline > 0) puzzle.deadline = t.deadline;
    }
    if (t?.vote)
      puzzle.vote = {
        id: t.vote.id,
        kind: t.vote.kind,
        deadline: t.vote.deadline,
        canVote: a.id !== t.vote.caller,
        answered: Object.hasOwn(t.vote.ballots, a.id),
      };
    if (t?.voteResult) puzzle.voteResult = { ...t.voteResult };
    if (t?.ruined) puzzle.ruined = t.ruined;
  } else if (state.type === 'grid') {
    puzzle.phase = phase === 'wait' ? 'turn' : phase;
    puzzle.clues = state.clues
      .filter((c) => c.holder === a.id)
      .map((c) =>
        g.night < c.revealNight
          ? { id: c.id, hidden: true, revealNight: c.revealNight }
          : {
              id: c.id,
              hidden: false,
              revealNight: c.revealNight,
              text: c.text,
              ...(c.forged ? { forged: true } : {}),
            },
      );
    if (state.scope) puzzle.scope = structuredClone(state.scope);
    puzzle.placements = structuredClone(state.placements[a.id] ?? []);
    puzzle.submission = structuredClone(state.submissions[a.id] ?? []);
    const crime =
      phase === 'done' &&
      state.solution.find(({ activity }) => activity === KILLING);
    if (crime)
      puzzle.culprit = {
        character: crime.character,
        location: crime.location,
      };
  } else {
    const own = state.rituals[a.id],
      omens = Object.values(state.rituals).find((x) => x.omensHolder === a.id)!,
      keep = Object.values(state.rituals).find((x) => x.keeper === a.id)!;
    const attempt = own.attempts.find((x) => x.night === g.night);
    puzzle.phase =
      phase === 'wait' &&
      g.night >= r.config.ritualFirstNight &&
      !attempt &&
      !own.doneNight
        ? 'turn'
        : phase === 'wait'
          ? 'locked'
          : phase;
    puzzle.book = structuredClone(state.book);
    puzzle.altar = structuredClone(own.altar);
    if (own.rules?.length) puzzle.rules = structuredClone(own.rules);
    if (keep.rules?.length) puzzle.keeperRules = structuredClone(keep.rules);
    puzzle.omens = structuredClone(omens.decoys ?? omens.omens);
    puzzle.omensFor = omens.performer;
    puzzle.keeperFor = keep.performer;
    puzzle.myOmensHolder = own.omensHolder;
    puzzle.myKeeper = own.keeper;
    puzzle.usedTonight = !!attempt;
    puzzle.performed = own.doneNight !== undefined;
    puzzle.result = attempt?.ok;
    puzzle.firstAttemptNight = r.config.ritualFirstNight;
  }
  return { ...base, puzzle };
}
export type RiteView = ReturnType<typeof riteView>;
