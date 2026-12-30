import { rulesFor } from '../engine/script.ts';
import {
  role,
  scriptRoles,
  fitsTable,
  SCRIPTS,
  setupCounts,
  cursedCount,
  CURSES,
  CELESTIAL_CURSES,
  CURSE_PICKS,
  curseHolders,
  curseKey,
  curseKeys,
  curseRepeats,
  ownCurses,
  SECOND_ROLES,
  FIRST_NIGHTS,
  isCelestialsScript,
  TEAM_ORDER,
  TEAM_NAMES,
  playerRange,
  type Game,
  type Player,
  type Actor,
  type Field,
  type Control,
  type Option,
} from '../types.ts';
import { tasks, setupIssues, winHints } from '../engine.ts';
import { nameOf } from '../engine/shared.ts';
import { pendingDeath, choiceSpec, ST, type Task } from '../hms.ts';
import { hmsNightFields, deathControl } from '../hms-view.ts';
import { bluffsNeeded, fracturedRoles } from '../rules/setup.ts';
import { resultLine, sentLine } from './night-lines.ts';
import { CHARGED, detectiveInPlay, nextRole } from '../rules/identity.ts';
import { withVerdict } from '../eligibility.ts';
import { missingForDawn } from '../rules/nightfall.ts';
import { clockControls } from './clock.ts';
import { rulingControls } from './ruling.ts';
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
  if (t.key === 'plague') {
    // Once it has struck, the Miasma may have infected somebody else.
    const struck = g.nightResults?.plague?.to?.[0];
    return ids((p) => p.id === (t.done ? struck : g.hms?.infected?.target));
  }
  if (t.key === 'deaths')
    return ids((p) =>
      (g.hms?.deathQueue ?? []).some((d) => d.night && d.player === p.id),
    );
  return [];
}

/**
 * Tonight's tasks with the finished ones that are no longer due: the plague
 * once it has struck, a Nightmare who has found a player. The Storyteller
 * still reads what each came to, after the task finished just before it.
 */
function tonight(g: Game): Task[] {
  const order: Task[] = [...tasks(g)];
  g.done.forEach((key, i) => {
    if (!g.nightResults?.[key] || order.some((t) => t.key === key)) return;
    const [ability, player = ''] = key.split(':');
    const about = player || g.nightResults[key].to?.[0];
    const name = ability === 'plague' ? 'Plague' : role(ability)?.name;
    const before = order.findIndex((t) => t.key === g.done[i - 1]);
    order.splice(before + 1, 0, {
      key,
      role: ability,
      player,
      name: [name ?? ability, about && nameOf(g, about)]
        .filter(Boolean)
        .join(' · '),
      done: true,
    });
  });
  return order;
}

// Tonight's tasks for the Storyteller's night order. Each names the players
// it concerns, whether its player is asked for a night choice, what they have
// chosen, what a finished one came to and whether it was put off.
export function nightOrder(g: Game) {
  return tonight(g).map((t) => ({
    ...t,
    result: t.done ? resultLine(g, t.key) : undefined,
    auto: (t.done && g.nightResults?.[t.key]?.auto) || undefined,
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
  now: number,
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
                      isCelestialsScript(g.script)
                        ? `of which Cursed (a Celestial adds ${CELESTIAL_CURSES})`
                        : 'of which Cursed',
                      ownCurses(g),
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
          // A curse is offered a second time only where the table needs more
          // than there are.
          const offered = fromSet
            ? curseKeys(planned)
            : CURSE_PICKS.filter(
                ({ copy, curse }) =>
                  (!copy || curseRepeats(ownCurses(g), cursed) > 0) &&
                  (curse.id !== 'drunk' || ownCurses(g) > 0),
              ).map(({ key }) => key);
          for (const { key, copy, curse } of CURSE_PICKS.filter((k) =>
            offered.includes(k.key),
          ))
            setupFields.push(
              select(
                key,
                `${copy ? 'Second ' : ''}${curse.name} curse (${curse.hidden ? 'hidden' : 'known'}) · Villager`,
                none.concat(curseOptions),
                pickable(
                  curseOptions,
                  curseHolders(g.players, curse.id)[copy]?.id,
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
          const fractured = curseHolders(g.players, 'fractured');
          for (const [copy, key] of SECOND_ROLES.entries()) {
            const holder = fractured[copy];
            if (copy && !holder && !offered.includes(curseKey('fractured', 1)))
              continue;
            const whose = copy ? 'Second Fractured player' : 'Fractured player';
            setupFields.push(
              select(
                key,
                `${whose}’s second role (an out-of-play Villager)`,
                none.concat(secondRoles),
                pickable(secondRoles, holder?.fractured),
              ),
            );
            // One of their two roles, so there is none until both are known.
            if (holder?.fractured)
              setupFields.push(
                select(
                  FIRST_NIGHTS[copy],
                  `Which role the ${whose} has on the first night`,
                  none.concat(
                    fracturedRoles(holder).map((r) => ({
                      value: r.id,
                      label: r.name,
                    })),
                  ),
                  nextRole(holder),
                ),
              );
          }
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
        for (const p of g.players.filter((p) => CHARGED.includes(p.role))) {
          const options = ps.map((o) =>
            withVerdict(o, chargeVerdict(p, seatOf(o))),
          );
          setupFields.push(
            select(
              'charge_' + p.id,
              p.role === 'executioner'
                ? `${p.name} · Executioner’s target (never the Horror or the Jester)`
                : p.role === 'guardian'
                  ? `${p.name} · Guardian’s ward (never the Horror)`
                  : p.role === 'starcrossed'
                    ? `${p.name} · Star-crossed’s lover (another Villager; they learn who and the role)`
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
      const missing = missingForDawn(g);
      if (missing && !t) result[result.length - 1].reason = missing;
    }

    clockControls(g, now, add);
    rulingControls(g, result, add);
  }
}
