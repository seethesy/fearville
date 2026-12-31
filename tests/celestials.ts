// A Divine Celestials table for unit tests: seats by role list, the phone
// choices and the Storyteller's steps with the form's own defaults. `clock` is
// the table's time; every step moves it on.
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  HMS_ROLES,
  role,
  type Game,
  type Curse,
} from '../lib/game/types.ts';
import { execute, tasks, nightChoiceTask } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { openLastChoice } from '../lib/game/rules/choices.ts';
import { settled } from './night-answer.ts';
import { approveQuestions } from './end-day.ts';
import { startFormer } from './former-roster.ts';
import { tonightPicks } from '../lib/staging/fixtures.ts';

export const host = { id: 'host', host: true };
export let clock = 0;
export const later = () => (clock += 1000);
// Storyteller night actions wait for the night-choice window to close,
// including a choice that opened mid-night on its own timer.
export const after = (g: Game) =>
  (clock =
    Math.max(
      clock,
      g.nightChoiceDeadline ?? 0,
      ...Object.values(g.nightChoiceDeadlines ?? {}),
    ) + 1000);

// Seat order follows the role list. Curses: [seat index, curse]; a Fractured
// player's second role is `fractured`, and each night starts with the dealt
// one unless `prepare` picks the other. Fixtures start with a rules override,
// so a table need not match the standard counts.
const FILLERS = ['polestar', 'insomniac', 'halo', 'quasar', 'comet', 'oracle'];
export function game(
  roles: string[],
  curses: Record<number, Curse> = {},
  fractured = '',
  prepare?: (g: Game) => void,
) {
  clock = 0;
  const g = newGame('HMS', 'Host');
  // Standard seats 5-10 with no Plus-only roles; Plus seats 8-20.
  g.script =
    roles.length > 10 || roles.some((r) => role(r)?.plus)
      ? 'celestialsPlus'
      : 'holyMoonStars';
  g.players = roles.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  // A Plus fixture below 8 gets dead Villagers after the list, so the
  // listed seats keep their numbers and the extras never act.
  for (const extra of FILLERS)
    if (
      g.script === 'celestialsPlus' &&
      g.players.length < 8 &&
      !roles.includes(extra)
    )
      g.players.push({
        ...newPlayer('X' + (g.players.length + 1), g.players.length + 1),
        role: extra,
        shown: extra,
        alive: false,
      });
  for (const [i, k] of Object.entries(curses)) {
    const p = g.players[Number(i)];
    p.curse = k;
    if (k === 'fractured')
      Object.assign(p, { fractured, fracturedNext: p.role });
  }
  const used = g.players.flatMap((p) => [p.role, p.fractured ?? '']);
  g.bluffs =
    g.players.length >= 7
      ? HMS_ROLES.filter((r) => r.team === 'townsfolk' && !used.includes(r.id))
          .slice(0, 3)
          .map((r) => r.id)
      : [];
  prepare?.(g);
  approveQuestions(g, later());
  startFormer(g, () =>
    execute(
      g,
      host,
      { action: 'start', override: true, reason: 'testing' },
      later(),
    ),
  );
  return g;
}
export const P = (g: Game, n: number) => g.players[n - 1];
export const order = (g: Game) =>
  tasks(g).map(
    (t) =>
      t.key.split(':')[0] +
      (t.player && t.player !== 'storyteller'
        ? ':' + g.players.find((p) => p.id === t.player)!.seat
        : t.player
          ? ':ST'
          : ''),
  );
