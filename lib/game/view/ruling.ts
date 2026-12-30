// The end of the day in a viewer's view. Everyone learns that a day has no
// execution. Who would be executed, what an execution asks for first and
// whom it spares are the Storyteller's.
import type {
  Actor,
  Control,
  DeathItem,
  Field,
  Game,
  Player,
} from '../types.ts';
import { nameOf } from '../engine.ts';
import { dayLeader, noExecutionToday, ruledToday } from '../engine/ruling.ts';
import { rulesFor } from '../engine/script.ts';
import { auroraNews } from '../hms/aurora.ts';
import { preventedBy } from '../rules/death.ts';
import { pendingDeath } from '../rules/night.ts';
import {
  polestarShielded,
  waitingClaims,
  WAITING_CLAIM,
} from '../rules/shared.ts';
import { fracturedPlayers, missingNextRoles } from '../rules/curses.ts';
import { isDay, nextRole } from '../rules/identity.ts';
import { dawnWaits, nightWaits, skipsNight } from '../rules/nightfall.ts';
import { fracturedRoles } from '../rules/setup.ts';
import { NOBODY, select, type AddControl } from './fields.ts';

/** What executing one player asks the Storyteller before it happens. */
function executionForm(g: Game, v: Player) {
  const d: DeathItem = {
    id: '',
    player: v.id,
    cause: 'execution',
    ready: true,
    night: false,
  };
  const saved = preventedBy(g, d);
  const fields: Field[] = [];
  const notes: string[] = [];
  const options = g.players
    .slice()
    .sort((a, b) => a.seat - b.seat)
    .map((p) => ({ value: p.id, label: p.name }));
  if (!saved) rulesFor(g).deathFields(g, d, v, options, fields, notes);
  return {
    player: v.id,
    /** Why they live through it, '' when they die. */
    saved,
    /** Who may die in their place, '' when nobody does. */
    guardian: (!saved && rulesFor(g).guardian?.(g, v)?.id) || '',
    fields: fields.filter((f) => f.key !== 'guardian').map(unfilled),
    notes,
  };
}
/** The same field with nothing filled in: every pick is the Storyteller's. A
 * redirect has to be answered too, with somebody or with nobody. */
function unfilled(f: Field): Field {
  if (f.type === 'checkbox') return { ...f, value: false };
  const redirect = f.key === 'fateweaver';
  const asked = f.options?.find((o) => o.value && o.value === f.value);
  return {
    ...f,
    value: '',
    required: f.required || redirect,
    options: [
      ...(redirect ? [{ value: NOBODY, label: 'Nobody' }] : []),
      ...(f.options ?? []).filter((o) => o.value),
    ],
    ...(redirect && asked && { hint: `They asked for ${asked.label}.` }),
  };
}
/** The execution as every viewer may know it, and the ruling as the
 * Storyteller of the table needs it. */
export function rulingFields(g: Game, a: Actor) {
  return {
    // True from the Storyteller's ruling until the next dawn. It says nothing
    // about why: a tie, too few votes and a spared leader all look the same.
    noExecution: noExecutionToday(g),
    // What the Aurora's execution told everyone, for the rest of its day.
    executionNews: auroraNews(g),
    ...(a.host && {
      ruling:
        g.phase === 'dayReview' && !g.director
          ? {
              ruled: ruledToday(g),
              ...dayLeader(g),
              // The leader they let live.
              spared: (noExecutionToday(g) && g.noExecution?.spared) || '',
              executions: ruledToday(g)
                ? []
                : g.players
                    .filter((p) => p.alive && p.id !== polestarShielded(g))
                    .map((p) => executionForm(g, p)),
            }
          : null,
    }),
  };
}
/** Which of their two roles each Fractured player has tonight. */
function nextRoleFields(g: Game): Field[] {
  return fracturedPlayers(g).map((p) =>
    select(
      'fractured_' + p.id,
      `${p.name}’s role tonight (Fractured)`,
      fracturedRoles(p).map((r) => ({ value: r.id, label: r.name })),
      nextRole(p),
      true,
    ),
  );
}
/** Tells the Storyteller by day that nobody plays the coming night. */
export const skipHint = (g: Game) =>
  isDay(g) && skipsNight(g)
    ? [
        `Night ${g.night + 1} will be skipped, so you need not pick anything for it.`,
      ]
    : [];
/** The day review's steps: execute the leader or not, then the night. */
export function rulingControls(g: Game, result: Control[], add: AddControl) {
  if (g.phase !== 'dayReview') return;
  // A supernova, a reap or an Astrophage's day can leave a death to settle.
  const waits = pendingDeath(g) ? 'Resolve the waiting death first.' : '';
  if (ruledToday(g) && skipsNight(g)) {
    add(
      'finishDay',
      `Start day ${g.night + 1}`,
      `Night ${g.night + 1} is skipped, so dawn comes at once.`,
    );
    result.at(-1)!.reason = waits || dawnWaits(g);
    return;
  }
  if (ruledToday(g)) {
    add(
      'finishDay',
      `Start night ${g.night + 1}`,
      missingNextRoles(g) || 'The next night begins.',
      nextRoleFields(g),
    );
    result.at(-1)!.reason = waits || nightWaits(g);
    return;
  }
  const { leader } = dayLeader(g);
  const before = result.length;
  if (leader)
    add(
      'execute',
      `Execute ${nameOf(g, leader)}`,
      'The votes name them. The page asks for every pick their death needs first.',
      [{ key: 'target', label: '', type: 'hidden', value: leader }],
      true,
    );
  add(
    'noExecution',
    'No execution',
    'Nobody dies. The table is told that no one was executed.',
  );
  const reason = waits || (waitingClaims(g).length ? WAITING_CLAIM : '');
  if (reason) for (const c of result.slice(before)) c.reason = reason;
}
