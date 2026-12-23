import {
  role,
  uuid,
  phaseName,
  type Game,
  type Player,
  type Phase,
  type SetupCheck,
} from '../types.ts';
import {
  hmsTasks,
  choiceTasks,
  choiceSpec,
  choiceWindow,
  nightChoiceDeadlineFor,
  hmsSetupChecks,
  hmsBeginNight,
  hmsWinHints,
} from '../hms.ts';
import { isHof, hofFinish, CHARGED } from '../hof.ts';
import {
  beginRiteNight,
  tickRite,
  riteDeadlines,
  riteSetupIssues,
} from '../../rite/engine.ts';
import { unseatedText } from '../seat-order.ts';
import { log, nameOf } from './shared.ts';
import { finishVotingIfReady, tally } from './voting.ts';
import { onlineDeadlines, tickOnline } from '../online.ts';
/**
 * The fields a snapshot leaves out, so a restore leaves them as they are:
 * the running record of the table, what players wrote for themselves,
 * finished games, and who is in which conversation.
 */
export const UNSAVED: ReadonlySet<string> = new Set<keyof Game>([
  'history',
  'messages',
  'log',
  'notebooks',
  'recaps',
  'online',
]);
export function snapshot(g: Game, text: string, at: number) {
  // Automatic play has no rewind, so it keeps no snapshots.
  if (g.director) return;
  const state = Object.fromEntries(
    Object.entries(g).filter(([key]) => !UNSAVED.has(key)),
  );
  g.history.push({ id: uuid(), text, at, before: JSON.stringify(state) });
}
export function setPhase(g: Game, phase: Phase, at: number, seconds?: number) {
  if (g.phase === 'ended' && phase !== 'ended') {
    delete g.gameEndedAt;
    delete g.mvpVotes;
    delete g.storyNotes;
  }
  g.phase = phase;
  if (phase === 'ended') {
    g.gameEndedAt ??= at;
    g.players.forEach((p) => (p.publicAlive = p.alive));
    if (isHof(g)) hofFinish(g, at);
  }
  g.remaining = g.sandbox ? 0 : (seconds ?? g.timers[phase] ?? 0);
  g.deadline = g.sandbox ? null : g.remaining ? at + g.remaining * 1000 : null;
  log(g, phaseName[phase] + (g.day ? ' · Day ' + g.day : ''), at, true);
}
// The Guardian Angel only ever learns their ward's role, never who it is.
const chargeReminder = (r: string, target: Player) =>
  r === 'guardianangel'
    ? `Your ward remains the ${role(target.role)?.name ?? target.role}.`
    : `Your ${r === 'executioner' ? 'execution target' : 'ward'} remains ${target.name}.`;
export function beginNight(g: Game, at: number) {
  g.night++;
  g.nightChoices = {};
  g.nightChoiceDeadlines = {};
  g.nightIntroductions = {};
  g.nightChoiceRound = uuid();
  g.done = [];
  g.deferredNightTasks = [];
  g.active = null;
  g.players.forEach((p) => {
    p.poisoned = false;
    p.protected = false;
    p.master = '';
  });
  setPhase(g, 'night', at);
  g.nightChoiceDeadline = g.sandbox
    ? Number.MAX_SAFE_INTEGER
    : at + (g.timers.nightChoice ?? 60) * 1000;
  hmsBeginNight(g);
  g.nightChoiceTasks = choiceTasks(g);
  beginRiteNight(g, at);
  if (g.rite?.infoNight === g.night) {
    for (const p of g.players.filter((p) => p.alive && !p.departed)) {
      const target = g.players.find((q) => q.id === p.charge);
      const text =
        target && CHARGED.includes(p.role)
          ? chargeReminder(p.role, target)
          : g.hms?.constellation?.owner === p.id
            ? `Your Constellation remains ${g.hms.constellation.members.map((id) => nameOf(g, id)).join(', ')}. Its link ${g.hms.constellation.linked ? 'is active' : 'remains broken'}.`
            : '';
      if (text)
        g.messages.push({
          id: uuid(),
          from: 'host',
          to: p.id,
          text,
          at,
          kind: 'info',
        });
    }
  }
}
export function tasks(g: Game) {
  const defer = <T extends { key: string; done: boolean }>(items: T[]) => {
    const later = new Set(g.deferredNightTasks ?? []);
    return items.sort(
      (a, b) => Number(later.has(a.key)) - Number(later.has(b.key)),
    );
  };
  return defer(hmsTasks(g));
}
export function nightChoiceTask(g: Game, player?: string) {
  if (g.phase !== 'night') return null;

  if (!player) return null;
  const task = (g.nightChoiceTasks ?? []).find(
    (t) => t.player === player && !g.done.includes(t.key) && choiceSpec(g, t),
  );
  if (!task) return null;
  const spec = choiceSpec(g, task)!;
  return {
    ...task,
    // A renewed window is its own round: a reply to an earlier one, or to
    // the ordinary window, no longer fits.
    round:
      choiceWindow(g, task.key)?.id ??
      g.nightChoiceRound ??
      `${g.gameStartedAt ?? 0}:${g.night}`,
    count: spec.count,
    min: spec.min,
    text: spec.text,
    guesses: spec.guesses,
    members: spec.members,
    optional: spec.optional,
    label: spec.label,
    flag: spec.flag,
    pick: spec.pick,
    options: g.players
      .filter((p) => !p.departed)
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({
        id: p.id,
        name: p.name,
        seat: p.seat,
        eligible: spec.eligible(p),
      })),
  };
}
/**
 * Every unmet setup requirement with the setup step that fixes it: players
 * without a seat and roles on seats (seats), the role set (roles), curses,
 * masks and targets (setup), and the Night Rite's vigils (rite).
 */
