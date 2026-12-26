import { role, uuid, type Game } from '../../game/types.ts';
import {
  type Plan,
  type Squad,
  type BoardState,
  type LabState,
  type Block,
  type RiteState,
  type Vial,
} from '../types.ts';
import { rng, shuffle } from '../random.ts';
import { settledBoard } from '../board.ts';
import { solveLab } from '../lab.ts';
import { generateGrid } from '../grid.ts';
import { nightProfile } from '../generation-settings.ts';
import { generateRitual } from '../ritual.ts';
import { check, riteSetupCheck } from './setup.ts';
export function deal(g: Game, plan: Plan): Squad {
  const r = g.rite!,
    seed = `${r.seed}:${plan.id}`,
    evil = plan.members.filter((id) =>
      ['minion', 'demon'].includes(
        role(g.players.find((p) => p.id === id)?.role ?? '')?.team ?? '',
      ),
    );
  const profile = nightProfile(r.generation);
  const state =
    plan.kind === 'board' || plan.kind === 'lab'
      ? r.prepared?.[`${plan.id}:${plan.kind}:${plan.members.length}`]
      : plan.kind === 'grid'
        ? generateGrid(
            seed,
            plan.members,
            evil,
            r.config.opensNight,
            r.config.forgedPerEvil,
            profile
              ? { ...profile.grid, difficulty: profile.difficulty }
              : undefined,
          )
        : generateRitual(
            seed,
            plan.members,
            evil,
            profile
              ? { ...profile.ritual, difficulty: profile.difficulty }
              : undefined,
          );
  check(
    state,
    'The puzzles are still preparing. Keep the table open, then try again.',
  );
  return { ...plan, state: structuredClone(state) };
}
export function beginRiteNight(g: Game, at: number) {
  const r = g.rite;
  if (
    !r?.config.enabled ||
    r.status === 'complete' ||
    g.night < r.config.opensNight
  )
    return;
  if (r.status === 'dormant') {
    riteSetupCheck(g);
    r.squads = r.plans.map((p) => deal(g, p));
    r.status = 'open';
  }
  r.timerless = !r.config.timed || !!g.sandbox;
  if (r.timerless) {
    delete r.lockUntil;
    delete r.windowEnd;
  } else {
    r.lockUntil = at + r.config.lockSeconds * 1000;
    r.windowEnd = r.lockUntil + r.config.windowSeconds * 1000;
  }
  for (const s of r.squads) {
    if (s.completeNight || (s.state.type !== 'board' && s.state.type !== 'lab'))
      continue;
    if (s.state.type === 'lab')
      s.state.nightStart = structuredClone(s.state.vials);
    else s.state.nightStart = structuredClone(s.state.blocks);
    const order = turnOrder(g, s);
    s.state.turn = {
      order,
      cursor: 0,
      start: r.lockUntil ?? at,
      deadline: r.timerless ? 0 : (r.lockUntil ?? at) + 5000,
      snapshots: {},
      log: [],
      token: uuid(),
    };
  }
}
/**
 * Every dealt board as the rules read it (`settledBoard`), so one whose row is
 * already clear is solved with no further move. Returns whether any changed.
 */
export function settleBoards(r: RiteState) {
  let changed = false;
  for (const s of r.squads) {
    if (s.state.type !== 'board') continue;
    const state = settledBoard(s.state);
    if (state === s.state) continue;
    s.state = state;
    changed = true;
  }
  return changed;
}
export function boardOf(s: BoardState | LabState): Block[] | Vial[] {
  return s.type === 'board' ? s.blocks : s.vials;
}
export function turnPlayer(t: NonNullable<BoardState['turn']>) {
  return t.order[t.cursor % t.order.length];
}
// Vigil members still at the table. A departed member takes no turn, casts
// no vote and is not counted for a majority.
export function presentMembers(g: Game, s: Pick<Squad, 'members'>) {
  return s.members.filter((id) =>
    g.players.some((p) => p.id === id && !p.departed),
  );
}
// Tonight's hidden turn order: the members still at the table, shuffled.
export function turnOrder(g: Game, s: Squad) {
  const r = g.rite!;
  return shuffle(presentMembers(g, s), rng(`${r.seed}:${s.id}:${g.night}`));
}
// Hands the turn to the next member still at the table. With nobody left it
// stays put, so nothing loops or throws; the window or the Storyteller ends
// the night as usual.
export function nextTurn(
  g: Game,
  s: Squad,
  at: number,
  kind: string,
  detail?: string,
) {
  const state = s.state as BoardState | LabState,
    t = state.turn!;
  const player = turnPlayer(t);
  if (!player) return;
  t.snapshots[player] = structuredClone(boardOf(state));
  t.log.push({ player, at, kind, detail });
  const here = new Set(presentMembers(g, s));
  for (let i = 0; i < t.order.length; i++) {
    t.cursor = (t.cursor + 1) % t.order.length;
    if (here.has(turnPlayer(t))) break;
  }
  t.token = uuid();
  t.start = at;
  t.deadline = t.deadline > 0 ? at + 5000 : 0;
}
export function recordMove(s: Squad, at: number, kind: string, detail: string) {
  const t = (s.state as BoardState | LabState).turn!;
  t.log.push({ player: turnPlayer(t), at, kind, detail });
  // Invalidate a duplicate request while keeping this player's timed turn.
  t.token = uuid();
}
// The members whose ballots an undo or reset vote waits for: everyone still
// at the table but the caller.
export const voters = (g: Game, s: Squad, caller: string) =>
  presentMembers(g, s).filter((id) => id !== caller);
export function finishVote(g: Game, s: Squad, at: number) {
  const state = s.state as LabState,
    t = state.turn!,
    vote = t.vote!;
  const passed = voters(g, s, vote.caller).every(
    (id) => vote.ballots[id] === true,
  );
  if (passed) {
    if (vote.kind === 'reset') {
      state.vials = structuredClone(state.original);
      state.history = [];
    } else {
      const last = state.history.pop();
      if (last) state.vials = last.before;
    }
    state.distance =
      solveLab(state.vials, 1500, performance.now() + 4)?.length ?? null;
  }
  t.voteResult = { id: vote.id, passed };
  delete t.vote;
  nextTurn(g, s, at, 'vote', passed ? 'passed' : 'failed');
}
// A member left the table mid-night: a vote that now has every ballot it
// needs closes, and a turn that was theirs moves on.
export function riteMemberLeft(g: Game, id: string, now: number) {
  const r = g.rite;
  if (r?.status !== 'open' || g.phase !== 'night') return;
  settleBoards(r);
  for (const s of r.squads) {
    const state = s.state;
    if (
      s.completeNight ||
      !s.members.includes(id) ||
      (state.type !== 'board' && state.type !== 'lab') ||
      !state.turn ||
      state.solved
    )
      continue;
    const t = state.turn;
    if (t.vote) {
      const vote = t.vote;
      if (
        voters(g, s, vote.caller).every((v) => Object.hasOwn(vote.ballots, v))
      )
        finishVote(g, s, now);
    } else if (turnPlayer(t) === id) nextTurn(g, s, now, 'departed');
  }
}
