import { rulesFor } from '../engine/script.ts';
import {
  role,
  scriptRoles,
  fitsTable,
  SCRIPTS,
  setupCounts,
  cursedCount,
  CURSES,
  TEAM_ORDER,
  TEAM_NAMES,
  playerRange,
  dayStep,
  type Game,
  type Player,
  type Actor,
  type Field,
  type Control,
  type Option,
} from '../types.ts';
import { tasks, setupIssues, winHints, candidate, nameOf } from '../engine.ts';
import { pendingDeath, choiceSpec, ST, type Task } from '../hms.ts';
import { hmsNightFields, deathControl } from '../hms-view.ts';
import { bluffsNeeded } from '../rules/setup.ts';
import { resultLine, sentLine } from './night-lines.ts';
import { CHARGED, detectiveInPlay } from '../rules/identity.ts';
import { withVerdict } from '../eligibility.ts';
import {
  curseVerdict,
  sinfulVerdict,
  chargeVerdict,
  fracturedRoleVerdict,
  pickConflict,
} from '../rules/picks.ts';
import {
  type AddControl,
  input,
  select,
  num,
  overrideFields,
  optional as none,
} from './fields.ts';

// The seated players a night task is about, in seat order: the player who
// acts, the Haunts or the Horror an introduction wakes, the Plague's target,
// or the players whose night deaths wait to be resolved.
export function taskConcerns(g: Game, t: Task): string[] {
  const seated = g.players
    .filter((p) => !p.departed)
    .sort((a, b) => a.seat - b.seat);
  const ids = (keep: (p: Player) => boolean) =>
    seated.filter(keep).map((p) => p.id);
  const team = (p: Player) => role(p.role)?.team;
  if (t.player && t.player !== ST) return ids((p) => p.id === t.player);
  if (t.key === 'minioninfo') return ids((p) => team(p) === 'minion');
  if (t.key === 'demoninfo') return ids((p) => team(p) === 'demon');
  if (t.key === 'plague') return ids((p) => p.id === g.hms?.infected?.target);
  if (t.key === 'deaths')
    return ids((p) =>
      (g.hms?.deathQueue ?? []).some((d) => d.night && d.player === p.id),
    );
  return [];
}

// Tonight's tasks for the Storyteller's night order. Each names the players
// it concerns, whether its player is asked for a night choice, what they have
// chosen, what a finished one came to and whether it was put off.
export function nightOrder(g: Game) {
  return tasks(g).map((t) => ({
    ...t,
    result: t.done ? resultLine(g, t.key) : undefined,
    sent: t.done ? undefined : sentLine(g, t),
    later: (!t.done && g.deferredNightTasks?.includes(t.key)) || undefined,
    concerns: taskConcerns(g, t),
    asksChoice:
      !t.done &&
      (g.nightChoiceTasks ?? []).some((c) => c.key === t.key) &&
      !!choiceSpec(g, t),
  }));
}

