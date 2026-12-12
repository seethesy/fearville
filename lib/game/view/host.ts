import {
  scriptRoles,
  SCRIPTS,
  setupCounts,
  cursedCount,
  CURSES,
  TEAM_ORDER,
  TEAM_NAMES,
  playerRange,
  role,
  type Game,
  type Actor,
  type Field,
  type Control,
  type Option,
} from '../types.ts';
import { tasks, setupIssues, winHints, candidate, nameOf } from '../engine.ts';
import { pendingDeath } from '../hms.ts';
import { hmsNightFields, deathControl } from '../hms-view.ts';
import { isHof, bluffsNeeded, pardonedToday } from '../hof.ts';
import { withVerdict } from '../eligibility.ts';
import {
  curseVerdict,
  sinfulVerdict,
  chargeVerdict,
  fracturedRoleVerdict,
} from '../hof/picks.ts';
import {
  type AddControl,
  input,
  select,
  num,
  overrideFields,
  optional as none,
} from './fields.ts';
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
      add(
        'setScript',
        'Change role script',
        'Choose the script before starting. Horrors of Fearville seats 5–10 players, Horrors of Fearville Plus 8–20 (all of Standard plus Plus-only roles) and Holy Moon and Stars 5–18. Assigned characters must come from the selected script.',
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
              // Horrors of Fearville: cursed Villagers are a sub-count.
              ...(team === 'townsfolk' && isHof(g)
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
          r.id !== 'atheist' &&
          !g.players.some((p) => p.role === r.id),
      ).map((r) => ({ value: r.id, label: r.name }));
      const outOfPlayVillagers = SR.filter(
        (r) =>
          r.team === 'townsfolk' && !g.players.some((p) => p.role === r.id),
      ).map((r) => ({ value: r.id, label: r.name }));
      const setupFields: Field[] = [
        { key: 'confirmSetup', label: '', type: 'hidden', value: true },
      ];
      // Hidden Villagers (FEAR-66): the role shown to a Dazed or Moonshiner
      // Fool and the Lost Soul's hidden Villager are Storyteller picks. A
      // saved valid pick stays; a missing one starts blank, never filled in.
      const reservedHidden = new Set<string>();
      const savedHidden = (current?: string) => {
        const value =
          current &&
          !reservedHidden.has(current) &&
          outOfPlayVillagers.some((option) => option.value === current)
            ? current
            : '';
        if (value) reservedHidden.add(value);
        return value;
      };
      const hiddenPicks = new Map<string, string>();
      for (const p of g.players) {
        if (
          p.role === 'dazed' ||
          (g.players.some((q) => q.role === 'moonshiner') &&
            role(p.role)?.team === 'outsider')
        )
          hiddenPicks.set('shown_' + p.id, savedHidden(p.shown));
        if (p.role === 'lostsoul')
          hiddenPicks.set('acts_' + p.id, savedHidden(p.acts));
      }
      const bluffPool = outOfPlayGood.filter(
        (option) => !reservedHidden.has(option.value),
      );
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
      if (!g.players.some((p) => p.role === 'atheist'))
        for (let i = 0; i < 3; i++)
          setupFields.push(
            select(
              `bluff${i + 1}`,
              `Horror mask ${i + 1}`,
              outOfPlayGood,
              bluffDefaults[i],
              // FEAR-65: required while the table still needs this many.
              i < bluffsNeeded(g, goodIds),
            ),
          );
      for (const p of g.players) {
        if (
          p.role === 'dazed' ||
          (g.players.some((q) => q.role === 'moonshiner') &&
            role(p.role)?.team === 'outsider')
        )
          setupFields.push(
            select(
              'shown_' + p.id,
              `${p.name} · shown Villager`,
              outOfPlayVillagers,
              hiddenPicks.get('shown_' + p.id) ?? '',
              true,
            ),
          );
        if (p.role === 'lostsoul')
          setupFields.push(
            select(
              'acts_' + p.id,
              `${p.name} · Lost Soul’s hidden Villager`,
              outOfPlayVillagers,
              hiddenPicks.get('acts_' + p.id) ?? '',
              true,
            ),
          );
      }
      if (isHof(g)) {
        // Curses (FEAR-33): the Storyteller names the Villager who carries
        // each curse. Nothing is pre-filled or placed at random. FEAR-65:
        // every player is listed; ineligible ones are greyed out with the
        // reason (lib/game/hof/picks.ts), and the override unlocks soft ones.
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
          // FEAR-64: a role set that names exactly the curses to place lists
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
          const secondRoles = SR.filter((r) => r.team === 'townsfolk').map(
            (r) =>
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
        if (cursed || g.players.some((p) => p.role === 'detective')) {
          const sinfulOptions = ps.map((o) =>
            withVerdict(o, sinfulVerdict(seatOf(o))),
          );
          setupFields.push(
            select(
              'redHerring',
              'Detective’s Sinful Villager (an uncursed Villager, when a Detective is in play)',
              none.concat(sinfulOptions),
              pickable(sinfulOptions, g.redHerring),
              g.players.some((p) => p.role === 'detective'),
            ),
          );
        }
        for (const p of g.players.filter((p) =>
          ['executioner', 'guardian'].includes(p.role),
        )) {
          const options = ps.map((o) =>
            withVerdict(o, chargeVerdict(p, seatOf(o))),
          );
          setupFields.push(
            select(
              'charge_' + p.id,
              p.role === 'executioner'
                ? `${p.name} · Executioner’s target (never the Horror)`
                : `${p.name} · Guardian’s ward (never the Horror)`,
              options,
              pickable(options, p.charge),
              true,
            ),
          );
        }
      }

      // FEAR-64: Horrors of Fearville has no random role set. The
      // Storyteller chooses a preset or a role set, then places each role or
      // shuffles that set onto the seats. Holy Moon and Stars keeps its
      // random deal until it has presets.
      if (!isHof(g))
        add(
          'randomAssign',
          'Randomly assign roles',
          `Apply a balanced Holy Moon and Stars setup for ${playerRange(g.script)} players (never an Atheist). Replaces all assigned characters, and clears hidden Villagers and Horror masks for you to choose. You can edit individual roles in Seats afterward.`,
        );
      else if (g.roleSet?.roles.length)
        add(
          'shuffleRoles',
          'Shuffle onto seats',
          'Place each role of the role set on one seat at random. Nothing else changes: you still choose curses, masks and targets, and you can change any seat afterward.',
        );
      add(
        'start',
        'Deal roles & begin night',
        (isHof(g) && cursedCount(g)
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
        const { fields, description } = hmsNightFields(g, t, ps);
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
        'Advance phase',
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
        'Advance phase',
        'Sandbox timers are disabled. Advance whenever you are ready.',
        [],
        true,
      );
    if (g.phase === 'dayReview')
      add(
        'finishDay',
        'Confirm day outcome',
        (g.execution
          ? `Executed today: ${nameOf(g, g.execution)}.`
          : pardonedToday(g)
            ? `Pardoned today: ${nameOf(g, g.hms!.pardon!.target)}. Nobody is executed today.`
            : candidate(g).target
              ? `Ballot leader: ${nameOf(g, candidate(g).target)}. Their execution and all win conditions will be calculated automatically.`
              : 'No execution today.') +
          ' Confirm to apply the automatic result.',
        [],
      );
  }
}
