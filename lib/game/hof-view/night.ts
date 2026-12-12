// Storyteller and player controls for Horrors of Fearville.
import {
  role,
  TEAM_NAMES,
  CURSES,
  curseDef,
  type Game,
  type Player,
  type Field,
  type Option,
  type Team,
} from '../types.ts';
import { nameOf } from '../engine.ts';
import { hms, seatNeighbors, team, type Task } from '../hms.ts';
import {
  seenVisitors,
  morticianFinds,
  trackedVisits,
  carpenterGap,
  apothecaryAnswer,
  detectiveAnswer,
  judgeAnswer,
  savedTonight,
  fracturedRoles,
  isSinful,
  checkedAlignment,
  mayorGoodRoles,
  isWoken,
  wakesAbility,
  bodyDoubleFor,
  pastorFor,
  exorcistAnswer,
  hexable,
} from '../hof.ts';
import { select, check, none, text, roles } from './fields.ts';
// Night task fields for Horrors of Fearville abilities. Target selects for
// abilities that choose players are added by hmsNightFields.
export function hofNightFields(
  g: Game,
  t: Task,
  ps: Option[],
  fields: Field[],
  notes: string[],
) {
  const s = hms(g);
  const choice = g.nightChoices?.[t.key];
  const p = g.players.find((q) => q.id === t.player);
  const value = (key: string) =>
    fields.find((f) => f.key === key)?.value as string | undefined;
  // Where a chosen visit lands: an Evil visit to the Body Double's player goes
  // to the Body Double (FEAR-40), so calculations use the Body Double.
  const chosen = (key: string) =>
    (p && bodyDoubleFor(g, p, t.role, value(key))) ||
    (g.players.find((q) => q.id === value(key)) ?? null);
  if (p?.feared) notes.push(`${p.name} is feared tonight.`);
  curseNotes(p, notes);
  if (p && isWoken(g, p))
    notes.push(
      `${p.name} is dead, but the Medium woke them: they use this ability as if alive.`,
    );
  // Lost Wanderer: others visiting their player may be redirected.
  const w = s.wanderer;
  if (w && p && p.id !== w.player) {
    const near = g.players.find((q) => q.id === w.target);
    if (
      near &&
      [choice?.target, choice?.target2].includes(near.id) &&
      fields.some((f) => f.key === 'target')
    )
      notes.push(
        `${near.name} is with the Lost Wanderer: you may redirect this visit to one of their neighbors (${seatNeighbors(
          g,
          near,
        )
          .map((q) => q.name)
          .join(', ')}).`,
      );
  }
  if (p)
    for (const key of ['target', 'target2']) {
      const bd = bodyDoubleFor(g, p, t.role, value(key));
      if (bd)
        notes.push(
          `${nameOf(g, value(key) ?? '')} is with the Body Double: ${p.name} registers as Evil, so this visit goes to ${bd.name} instead. ${p.name} is not told.`,
        );
    }
  const answer = (calc: string) => {
    fields.push(
      select(
        'info',
        'Answer (blank uses the calculation)',
        [
          { value: '', label: `Use calculated (${calc || '…'})` },
          { value: 'Yes', label: 'Yes' },
          { value: 'No', label: 'No' },
        ],
        '',
      ),
    );
    if (calc) notes.push('Calculated: ' + calc + '.');
  };
  switch (t.role) {
    case 'fractured':
      fracturedFields(p, fields, notes);
      break;
    case 'hofmedium': {
      const target = chosen('target');
      if (target)
        notes.push(
          wakesAbility(target)
            ? `${target.name} (${role(target.role)?.name}) wakes: a night ability acts in its own slot tonight, a day ability can be used tomorrow. They are told.`
            : `${target.name} (${role(target.role)?.name}) has a starting, on-death or spent ability: waking them does nothing, and they are not told.`,
        );
      notes.push(
        'Any dead player can be woken, Evil included. Until the end of tomorrow they use their ability as if alive, but stay dead for votes and nominations. Curses and fear still apply; an impaired Medium wakes nobody.',
      );
      break;
    }
    case 'basilisk':
      notes.push('The chosen player is feared for the rest of tonight.');
      break;
    case 'bodydouble':
      notes.push(
        'Tonight every visit to the chosen player by someone who registers as Evil (a Sinful Villager included) goes to the Body Double instead, with its effect. Good and Neutral visits still reach the chosen player.',
      );
      break;
    case 'doctor':
      notes.push('The chosen player cannot die tonight.');
      break;
    case 'monster':
    case 'wraith': {
      const target = chosen('target');
      if (target && savedTonight(g, target.id))
        notes.push(`${target.name} is saved tonight.`);
      const pastor = target
        ? pastorFor(g, {
            id: '',
            player: target.id,
            cause: '',
            ready: false,
            night: true,
            by: t.role,
          })
        : undefined;
      if (target && pastor)
        notes.push(
          `${target.name} is a living neighbor of the Pastor (${pastor.name}): this kill fails.`,
        );
      if (t.role === 'wraith')
        fields.push(
          check(
            'hidden',
            'The Wraith stays hidden (not detected visiting)',
            !!choice?.flag,
          ),
        );
      else
        notes.push(
          'If the target dies, you pick one of their living neighbors to be feared next night.',
        );
      break;
    }
    // FEAR-42
    case 'succubus':
      notes.push(
        'Tomorrow, at each tally, the chosen player’s vote counts as the Succubus’s; if the Succubus doesn’t vote or is the nominee, it doesn’t count. The player is not told.',
      );
      break;
    case 'ghoul': {
      const targets = [chosen('target'), chosen('target2')].filter((q) => !!q);
      for (const target of targets)
        if (savedTonight(g, target.id))
          notes.push(`${target.name} is saved tonight.`);
      notes.push(
        g.execution
          ? 'Someone was executed today: the Ghoul kills one player.'
          : 'Nobody was executed today (a tie or a pardon counts): the Ghoul kills two players. Each kill can be saved like any other.',
      );
      break;
    }
    case 'detective': {
      const [a, b] = [chosen('target'), chosen('target2')];
      answer(a && b ? detectiveAnswer(g, a, b) : '');
      const sinful = g.players.filter((q) => isSinful(g, q));
      notes.push(
        `Sinful: ${sinful.map((q) => q.name).join(', ') || 'nobody'}. Yes if either player is a Horror or Sinful.`,
      );
      break;
    }
    case 'judge': {
      const [a, b] = [chosen('target'), chosen('target2')];
      answer(a && b ? judgeAnswer(g, a, b) : '');
      notes.push(
        'Yes if both players have the same alignment (Good, Evil or Neutral). A Sinful Villager registers as Evil. The Judge cannot choose themself.',
      );
      break;
    }
    case 'watchman': {
      const target = chosen('target');
      const calc = target
        ? seenVisitors(g, target.id, p?.id)
            .map((id) => nameOf(g, id))
            .join(', ')
        : '';
      fields.push(
        text(
          'info',
          'Visitor names (blank uses the calculation)',
          target ? 'Calculated: ' + (calc || 'nobody') : '',
        ),
      );
      if (target)
        notes.push(
          `Visitors to ${target.name}: ${calc || 'nobody'}. Hidden Wraith visits are excluded.`,
        );
      break;
    }
    case 'mortician': {
      const target = chosen('target');
      const found = target
        ? morticianFinds(g, target.id, p?.id)
        : { roles: [], visitors: [] };
      fields.push(
        text(
          'info',
          'Roles that visited (blank uses the calculation)',
          target ? 'Calculated: ' + (found.roles.join(', ') || 'none') : '',
        ),
      );
      if (target)
        notes.push(
          'Every role that visited them this game, feared visits included. Hidden Wraith visits are excluded.',
        );
      break;
    }
    case 'apothecary': {
      const target = chosen('target');
      answer(target ? apothecaryAnswer(target) : '');
      notes.push(
        'Yes if the player is feared tonight or carries the Drunk curse. Sinful is not detected.',
      );
      break;
    }
    case 'tracker': {
      const target = chosen('target');
      const calc = target
        ? trackedVisits(g, target.id)
            .map((id) => nameOf(g, id))
            .join(', ')
        : '';
      fields.push(
        text(
          'info',
          'Names of players they visited (blank uses the calculation)',
          target ? 'Calculated: ' + (calc || 'nobody') : '',
        ),
      );
      if (target)
        notes.push(
          `${target.name} visited: ${calc || 'nobody'}. Hidden Wraith visits are excluded.`,
        );
      break;
    }
    case 'carpenter': {
      const gap = carpenterGap(g);
      const most = Math.floor(g.players.filter((q) => !q.departed).length / 2);
      fields.push(
        select(
          'info',
          'Seats apart (blank uses the calculation)',
          [
            {
              value: '',
              label: `Use calculated (${gap ?? 'fewer than two Evil players'})`,
            },
            ...Array.from({ length: most }, (_, i) => ({
              value: String(i + 1),
              label: String(i + 1),
            })),
          ],
          '',
        ),
      );
      const evil = g.players.filter(
        (q) => !q.departed && checkedAlignment(g, q) === 'evil',
      );
      notes.push(
        `Registering as Evil: ${evil.map((q) => q.name).join(', ') || 'nobody'} (a Sinful Villager counts; Travelers do not). Neighbors are 1 seat apart, counted the short way round.`,
      );
      if (gap === null)
        notes.push('Fewer than two players register as Evil: choose a number.');
      break;
    }
    // Retired Psychic and Sheriff (FEAR-38): kept for tables saved mid-game.
    case 'psychic': {
      const last = s.psychic?.[p?.id ?? ''];
      notes.push(
        'You choose who the Psychic visits.' +
          (g.night > 1 && last
            ? ` Last night they visited a ${TEAM_NAMES[last as Team]?.replace(/s$/, '')}: choose a different role type.`
            : ''),
      );
      break;
    }
    case 'sheriff':
    case 'hoflibrarian': {
      const want: Team = t.role === 'sheriff' ? 'minion' : 'townsfolk';
      const holders = g.players.filter(
        (q) => team(q.role) === want && q.id !== p?.id,
      );
      const holder = holders[0];
      const other = g.players.find(
        (q) => q.id !== holder?.id && q.id !== p?.id,
      );
      fields.push(
        select(
          'target',
          'First player',
          none.concat(ps),
          holder?.id ?? '',
          true,
        ),
        select(
          'target2',
          'Second player',
          none.concat(ps),
          other?.id ?? '',
          true,
        ),
        select(
          'reveal',
          want === 'minion' ? 'Haunt to reveal' : 'Villager to reveal',
          none.concat(roles((x) => x === want)),
          holder?.role ?? '',
          true,
        ),
      );
      notes.push('One of the two players must have the character.');
      break;
    }
    case 'mayor': {
      // The Storyteller picks two roles held by Good players and one Horror
      // mask (FEAR-39); the player sees them in alphabetical order.
      const held = p ? mayorGoodRoles(g, p) : [];
      const villagers = none.concat(roles((x) => x === 'townsfolk'));
      fields.push(
        select('good1', 'Good player’s role', villagers, held[0] ?? '', true),
        select(
          'good2',
          'Another Good player’s role',
          villagers,
          held[1] ?? '',
          true,
        ),
        select('mask', 'Horror mask', villagers, g.bluffs[0] ?? '', true),
      );
      const holders = g.players
        .filter((q) => q.id !== p?.id && !q.departed)
        .flatMap((q) =>
          [q.role, q.curse === 'fractured' ? q.fractured : '']
            .filter((id) => id && held.includes(id))
            .map((id) => `${role(id!)?.name} (${q.name})`),
        );
      notes.push(
        `Held by Good players: ${holders.join(', ') || 'none'}. Horror masks: ${g.bluffs.map((id) => role(id)?.name).join(', ') || 'none chosen'}.`,
        'The Mayor sees the three roles in alphabetical order, so the order never shows which one is the mask.',
      );
      break;
    }
    case 'exorcist': {
      // FEAR-43: the calculated answer is the target's curse, or none.
      const target = chosen('target');
      const actual = target ? exorcistAnswer(g, target) : '';
      const label = (id: string) =>
        id === 'none' ? 'No curse' : (curseDef(id)?.name ?? id);
      fields.push(
        select(
          'info',
          'Answer (blank uses the calculation)',
          [
            {
              value: '',
              label: `Use calculated (${actual ? label(actual) : '…'})`,
            },
            { value: 'none', label: 'No curse' },
            ...CURSES.map((k) => ({ value: k.id, label: k.name })),
          ],
          '',
        ),
      );
      if (target)
        notes.push(
          actual === 'none'
            ? `${target.name} carries no curse.`
            : `${target.name} carries the ${label(actual)} curse${g.redHerring === target.id ? ' (the Detective’s Sinful Villager)' : ''}: a healthy Exorcist lifts it${curseDef(actual)?.hidden ? '' : ' and the player is told'}.`,
        );
      notes.push(
        'Once per game; blank target to pass. Impaired, nothing is lifted and you may give any answer; the ability is spent either way.',
      );
      break;
    }
    case 'hexer':
      curseVisitFields(
        g,
        chosen('target'),
        choice?.pick ?? '',
        'Hexer',
        roles((x) => x === 'townsfolk'),
        fields,
        notes,
      );
      break;
    case 'teacher': {
      const near = p ? seatNeighbors(g, p) : [];
      fields.push(
        select(
          'reveal',
          'Role to reveal',
          none.concat(roles()),
          near[0]?.role ?? '',
          true,
        ),
      );
      notes.push(
        `Neighbors: ${near.map((q) => `${q.name} (${role(q.role)?.name})`).join(', ')}.`,
      );
      break;
    }
  }
}