export function choose(g: Game, seat: number, c: Record<string, unknown>) {
  const p = P(g, seat);
  const t = nightChoiceTask(g, p.id);
  assert.ok(t, `seat ${seat} has a night choice`);
  const deadline = view(g, { id: p.id, host: false }, 1, clock).nightChoice
    ?.deadline;
  assert.ok(deadline, `seat ${seat} has an active deadline`);
  return execute(
    g,
    { id: p.id, host: false },
    { action: 'nightChoice', task: t.key, round: t.round, ...c },
    deadline - 1,
  );
}
// Confirms the current task with the form's defaults, as a Storyteller would,
// filling in targets for players who did not choose.
export function resolve(g: Game, c: Record<string, unknown> = {}) {
  openLastChoice(g, after(g));
  const t = tasks(g).find((t) => !t.done)!;
  assert.ok(t, 'a night task remains');
  const choice = g.nightChoices?.[t.key];
  const control = view(g, host, 1, clock).controls.find(
    (x) => x.action === 'night',
  )!;
  const base: Record<string, unknown> = Object.fromEntries(
    control.fields.map((f) => [f.key, f.value ?? '']),
  );
  Object.assign(base, {
    action: 'night',
    task: t.key,
    choiceId: choice?.id ?? '',
    poisonAcknowledged: true,
  });
  const keys = ['target', 'target2', 'target3'].filter((k) => k in base);
  const others = g.players.filter((p) => p.alive && p.id !== t.player);
  if (
    ![
      'gravedigger',
      'priest',
      'necromancer',
      'werewolf',
      'illomen',
      'quasar',
      'comet',
      'medium',
      'wukong',
    ].includes(t.role)
  )
    keys.forEach((k, i) => {
      if (!base[k])
        base[k] = t.role === 'medium' ? g.hms!.nightStartDead[0] : others[i].id;
    });
  return execute(
    g,
    host,
    settled(g, { ...base, ...c, action: 'night' }, clock),
    after(g),
  );
}
// Tasks that would kill or infect are skipped unless a player chose.
const HARMFUL = [
  'miasma',
  'grimreaper',
  'solareclipse',
  'werewolf',
  'nightmare',
];
export function step(g: Game) {
  openLastChoice(g, after(g));
  const t = tasks(g).find((t) => !t.done)!;
  const control = view(g, host, 1, clock).controls.find(
    (x) => x.action === 'night',
  )!;
  // A Fractured player is told their dealt role.
  if (t.role === 'fractured')
    return resolve(g, {
      role: g.players.find((p) => p.id === t.player)!.role,
    });
  if (
    HARMFUL.includes(t.role) &&
    !g.nightChoices?.[t.key] &&
    control.fields.some((f) => f.key === 'target')
  )
    return execute(
      g,
      host,
      { action: 'nightSkip', reason: 'no choice in test' },
      after(g),
    );
  return resolve(g);
}
export function deaths(g: Game, c: Record<string, unknown> = {}) {
  const d = pendingDeath(g)!;
  assert.ok(d, 'a death is pending');
  return execute(
    g,
    host,
    { action: 'resolveDeath', death: d.id, ...c },
    later(),
  );
}
export function finishNight(g: Game) {
  while (tasks(g).some((t) => !t.done)) {
    if (pendingDeath(g)) deaths(g);
    else step(g);
  }
  while (pendingDeath(g)) deaths(g);
  execute(g, host, { action: 'dawn' }, after(g));
}
export function toNight(g: Game, execution?: number) {
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  if (execution) {
    execute(
      g,
      host,
      {
        action: 'execute',
        target: P(g, execution).id,
        override: true,
        reason: 'testing',
      },
      later(),
    );
    while (pendingDeath(g)) deaths(g);
  }
  approveQuestions(g, later());
  execute(
    g,
    host,
    {
      action: 'finishDay',
      ...tonightPicks(g),
      override: true,
      reason: 'testing',
      ruling: 'continue',
    },
    later(),
  );
  assert.equal(g.phase, 'night');
}
export const lastMessage = (g: Game, seat: number) =>
  g.messages.filter((m) => m.to === P(g, seat).id).at(-1)?.text ?? '';
export function dayExecute(
  g: Game,
  seat: number,
  c: Record<string, unknown> = {},
) {
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    g,
    host,
    {
      action: 'execute',
      target: P(g, seat).id,
      override: true,
      reason: 'testing',
    },
    later(),
  );
  while (pendingDeath(g)) deaths(g, c);
  execute(
    g,
    host,
    { action: 'finishDay', override: true, reason: 'testing' },
    later(),
  );
}
// Confirms the tasks before this role’s with their defaults.
export const upTo = (g: Game, r: string) => {
  while (tasks(g).find((t) => !t.done)!.role !== r) step(g);
};
