import { rulesFor } from './script.ts';
import { snapshot, setPhase } from './phase.ts';
import { skipNight } from './skip-night.ts';
export { snapshot, setPhase, UNSAVED } from './phase.ts';
import {
  role,
  uuid,
  phaseName,
  type Game,
  type MessageCard,
  type Player,
  type SetupCheck,
} from '../types.ts';
import { hmsTasks } from '../rules/tasks.ts';
import {
  type ChoiceSpec,
  choiceTasks,
  choiceSpec,
  choiceWindow,
  nightChoiceDeadlineFor,
  wakeAtDeadline,
} from '../rules/choices.ts';
import { giveNextRole } from '../rules/curses.ts';
import { heldInPause } from '../rules/choice-clock.ts';
import { hmsSetupChecks } from '../rules/start.ts';
import { hmsBeginNight } from '../rules/night.ts';
import { hmsWinHints } from '../rules/dawn.ts';
import { skipsNight } from '../rules/nightfall.ts';
import { CHARGED } from '../rules/identity.ts';
import { loseTarget } from '../rules/target.ts';
import {
  beginRiteNight,
  tickRite,
  riteDeadlines,
  riteSetupIssues,
} from '../../rite/engine.ts';
import { unseatedText } from '../seat-order.ts';
import { log, nameOf, runsItself, tell } from './shared.ts';
import {
  messageCard,
  playersPart,
  roleAnswer,
  seated,
  words,
} from '../message-card.ts';
import { finishVotingIfReady, tally } from './voting.ts';
import { onlineDeadlines, tickOnline } from '../online.ts';
// The Guardian Angel only ever learns their ward's role, never who it is.
function chargeReminder(r: string, target: Player): Reminder {
  if (r === 'guardianangel')
    return {
      text: `Your ward remains the ${role(target.role)?.name ?? target.role}.`,
      card: messageCard('Your ward', [
        roleAnswer(target.role, 'Your ward remains the'),
      ]),
    };
  const charge = r === 'executioner' ? 'target' : 'ward';
  return {
    text: `Your ${charge} remains ${target.name}.`,
    card: messageCard(`Your ${charge}`, [
      playersPart([target], `Your ${charge} remains`),
    ]),
  };
}
type Reminder = { text: string; card: MessageCard };
/** The Star-crossed hears again what they were told, true or not. */
function loverReminder(g: Game, p: Player): Reminder | null {
  const said = g.startTold?.[p.id]?.find((t) => t.task.startsWith(p.role));
  if (!said || g.hms?.loversHeard?.[p.id]) return null;
  return {
    text: said.text,
    card: messageCard('Your lover', [words(said.text)]),
  };
}
function constellationReminder(g: Game): Reminder {
  const { members, linked } = g.hms!.constellation!;
  const link = `Its link ${linked ? 'is active' : 'remains broken'}.`;
  return {
    text: `Your Constellation remains ${members.map((id) => nameOf(g, id)).join(', ')}. ${link}`,
    card: messageCard('Your Constellation', [
      playersPart(
        members.flatMap((id) => seated(g, id)),
        'Your Constellation remains',
      ),
      words(link),
    ]),
  };
}
/** The coming night begins, or passes at once when it is skipped. */
export function beginNight(g: Game, at: number) {
  const skipped = skipsNight(g);
  g.night++;
  g.nightChoices = {};
  g.nightResults = {};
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
  if (skipped) return skipNight(g, at);
  setPhase(g, 'night', at);
  g.nightChoiceDeadline = g.sandbox
    ? Number.MAX_SAFE_INTEGER
    : at + (g.timers.nightChoice ?? 60) * 1000;
  hmsBeginNight(g, at);
  // A Fractured player learns tonight's role with everybody else's nightfall,
  // so its choice opens beside theirs.
  for (const p of g.players) if (p.alive && !p.departed) giveNextRole(g, p, at);
  g.nightChoiceTasks = choiceTasks(g);
  beginRiteNight(g, at);
  if (g.rite?.infoNight === g.night) {
    for (const p of g.players.filter((p) => p.alive && !p.departed)) {
      const target = g.players.find((q) => q.id === p.charge);
      const reminder =
        target && CHARGED.includes(p.role)
          ? p.role === 'starcrossed'
            ? loverReminder(g, p)
            : chargeReminder(p.role, target)
          : g.hms?.constellation?.owner === p.id
            ? constellationReminder(g)
            : null;
      if (reminder) tell(g, p.id, reminder.text, reminder.card, at);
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
/** The players a choice is made from, and any named beside the visit. */
function asksFor(g: Game, { count, min, guesses, ...spec }: ChoiceSpec) {
  const here = g.players.filter((p) => !p.departed);
  return {
    count,
    min,
    guesses,
    guessRoles: spec.guessRoles,
    also: spec.also && {
      label: spec.also.label,
      players: here.filter((p) => spec.also!.eligible(p)).map((p) => p.id),
    },
    options: here
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({
        id: p.id,
        name: p.name,
        seat: p.seat,
        eligible: spec.eligible(p),
      })),
  };
}
export function nightChoiceTask(g: Game, player?: string) {
  if (g.phase !== 'night') return null;

  if (!player) return null;
  const task = (g.nightChoiceTasks ?? []).find(
    (t) => t.player === player && !g.done.includes(t.key) && choiceSpec(g, t),
  );
  if (!task) return null;
  const spec = choiceSpec(g, task)!;
  const round = g.nightChoiceRound ?? `${g.gameStartedAt ?? 0}:${g.night}`;
  const opened = g.automatic?.plus && g.nightChoiceDeadlines?.[task.key];
  return {
    ...task,
    // A renewed window is its own round: a reply to an earlier one, or to
    // the ordinary window, no longer fits.
    round:
      choiceWindow(g, task.key)?.id ?? (opened ? round + ':' + opened : round),
    ...asksFor(g, spec),
    text: spec.text,
    members: spec.members,
    optional: spec.optional,
    label: spec.label,
    flag: spec.flag,
    pick: spec.pick,
    once: spec.once,
    barred: spec.barred,
    visitors: spec.visitors,
    uses: spec.uses?.map(({ spec: own, ...use }) => ({
      ...use,
      asks: own && asksFor(g, own),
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
  return rulesFor(g).winner(g);
}
export function death(g: Game, p: Player, at: number, reason: string) {
  if (!p.alive) return;
  p.alive = false;
  p.nightDeath = g.phase === 'night' ? g.night : 0;
  if (g.phase !== 'night') p.publicAlive = false;
  log(g, `${p.name} died (${reason}).`, at, g.phase !== 'night');
  loseTarget(g, p.id);
}
/**
 * What a day phase does when its time is up at a table the server runs: `at`
 * is when it ran out, and `now` when that is carried out, which can be later.
 */
function runOut(g: Game, at: number, now: number) {
  switch (g.phase) {
    case 'discovery':
      rulesFor(g).endDiscovery?.(g, at);
      setPhase(g, 'discussion', at);
      break;
    case 'discussion':
      setPhase(g, 'nomination', at);
      break;
    case 'nomination':
      // A late alarm still owes the table the full review.
      setPhase(g, 'dayReview', rulesFor(g).reviewSeconds?.(g) ? now : at);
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
export function tick(g: Game, now: number) {
  const riteChanged = tickRite(g, now);
  if (g.sandbox) return riteChanged;
  const woke = wakeAtDeadline(g, now);
  let changed =
    g.deadline !== null && g.deadline > now && finishVotingIfReady(g, now);
  for (let n = 0; n < 8 && runsItself(g); n++) {
    const at = g.deadline;
    if (at === null || at > now) break;
    snapshot(g, `${phaseName[g.phase]} timer ended`, at);
    changed = true;
    runOut(g, at, now);
  }
  const onlineChanged = tickOnline(g, now);
  return changed || woke || riteChanged || onlineChanged;
}
export function nextDeadline(g: Game, after = 0): number | null {
  if (g.sandbox || g.phase === 'lobby' || g.phase === 'ended') return null;
  const times = [...riteDeadlines(g), ...onlineDeadlines(g)];
  // A phase that waits for the Storyteller needs no wake: nothing changes at
  // 0:00, and its passed deadline must not wake the table again and again.
  if (runsItself(g)) times.push(g.deadline ?? 0);
  if (g.phase === 'night') {
    if (!heldInPause(g, g.nightChoiceDeadline ?? 0))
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
