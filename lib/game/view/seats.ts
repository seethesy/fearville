import { rulesFor } from '../engine/script.ts';
import {
  CURSES,
  scriptRoles,
  role,
  curseDef,
  phaseName,
  type Game,
  type Actor,
  type Option,
  type Player,
  type Field,
} from '../types.ts';
import { formatTimer } from '../timer-format.ts';
import { withVerdict } from '../eligibility.ts';
import { eclipsedToday } from '../hms/solar-eclipse.ts';
import { wukongNotes } from '../hms/wukong.ts';
import { maxLives, marksOf } from '../rules/shared.ts';
import { chargeKind } from '../rules/charges.ts';
import { sinfulByBlackHole } from '../rules/identity.ts';
import { chargeVerdict } from '../rules/picks.ts';
import { travelerKey } from '../engine/ending.ts';
import { winnerOf } from '../../social/derive.ts';

import { LIVE_FEED_LIMIT } from '../feed.ts';
import {
  type AddControl,
  select,
  input,
  optional,
  check,
  num,
} from './fields.ts';
/** One state the Storyteller tracks for a seat; `curse` marks a curse. */
export type SeatStatus = { label: string; curse?: true };
/**
 * Every state the Storyteller tracks for a player, for the in-play Seats
 * tab: the curse first, then fear, protection, the other script states, the
 * ability, setup picks that name them, their dead vote and today's
 * nominations. Storyteller view only.
 */