export function hostPhaseControls(
  g: Game,
  a: Actor,
  SR: ReturnType<typeof scriptRoles>,
  ps: Option[],
  result: Control[],
  add: AddControl,
) {
  if (a.host) {
    if (g.phase === 'lobby') {
      if (g.sandbox) {
        add(
          'addDummy',
          'Add dummy player',
          'Add a simulated seat that you can control by switching point of view.',
          [
            input(
              'name',
              'Dummy player name',
              `Player ${g.players.length + 1}`,
            ),
          ],
        );
        for (const player of g.players.filter((p) => p.dummy))
          add(
            'removeDummy',
            `Remove ${player.name}`,
            'Remove this dummy seat from the Sandbox.',
            [
              select(
                'player',
                'Dummy player',
                [{ value: player.id, label: player.name }],
                player.id,
                true,
              ),
            ],
            true,
          );
      }
      // The Lobby tab's players list moves seats with taps, drag or arrow
      // keys; this control carries the command and its phase.
      if (g.players.length)
        add(
          'moveSeat',
          'Move a player',
          'Move a player to another seat. The others shift so the seats stay in order.',
          [
            select('player', 'Player', ps, ps[0]?.value, true),
            num(
              'seat',
              'Seat',
              1,
              1,
              // A waiting player can also take the seat after the last.
              Math.max(
                1,
                g.players.filter((p) => p.seat > 0).length +
                  (g.players.some((p) => !(p.seat > 0)) ? 1 : 0),
              ),
            ),
          ],
        );
      add(
        'setScript',
        'Change role script',
        'Choose the script before starting. Horrors of Fearville seats 5–10 players, Horrors of Fearville Plus 8–20 (all of Standard plus Plus-only roles) Divine Celestials 5–10 and Divine Celestials Plus 8–20 (all of Standard plus Plus-only roles; Divine Celestials replaces Holy Moon and Stars). Assigned characters must come from the selected script.',
        [
          select(
            'script',
            'Role script',
            Object.entries(SCRIPTS).map(([value, label]) => ({
              value,
              label: `${label} (${playerRange(value)})`,
            })),
            g.script ?? 'horrors',
            true,
          ),
        ],
      );
      const distribution = setupCounts(g);
      if (distribution) {
        add(
          'setRoleDistribution',
          'Change role distribution',
          'Set the number of characters in each group. The totals are shown to every player. Counts must add up to the number of players.',
          TEAM_ORDER.filter((team) => SR.some((r) => r.team === team)).flatMap(
            (team) => [
              num(
                team,
                TEAM_NAMES[team],
                distribution[team],
                0,
                g.players.length,
              ),
              // Cursed Villagers are a sub-count (every script).
              ...(team === 'townsfolk'
                ? [
                    num(
                      'cursed',
                      'of which Cursed',
                      cursedCount(g),
                      0,
                      CURSES.length,
                    ),
                  ]
                : []),
            ],
          ),
        );
        if (g.roleDistribution)
          add(
            'resetRoleDistribution',
            'Use standard distribution',
            'Restore the standard role counts for this script and player count.',
          );
      }
    }
    if (g.phase === 'lobby') {
      const outOfPlayGood = SR.filter(
        (r) =>
          ['townsfolk', 'outsider'].includes(r.team) &&
          fitsTable(r, g.players.length) &&
          !g.players.some((p) => p.role === r.id),
      ).map((r) => ({ value: r.id, label: r.name }));
      const setupFields: Field[] = [
        { key: 'confirmSetup', label: '', type: 'hidden', value: true },
      ];
      // Fools (with hidden Villagers) are retired in every script, so every
      // out-of-play good role can be a Horror mask.
      const bluffPool = outOfPlayGood;
      const bluffDefaults: string[] = [];
      for (let i = 0; i < 3; i++) {
        const current = g.bluffs[i];
        // Horror masks are the Storyteller's pick: keep a valid choice, never fill one in.
        const value = bluffPool.some(
          (option) =>
            option.value === current && !bluffDefaults.includes(current),
        )
          ? current
          : '';
        bluffDefaults.push(value);
      }
      const goodIds = SR.filter(
        (r) => ['townsfolk', 'outsider'].includes(r.team) && r.id !== 'atheist',
      ).map((r) => r.id);
      for (let i = 0; i < 3; i++)
        setupFields.push(
          select(
            `bluff${i + 1}`,
            `Horror mask ${i + 1}`,
            outOfPlayGood,
            bluffDefaults[i],
            // Required while the table still needs this many.
            i < bluffsNeeded(g, goodIds),
          ),
        );
      {
        // Curses: the Storyteller names the Villager who
        // carries each curse. Nothing is pre-filled or placed at random.
        // Every player is listed; ineligible ones are greyed out
        // with the reason (lib/game/hof/picks.ts), and the override unlocks
        // soft ones.
        const seatOf = (o: Option) => g.players.find((p) => p.id === o.value)!;
        const pickable = (options: Option[], value?: string) =>
          value && options.some((o) => o.value === value && !o.disabled)
            ? value
            : '';
        const cursed = cursedCount(g);
        if (cursed) {
          const curseOptions = ps.map((o) =>
            withVerdict(o, curseVerdict(seatOf(o))),
          );
          // A role set that names exactly the curses to place lists
          // only those, each required. Otherwise every curse is offered.
          const planned = g.roleSet?.curses ?? [];
          const fromSet =
            planned.length === cursed &&
            planned.every((id) => CURSES.some((k) => k.id === id));
          for (const k of CURSES.filter(
            (k) => !fromSet || planned.includes(k.id),
          ))
            setupFields.push(
              select(
                'curse_' + k.id,
                `${k.name} curse (${k.hidden ? 'hidden' : 'shown'}) · Villager`,
                none.concat(curseOptions),
                pickable(
                  curseOptions,
                  g.players.find((p) => p.curse === k.id)?.id,
                ),
                fromSet,
              ),
            );
          const secondRoles = SR.filter(
            (r) => r.team === 'townsfolk' && fitsTable(r, g.players.length),
          ).map((r) =>
            withVerdict(
              { value: r.id, label: r.name },
              fracturedRoleVerdict(g, r.id),
            ),
          );
          setupFields.push(
            select(
              'fracturedRole',
              'Fractured player’s second role (an out-of-play Villager)',
              none.concat(secondRoles),
              pickable(
                secondRoles,
                g.players.find((p) => p.curse === 'fractured')?.fractured,
              ),
            ),
          );
        }
        if (
          rulesFor(g).detective &&
          (cursed || g.players.some((p) => p.role === 'detective'))
        ) {
          // A Villager carrying a curse is not uncursed: the server
          // refuses that pick, so it is greyed with the reason.
          const curseHolders = Object.fromEntries(
            g.players
              .filter((p) => p.curse)
              .map((p) => ['curse_' + p.curse, p.id]),
          );
          const sinfulOptions = ps.map((o) =>
            withVerdict(
              o,
              sinfulVerdict(seatOf(o)) ??
                pickConflict('redHerring', o.value, o.label, curseHolders),
            ),
          );
          setupFields.push(
            select(
              'redHerring',
              'Detective’s Sinful Villager (an uncursed Villager, when a Detective is in play)',
              none.concat(sinfulOptions),
              pickable(sinfulOptions, g.redHerring),
              // A Fractured player's second role can be the Detective too.
              detectiveInPlay(g),
            ),
          );
        }
        // The Guardian Angel's ward is another Villager.
        for (const p of g.players.filter((p) => CHARGED.includes(p.role))) {
          const options = ps.map((o) =>
            withVerdict(o, chargeVerdict(p, seatOf(o))),
          );
          setupFields.push(
            select(
              'charge_' + p.id,
              p.role === 'executioner'
                ? `${p.name} · Executioner’s target (never the Horror)`
                : p.role === 'guardian'
                  ? `${p.name} · Guardian’s ward (never the Horror)`
                  : `${p.name} · Guardian Angel’s ward (a Villager; they learn the role)`,
              options,
              pickable(options, p.charge),
              true,
            ),
          );
        }
      }

      // The setup picks without starting: the Setup tab's Setup step.
      add(
        'saveSetup',
        'Save setup picks',
        (cursedCount(g)
          ? `Place ${cursedCount(g)} curse${cursedCount(g) === 1 ? '' : 's'} on different Villagers below. `
          : '') +
          'Choose each pick yourself: nothing is filled in for you. Save as often as you like; the first night can start once every required pick is made.',
        [
          ...setupFields.filter((f) => f.key !== 'confirmSetup'),
          ...overrideFields,
        ],
      );
      add(
        'start',
        'Start the first night',
        (cursedCount(g)
          ? `Place ${cursedCount(g)} curse${cursedCount(g) === 1 ? '' : 's'} on different Villagers below. `
          : '') +
          'Review the script-specific setup decisions below. Curses, Horror masks and picks that name a player are never filled in: choose them yourself. ' +
          (setupIssues(g).join(' ') || 'Setup is ready.'),
        [...setupFields, ...overrideFields],
      );
    }
    const death = deathControl(g, ps);
    if (death) result.push(death);
    if (g.phase === 'night' && !pendingDeath(g)) {
      const t = tasks(g).find((t) => !t.done);
      if (t) {
        const { fields, notes, description } = hmsNightFields(g, t, ps);
        add(
          'night',
          'Resolve ' + t.name,
          description || 'Review and confirm this step before continuing.',
          [
            { key: 'task', label: '', type: 'hidden', value: t.key },
            { key: 'night', label: '', type: 'hidden', value: g.night },
            ...fields,
            ...overrideFields,
          ],
        );
        result[result.length - 1].notes = notes;
        add(
          'nightDefer',
          'Do this task later',
          'Move this task behind the other unresolved night tasks. Nothing is announced to players.',
          [
            { key: 'task', label: '', type: 'hidden', value: t.key },
            { key: 'night', label: '', type: 'hidden', value: g.night },
          ],
        );
        add(
          'nightSkip',
          'Skip this task entirely',
          'Complete this task without sending information or applying its effect. Nothing is announced to players.',
          [
            { key: 'task', label: '', type: 'hidden', value: t.key },
            { key: 'night', label: '', type: 'hidden', value: g.night },
          ],
          true,
        );
      } else
        add(
          'dawn',
          'Announce dawn',
          'Publish night deaths, apply revivals and character changes, close the Medium’s channel, and start Discovery. ' +
            winHints(g).join(' '),
          [],
        );
    }

    const phaseToken = `${g.day}:${g.night}:${g.phase}`;
    if (!g.sandbox && g.deadline !== null)
      add('pause', 'Pause timer', 'Pause for everyone.', [
        { key: 'phaseToken', label: '', type: 'hidden', value: phaseToken },
      ]);
    else if (!g.sandbox && g.remaining > 0 && g.timers[g.phase])
      add('resume', 'Resume timer', 'Continue the shared countdown.', [
        { key: 'phaseToken', label: '', type: 'hidden', value: phaseToken },
      ]);
    if (!g.sandbox && g.timers[g.phase]) {
      add('extend', 'Add time', 'Extend this timer.', [
        num('seconds', 'Seconds to add', 30),
        { key: 'phaseToken', label: '', type: 'hidden', value: phaseToken },
      ]);
      add(
        'advance',
        dayStep[g.phase] ?? 'Advance phase',
        'End this phase now and advance the game.',
        [],
        true,
      );
    }
    if (
      g.sandbox &&
      ['discovery', 'discussion', 'nomination', 'defense', 'voting'].includes(
        g.phase,
      )
    )
      add(
        'advance',
        dayStep[g.phase] ?? 'Advance phase',
        'Sandbox timers are disabled. Advance whenever you are ready.',
        [],
        true,
      );
    if (g.phase === 'dayReview') {
      add(
        'finishDay',
        dayStep.dayReview!,
        (g.execution
          ? `Executed today: ${nameOf(g, g.execution)}.`
          : rulesFor(g).pardoned?.(g)
            ? `Pardoned today: ${nameOf(g, g.hms!.pardon!.target)}. Nobody is executed today.`
            : candidate(g).target
              ? `Ballot leader: ${nameOf(g, candidate(g).target)}. Their execution and all win conditions will be calculated automatically.`
              : 'No execution today.') +
          ' Confirm to apply the automatic result.',
        [],
      );
      if (rulesFor(g).pardonPending?.(g))
        result[result.length - 1].reason =
          'Resolve the Magistrate’s pardon first.';
    }
  }
}
