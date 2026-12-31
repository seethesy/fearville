import { uuid, type Game } from '../../game/types.ts';
import { messageCard, words } from '../../game/message-card.ts';
import type { BoardState, GridState, LabState, Squad } from '../types.ts';
import { nightPuzzle } from '../bank.ts';
import { settledBoard } from '../board.ts';
import {
  NIGHT_RITE_BOARD_SIZE,
  nightLabOptions,
  nightProfile,
} from '../generation-settings.ts';
import { sameSolution } from '../grid.ts';
import { check } from './setup.ts';
import { riteHeld, riteNow } from './lock.ts';
import {
  finishVote,
  nextTurn,
  presentMembers,
  settleBoards,
  turnOrder,
} from './night.ts';
export function tickRite(g: Game, at: number) {
  const r = g.rite;
  const now = riteNow(g, at);
  let changed = !!r && settleBoards(r);
  // Existing sessions may still carry turn and window deadlines from the
  // former timed Rite. Migrate them once so a live puzzle reopens immediately.
  if (
    r?.status === 'open' &&
    g.phase === 'night' &&
    !r.timerless &&
    !r.config.timed
  ) {
    r.timerless = true;
    delete r.lockUntil;
    delete r.windowEnd;
    for (const squad of r.squads)
      if (squad.state.type === 'board' || squad.state.type === 'lab') {
        if (squad.state.turn) {
          squad.state.turn.deadline = 0;
          if (squad.state.turn.vote) squad.state.turn.vote.deadline = 0;
        }
      }
    changed = true;
  }
  if (
    r?.status === 'open' &&
    g.phase === 'night' &&
    r.config.timed &&
    !g.sandbox
  ) {
    const through = Math.min(now, r.windowEnd ?? now);
    for (const squad of r.squads) {
      if (
        squad.completeNight ||
        (squad.state.type !== 'board' && squad.state.type !== 'lab') ||
        squad.state.solved
      )
        continue;
      const turn = squad.state.turn;
      if (!turn) continue;
      if (
        turn.vote &&
        turn.vote.deadline > 0 &&
        turn.vote.deadline <= through
      ) {
        finishVote(g, squad, turn.vote.deadline);
        changed = true;
      }
      // A timed window is at most 300 seconds, so bounded catch-up covers all
      // missed turns without a poll or an unbounded loop after an outage.
      for (
        let n = 0;
        n < 100 && !turn.vote && turn.deadline > 0 && turn.deadline <= through;
        n++
      ) {
        nextTurn(g, squad, turn.deadline, 'timeout');
        changed = true;
      }
      if (turn.vote && r.windowEnd !== undefined && now >= r.windowEnd) {
        finishVote(g, squad, r.windowEnd);
        changed = true;
      }
    }
  }
  if (
    r?.config.enabled &&
    (r.status === 'dormant' || r.pendingRedeal?.length) &&
    r.plans.length
  ) {
    // Select from puzzles certified offline. Refreshes never run generators.
    r.prepared ??= {};
    r.preparing ??= {};
    const profile = nightProfile(r.generation);
    for (const plan of r.plans.filter(
      (p) =>
        (p.kind === 'board' || p.kind === 'lab') &&
        p.members.length >= 2 &&
        (r.status === 'dormant' || r.pendingRedeal?.includes(p.id)),
    )) {
      const key = `${plan.id}:${plan.kind}:${plan.members.length}`;
      if (r.prepared[key] && !clearWhenDealt(r.prepared[key])) continue;
      const seed = `${r.seed}:${plan.id}`;
      const candidate =
        plan.kind === 'board'
          ? nightPuzzle('board', seed, {
              ...profile?.board,
              size: NIGHT_RITE_BOARD_SIZE,
            })
          : nightPuzzle('lab', seed, nightLabOptions(profile));
      changed = true;
      r.prepared[key] = candidate;
      delete r.preparing[key];
      if (r.pendingRedeal?.includes(plan.id)) {
        const s = r.squads.find((s) => s.id === plan.id)!;
        delete s.completeNight;
        r.pendingRedeal = r.pendingRedeal.filter((id) => id !== plan.id);
        if (g.phase === 'night') {
          candidate.turn = {
            order: turnOrder(g, s),
            cursor: 0,
            start: now,
            deadline:
              r.timerless || g.sandbox
                ? 0
                : Math.max(now, r.lockUntil ?? now) + 5000,
            snapshots: {},
            log: [],
            token: uuid(),
          };
        }
        s.state = structuredClone(candidate);
      }
    }
  }
  return changed;
}
// A saved board that waits with its row clear would open already solved, so a
// new one takes its place.
const clearWhenDealt = (state: BoardState | LabState) =>
  state.type === 'board' && settledBoard(state).solved;