export function seatStatuses(g: Game, p: Player): SeatStatus[] {
  const name = (id: string) => g.players.find((q) => q.id === id)?.name ?? id;
  const out: SeatStatus[] = [];
  if (p.curse)
    out.push({
      label:
        `${curseDef(p.curse)?.name ?? p.curse} curse` +
        (p.curse === 'fractured' && p.fractured
          ? ` · also ${role(p.fractured)?.name ?? p.fractured}`
          : ''),
      curse: true,
    });
  const add = (on: unknown, label: string) => {
    if (on) out.push({ label });
  };
  if (sinfulByBlackHole(g, p))
    out.push({ label: 'Sinful (Black Hole)', curse: true });
  // Divine Celestials keeps its fear in the poisoned flag.
  add(p.feared || p.poisoned, 'Feared');
  add(p.protected, 'Protected');
  add(p.drunk && p.role !== 'drunk' && p.curse !== 'drunk', 'Drunk');
  add(p.marked, g.hms?.freeMarks?.includes(p.id) ? 'Marked (free)' : 'Marked');
  for (const w of g.players)
    if (w.role === 'wukong' && marksOf(g, w).some((m) => m.player.id === p.id))
      add(true, `Wukong’s mark (${w.name})`);
  // By day only: at night the death can still come from elsewhere.
  add(eclipsedToday(g).includes(p), 'Dies in Discovery');
  add(g.hms?.nightmare?.bound === p.id, 'Haunted');
  if (p.extraLife)
    add(true, p.extraLife === 1 ? 'Extra life' : `${p.extraLife} extra lives`);
  for (const note of wukongNotes(g, p)) add(true, note);
  add(p.used, 'Ability used');
  add(
    p.charge,
    `${{ target: 'Target', ward: 'Ward', lover: 'Lover' }[chargeKind(p.role)]}: ${name(p.charge ?? '')}`,
  );
  add(
    rulesFor(g).hiddenRoles && p.acts,
    `Acts as ${role(p.acts ?? '')?.name ?? p.acts}`,
  );
  add(
    g.redHerring && g.redHerring === p.id,
    rulesFor(g).detective ? 'Sinful Villager' : 'Red herring',
  );
  if (!p.alive) add(true, p.ghost ? 'Dead vote available' : 'Dead vote spent');
  add(g.nominees.includes(p.id), 'Nominated today');
  add(g.nominators.includes(p.id), 'Nomination used');
  add(p.departed, 'Left the table');
  return out;
}
/** What a player last declared to the whole table. Storyteller view only. */
export function declaredBy(g: Game, p: Player) {
  const made = g.hms?.declared?.[p.id];
  if (!made) return null;
  return {
    day: made.day,
    what: made.what,
    target: g.players.find((q) => q.id === made.target)?.name ?? null,
  };
}
/** Roles for a seat's "Assign character" picker, with whose each one is. */
export function seatRoleOptions(
  g: Game,
  SR: ReturnType<typeof scriptRoles>,
  p: Player,
): Option[] {
  return SR.map((r) => {
    const holder = g.players.find((q) => q.id !== p.id && q.role === r.id);
    return {
      value: r.id,
      label: r.name,
      ...(holder
        ? {
            reason: p.role
              ? `In play: ${holder.name}. Choosing it swaps ${p.name}’s and ${holder.name}’s characters.`
              : `In play: ${holder.name}. Choosing it moves it here and leaves ${holder.name} without a character.`,
          }
        : {}),
    };
  });
}
/** Whom a seat's target or ward may be: a rule no override lifts bars them. */
function chargeOptions(g: Game, p: Player, ps: Option[]): Option[] {
  const others = ps.filter((o) => o.value !== p.id);
  if (p.role !== 'executioner') return others;
  return others.map((o) => {
    const verdict = chargeVerdict(
      p,
      g.players.find((q) => q.id === o.value)!,
    );
    return withVerdict(o, verdict?.soft ? null : verdict);
  });
}
export function hostSeatControls(
  g: Game,
  a: Actor,
  SR: ReturnType<typeof scriptRoles>,
  ps: Option[],
  roleOptions: Option[],
  add: AddControl,
) {
  if (a.host) {
    // The Seats tab's "Assign character" picker. Only this script's
    // roles are offered; a role in play stays choosable and says whose it is,
    // because assigning it swaps the two characters (assignRole).
    if (g.phase === 'lobby')
      for (const p of g.players.slice().sort((a, b) => a.seat - b.seat))
        add(
          'assignRole',
          `Assign character to ${p.name}`,
          'Choose this seat’s character. A character already in play swaps with it.',
          [
            { key: 'player', label: '', type: 'hidden', value: p.id },
            select(
              'role',
              'Assign character',
              seatRoleOptions(g, SR, p),
              p.role,
            ),
          ],
        );
    for (const p of g.players.slice().sort((a, b) => a.seat - b.seat))
      add(
        'edit',
        `Edit seat ${p.seat} · ${p.name}`,
        'Change characters and correct status. Actual roles and reminders are private.',
        [
          select('player', 'Player', [{ value: p.id, label: p.name }], p.id),
          input('name', 'Seat name', p.name),
          select(
            'role',
            'Actual character',
            // Keep a retired character (saved tables) selectable.
            roleOptions.some((o) => o.value === p.role) || !role(p.role)
              ? roleOptions
              : [
                  ...roleOptions,
                  { value: p.role, label: `${role(p.role)!.name} (retired)` },
                ],
            p.role,
          ),
          select(
            'shown',
            'Shown Villager (Drunk only)',
            optional.concat(
              SR.filter((r) => r.team === 'townsfolk').map((r) => ({
                value: r.id,
                label: r.name,
              })),
            ),
            p.shown === p.role ? '' : p.shown,
          ),
          // Curses are placed in the Seats step before the first night.
          ...(g.phase === 'lobby'
            ? []
            : [
                select(
                  'curse',
                  'Curse',
                  optional.concat(
                    CURSES.map((k) => ({ value: k.id, label: k.name })),
                  ),
                  p.curse ?? '',
                ),
                select(
                  'fractured',
                  'Second role (Fractured only)',
                  optional.concat(
                    SR.filter((r) => r.team === 'townsfolk').map((r) => ({
                      value: r.id,
                      label: r.name,
                    })),
                  ),
                  p.fractured ?? '',
                ),
              ]),
          ...(rulesFor(g).detective
            ? [
                check('feared', 'Feared tonight', !!p.feared),
                select(
                  'charge',
                  'Executioner’s target or Guardian’s ward',
                  optional.concat(chargeOptions(g, p, ps)),
                  p.charge ?? '',
                ),
              ]
            : []),
          ...(rulesFor(g).hiddenRoles
            ? [
                select(
                  'acts',
                  'Hidden Villager (Lost Soul only)',
                  optional.concat(
                    SR.filter((r) => r.team === 'townsfolk').map((r) => ({
                      value: r.id,
                      label: r.name,
                    })),
                  ),
                  p.acts ?? '',
                ),
                check(
                  'drunk',
                  'Drunk for the rest of the game (set automatically at start)',
                  !!p.drunk,
                ),
                check('marked', 'Marked by the Shinigami', !!p.marked),
                num(
                  'extraLife',
                  'Extra lives',
                  p.extraLife ?? 0,
                  0,
                  maxLives(p),
                ),
              ]
            : []),
          check('alive', 'Alive', p.alive),
          check('ghost', 'Dead vote available', p.ghost),
          // Divine Celestials keeps its fear in the poisoned flag.
          ...(rulesFor(g).poisonedFear
            ? [check('poisoned', 'Feared', p.poisoned)]
            : []),
          check('protected', 'Protected', p.protected),
          check('used', 'Once-per-game ability used', p.used),
          input('notes', 'Private reminders', p.notes, 'textarea'),
        ],
      );
    add(
      'configure',
      g.sandbox ? 'Script setup' : 'Timers & script setup',
      g.sandbox
        ? 'Set Horror masks and other script reminders. Timers are disabled in Sandbox.'
        : 'Timers are min:sec (for example 2:30), or plain seconds. New values apply when the next phase begins.',
      [
        ...(g.sandbox
          ? []
          : Object.entries({ nightChoice: 60, ...g.timers }).map(
              ([key, value]): Field => ({
                ...input(
                  key,
                  key === 'nightChoice'
                    ? 'Night choices'
                    : key[0].toUpperCase() + key.slice(1),
                  formatTimer(value),
                ),
                required: true,
              }),
            )),
        ...['bluff1', 'bluff2', 'bluff3'].map((key, i) =>
          select(
            key,
            `Horror mask ${i + 1}`,
            optional.concat(
              SR.filter(
                (r) =>
                  ['townsfolk', 'outsider'].includes(r.team) &&
                  !g.players.some(
                    (p) =>
                      p.role === r.id ||
                      (p.role === 'drunk' && p.shown === r.id),
                  ),
              ).map((r) => ({ value: r.id, label: r.name })),
            ),
            g.bluffs[i] || '',
          ),
        ),
        ...(rulesFor(g).hiddenRoles
          ? []
          : [
              select(
                'redHerring',
                rulesFor(g).detective
                  ? 'Detective’s Sinful Villager (an uncursed Villager)'
                  : 'Fortune Teller red herring',
                optional.concat(
                  ps.filter((o) =>
                    g.players.some(
                      (p) =>
                        p.id === o.value &&
                        (rulesFor(g).detective
                          ? ['townsfolk']
                          : ['townsfolk', 'outsider']
                        ).includes(role(p.role)?.team ?? ''),
                    ),
                  ),
                ),
                g.redHerring,
              ),
            ]),
      ],
    );
    if (g.history.length) {
      add(
        'undo',
        'Undo last decision',
        'Messages stay, and a running timer pauses.',
        [
          {
            key: 'history',
            label: '',
            type: 'hidden',
            value: g.history.at(-1)!.id,
          },
        ],
        true,
      );
      add(
        'rewind',
        'Decision history',
        'Revert that decision and all later game changes. Information already read cannot be unseen.',
        [
          select(
            'history',
            'Restore state before',
            g.history
              .slice(-LIVE_FEED_LIMIT)
              .reverse()
              .map((h) => ({
                value: h.id,
                label:
                  new Date(h.at).toISOString().slice(11, 19) + ' · ' + h.text,
                at: h.at,
              })),
            g.history.at(-1)!.id,
          ),
        ],
        true,
      );
    }
    if (g.phase !== 'lobby') {
      add(
        'overridePhase',
        'Advance phase',
        'Move the game to another phase by hand. Day counters and finished tasks stay; to restore an earlier round, use Decision history.',
        [
          select(
            'phase',
            'Phase',
            ['night', 'discovery', 'discussion', 'nomination', 'dayReview'].map(
              (p) => ({
                value: p,
                label: phaseName[p as keyof typeof phaseName],
              }),
            ),
            'night',
          ),
        ],
        true,
      );
      endControl(g, add);
    }
  }
}