// Storyteller notes for an acting player's curse (FEAR-33). Both scripts.
// FEAR-43, FEAR-93: confirm a Hexer's or Ill Omen's curse and pick the
// second role for Fractured. Only an uncursed Villager is cursed.
export function curseVisitFields(
  g: Game,
  target: Player | null | undefined,
  picked: string,
  who: string,
  villagers: Option[],
  fields: Field[],
  notes: string[],
) {
  fields.push(
    select(
      'curse',
      'Curse',
      none.concat(CURSES.map((k) => ({ value: k.id, label: k.name }))),
      picked,
    ),
    select(
      'fracturedRole',
      'Second role if Fractured (an out-of-play Villager)',
      none.concat(
        villagers.filter((o) => !g.players.some((q) => q.role === o.value)),
      ),
      '',
    ),
  );
  if (picked)
    notes.push(`The ${who} chose ${curseDef(picked)?.name ?? picked}.`);
  if (target)
    notes.push(
      hexable(g, target)
        ? `${target.name} is an uncursed Villager: a healthy ${who}’s curse takes hold.`
        : `${target.name} is ${team(target.role) === 'townsfolk' ? 'already cursed' : 'not a Villager'}: nothing happens.`,
    );
  notes.push(
    `Once per game; blank target to pass. The ${who} is never told whether it worked. A shown curse (Vengeful, Fractured, Amnesiac) is told to its new holder.`,
  );
}
export function curseNotes(p: Player | undefined, notes: string[]) {
  if (p?.curse === 'drunk')
    notes.push(`${p.name} carries the Drunk curse: their ability never works.`);
  if (p?.fracturedTonight && p.fracturedTonight !== p.role)
    notes.push(
      `${p.name} is Fractured and uses the role they were not dealt tonight: it works like fear.`,
    );
  if (p?.curse === 'amnesiac')
    notes.push(
      `${p.name} is Amnesiac: they do not know their role, so send only the raw answer.`,
    );
}
// The Storyteller tells a Fractured player tonight's role. Both scripts.
export function fracturedFields(
  p: Player | undefined,
  fields: Field[],
  notes: string[],
) {
  const options = p
    ? fracturedRoles(p).map((r) => ({
        value: r.id,
        label:
          r.name + (r.id === p.role ? ' (dealt role)' : ' (works like fear)'),
      }))
    : [];
  fields.push(
    select('role', 'Role they have tonight', none.concat(options), '', true),
  );
  notes.push(
    `Tell ${p?.name} which of their two roles they have tonight. They choose after you confirm. On nights they use the role they were not dealt, it works like fear.`,
  );
}