export function setupChecks(g: Game): SetupCheck[] {
  const unseated = unseatedText(g.players);
  return [
    ...(unseated ? [{ step: 'seats' as const, text: unseated }] : []),
    ...hmsSetupChecks(g),
    ...riteSetupIssues(g).map((text) => ({ step: 'rite' as const, text })),
  ];
}
export function setupIssues(g: Game) {
  return setupChecks(g).map((c) => c.text);
}
export function winHints(g: Game) {
  return hmsWinHints(g);
}
export function automaticWinner(g: Game) {
  const alive = g.players.filter((p) => p.alive);
  if (!alive.some((p) => role(p.role)?.team === 'demon')) return 'Good';
  return alive.length <= 2 ? 'Evil' : '';
}
export function death(g: Game, p: Player, at: number, reason: string) {
  if (!p.alive) return;
  p.alive = false;
  p.nightDeath = g.phase === 'night' ? g.night : 0;
  if (g.phase !== 'night') p.publicAlive = false;
  log(g, `${p.name} died (${reason}).`, at, g.phase !== 'night');
}
export function tick(g: Game, now: number) {
  const riteChanged = tickRite(g, now);
  if (g.sandbox) return riteChanged;
  let changed =
    g.deadline !== null && g.deadline > now && finishVotingIfReady(g, now);
  for (let n = 0; n < 8 && g.deadline !== null && g.deadline <= now; n++) {
    const at = g.deadline;
    snapshot(g, `${phaseName[g.phase]} timer ended`, at);
    changed = true;
    switch (g.phase) {
      case 'discovery':
        setPhase(g, 'discussion', at);
        break;
      case 'discussion':
        setPhase(g, 'nomination', at);
        break;
      case 'nomination':
        setPhase(g, 'dayReview', at);
        break;
      case 'defense':
        setPhase(g, 'voting', at);
        break;
      case 'voting':
        tally(g, at);
        break;
      default:
        g.deadline = null;
    }
  }
  const onlineChanged = tickOnline(g, now);
  return changed || riteChanged || onlineChanged;
}
export function nextDeadline(g: Game, after = 0): number | null {
  if (g.sandbox || g.phase === 'lobby' || g.phase === 'ended') return null;
  const times = [g.deadline ?? 0, ...riteDeadlines(g), ...onlineDeadlines(g)];
  if (g.phase === 'night') {
    times.push(g.nightChoiceDeadline ?? 0);
    for (const task of g.nightChoiceTasks ?? [])
      if (!task.done && !g.nightChoices?.[task.key])
        times.push(nightChoiceDeadlineFor(g, task));
  }
  const future = times.filter(
    (time) =>
      Number.isFinite(time) && time > after && time < Number.MAX_SAFE_INTEGER,
  );
  return future.length ? Math.min(...future) : null;
}