/**
 * Announces the winners, or corrects them once the game has ended. No side is
 * filled in while the game runs. The Jester in play is a third choice, and
 * wins alone. Each other Traveler has a yes or no of their own, at first what
 * the rules say.
 */
function endControl(g: Game, add: AddControl) {
  const ended = g.phase === 'ended';
  const side = winnerOf(g.winner);
  if (ended && !side) return;
  add(
    'end',
    ended ? 'Correct the winner' : 'Announce winners',
    ended
      ? 'The result changes for every player, with what it earned them. MVP votes stay.'
      : 'This ends the game for every player.',
    [
      select(
        'winner',
        'Winning team',
        [
          { value: 'good', label: 'Good' },
          { value: 'evil', label: 'Evil' },
          ...(rulesFor(g).jester?.(g)
            ? [{ value: 'jester', label: 'Jester' }]
            : []),
        ],
        (ended && side) || '',
        true,
      ),
      ...(rulesFor(g).travelerGoals?.(g) ?? [])
        .filter((t) => !t.alone)
        .map((t) =>
          check(
            travelerKey(t.id),
            `${t.name} (${t.role}) also wins`,
            // After a Jester's win: who would win beside a team.
            ended && side !== 'jester'
              ? !!g.hms?.travelerWins?.includes(t.id)
              : t.won,
          ),
        ),
    ],
    true,
  );
}