export function riteReady(g: Game, now: number) {
  const r = g.rite;
  if (!r?.config.enabled || r.status !== 'open') return true;
  return (
    !r.pendingRedeal?.length &&
    (r.timerless || r.windowEnd === undefined || riteNow(g, now) >= r.windowEnd)
  );
}
// A grid vigil completes when more than half of the members still at the
// table submitted the solution.
function gridMajority(g: Game, s: Squad, state: GridState) {
  const here = presentMembers(g, s);
  return (
    here.filter((id) =>
      sameSolution(state.submissions[id] ?? [], state.solution),
    ).length >
    here.length / 2
  );
}
const VIGIL_DONE = 'Your vigil’s puzzle is complete.';
export function resolveRite(g: Game, now: number, force = false) {
  const r = g.rite;
  if (!r?.config.enabled || r.status !== 'open' || r.resolvedNight >= g.night)
    return;
  check(force || riteReady(g, now), 'The Night Rite window is still open.');
  settleBoards(r);
  for (const s of r.squads) {
    if (s.completeNight) continue;
    const state = s.state;
    const done =
      state.type === 'board' || state.type === 'lab'
        ? state.solved
        : state.type === 'grid'
          ? gridMajority(g, s, state)
          : Object.values(state.rituals).filter(
              (x) => x.doneNight !== undefined,
            ).length >= 2;
    if (done) {
      s.completeNight = g.night;
      if (r.config.notifyCompletion)
        for (const id of s.members)
          g.messages.push({
            id: uuid(),
            from: 'host',
            to: id,
            text: VIGIL_DONE,
            card: messageCard('Your vigil', [words(VIGIL_DONE)]),
            at: now,
            kind: 'info',
          });
    }
  }
  r.resolvedNight = g.night;
  if (
    r.squads.filter((s) => s.completeNight).length <
    Math.ceil(r.config.threshold * r.squads.length)
  )
    return;
  r.status = 'complete';
  r.completedNight = g.night;
  if (!r.rewardApplied) {
    for (const p of g.players) {
      p.used = false;
      delete p.uses;
    }
    if (g.hms?.nightmare) g.hms.nightmare.used = false;
    if (g.hms) g.hms.stUsed = false;
    // Everybody learns of the reward, so everybody may declare again.
    delete g.hms?.claimed;
    r.infoNight = g.night + 1;
    r.refreshPlayers = g.players.filter((p) => !p.departed).map((p) => p.id);
    r.rewardApplied = true;
    g.log.push({
      id: uuid(),
      text: 'The Rite is complete.',
      at: now,
      public: true,
    });
  }
}
export function riteDeadlines(g: Game) {
  const r = g.rite;
  if (
    g.sandbox ||
    g.phase !== 'night' ||
    !r?.config.enabled ||
    r.status !== 'open' ||
    r.timerless ||
    riteHeld(g)
  )
    return [];
  const times: number[] = [r.lockUntil ?? 0, r.windowEnd ?? 0];
  for (const squad of r.squads) {
    if (
      squad.completeNight ||
      (squad.state.type !== 'board' && squad.state.type !== 'lab') ||
      squad.state.solved
    )
      continue;
    const t = squad.state.turn;
    const deadline = t?.vote?.deadline ?? t?.deadline ?? 0;
    if (r.windowEnd === undefined || deadline <= r.windowEnd)
      times.push(deadline);
  }
  return times;
}
