// Storyteller and player controls for Divine Celestials.
import { role, type Game, type Field, type Option } from '../types.ts';
import { nameOf, healthy } from '../engine.ts';
import {
  hms,
  actorOf,
  targetCount,
  TARGETING,
  suggestions,
  astrologistSuggestion,
  nightmareRedirect,
  ST,
  team,
  isGood,
  livingNeighbors,
  type Task,
} from '../hms.ts';
import { isHof } from '../hof.ts';
import {
  hofNightFields,
  curseNotes,
  fracturedFields,
  curseVisitFields,
} from '../hof-view.ts';
import { select, none, roleList, text } from './fields.ts';
export function hmsNightFields(g: Game, t: Task, ps: Option[]) {
  const s = hms(g);
  const choice = g.nightChoices?.[t.key];
  const fields: Field[] = [];
  const notes: string[] = [];
  const r = t.role;
  const p = t.player ? actorOf(g, t.player) : null;
  if (p && p.id !== ST)
    notes.push(
      healthy(p)
        ? 'Acting player is healthy.'
        : 'Acting player is feared or drunk: their ability fails, but you may still give (false) information.',
    );
  if (p && p.id !== ST && !isHof(g)) curseNotes(p, notes);
  if (p?.role === 'lostsoul')
    notes.push(
      `${p.name} is a Lost Soul acting as the ${role(r)?.name} without knowing it.`,
    );
  const count = targetCount(r, g);
  const chosen = [choice?.target, choice?.target2, choice?.target3].slice(
    0,
    count,
  );
  // FEAR-90: tonight's Nightmare redirect replaces the first pick (a pass
  // stays a pass).
  const redirect = nightmareRedirect(g);
  if (
    count &&
    r !== 'nightmare' &&
    s.nightmare?.bound === p?.id &&
    redirect &&
    chosen[0] &&
    !choice?.pass
  )
    chosen[0] = redirect;
  if (count) {
    const once =
      [
        'gravedigger',
        'priest',
        'necromancer',
        'medium',
        'exorcist',
        'hexer',
      ].includes(r) ||
      r === 'werewolf' ||
      (r === 'nightmare' && !!s.nightmare?.bound);
    for (let i = 0; i < count; i++)
      fields.push(
        select(
          ['target', 'target2', 'target3'][i],
          count === 1
            ? 'Chosen player' + (once ? ' (blank to pass)' : '')
            : `Chosen player ${i + 1}`,
          none.concat(ps),
          chosen[i] ?? '',
        ),
      );
    // FEAR-93: a Good visitor to the Black Hole's player is feared first.
    const hole = s.blackhole;
    if (
      hole?.night === g.night &&
      TARGETING.includes(r) &&
      p &&
      p.id !== ST &&
      isGood(p) &&
      chosen.includes(hole.target)
    )
      notes.push(
        `${nameOf(g, hole.target)} is the Black Hole’s player: ${p.name} is feared before this resolves, so their ability fails or gives false information.`,
      );
    if (TARGETING.includes(r) && r !== 'nightmare') {
      const n = s.nightmare;
      if (n && n.bound === p?.id && redirect)
        notes.push(
          `The Nightmare (${nameOf(g, n.player)}) sends this visit to ${nameOf(g, redirect)} tonight. The player isn’t told.`,
        );
      else if (n && n.bound === p?.id && !n.used)
        notes.push(
          `The Nightmare (${nameOf(g, n.player)}) haunts this player and may redirect their visit once on a later night.`,
        );
    }
  }
  if (choice?.pass) notes.push('The player passed.');
  if (isHof(g)) {
    hofNightFields(g, t, ps, fields, notes);
    if (choice && count && !choice.pass)
      notes.push(
        `Player selected ${chosen.map((id) => nameOf(g, id ?? '')).join(', ')}.`,
      );
    return { fields, description: notes.join(' ') };
  }
  switch (r) {
    case 'astrologist': {
      const sug = astrologistSuggestion(g, t);
      fields.push(
        select(
          'reveal1',
          'Villager role to show',
          none.concat(roleList()),
          sug,
        ),
      );
      notes.push(
        sug
          ? `Night ${g.night} of 5: show a Villager role in play, not their own and not shown before.`
          : `Night ${g.night} of 5: no Villager role is left to show, so show nothing.`,
      );
      break;
    }
    case 'stargazer':
      if (count) break;
    // falls through: later nights learn who visited the watched player
    case 'quasar':
    case 'oracle':
    case 'halo':
    case 'comet':
    case 'astronaut':
    case 'insomniac': {
      const sug = suggestions(g, t, choice);
      fields.push(
        text(
          'info',
          'Information (blank uses the calculation)',
          '',
          sug ? 'Calculated: ' + sug : '',
        ),
      );
      if (sug) notes.push('Calculated: ' + sug);
      break;
    }
    case 'prophet': {
      // FEAR-97: the player's choice decides; with no phone answer the
      // Storyteller records it. The Storyteller picks the neighbor.
      const invoked = !!choice && !choice.pass;
      fields.push(
        select(
          'invoke',
          'Prophecy invoked',
          [
            { value: 'yes', label: 'Invoked' },
            { value: 'no', label: 'Not invoked' },
          ],
          invoked ? 'yes' : 'no',
        ),
      );
      const near = p && p.id !== ST ? livingNeighbors(g, p) : [];
      fields.push(
        select(
          'neighbor',
          'Neighbor who also faces death on Night 2 (your choice)',
          none.concat(ps.filter((o) => near.some((q) => q.id === o.value))),
          '',
        ),
      );
      const sug = suggestions(g, t, choice);
      fields.push(
        text(
          'info',
          'Information (blank uses the calculation)',
          '',
          'Calculated: ' + sug,
        ),
      );
      notes.push(
        choice
          ? choice.pass
            ? 'The Prophet chose not to invoke: they learn nothing and face no cost.'
            : 'The Prophet invoked the prophecy.'
          : 'The Prophet has not answered: record whether they invoke.',
        `Calculated: ${sug}.`,
        p && healthy(p)
          ? 'If invoked, the Prophet and the neighbor you choose each face a night death on Night 2 (the Eclipse can save them).'
          : 'The Prophet is impaired: you may give false information, and no cost is scheduled.',
      );
      break;
    }
    // FEAR-98: the use is spent on submission; the wrong kind of dead
    // player means nothing happens.
    case 'priest':
      notes.push(
        'A dead Villager returns at dawn as themselves. Anyone else: nothing happens.',
      );
      break;
    case 'necromancer':
      notes.push(
        'A dead Haunt returns at dawn as themselves. Anyone else: nothing happens.',
      );
      break;
    case 'gravedigger':
      notes.push(
        'At dawn the Gravedigger adopts a dead Villager’s night information or protection ability, or the Polestar’s, and stays the Gravedigger. Any other pick: nothing happens.',
      );
      break;
    case 'medium':
      notes.push(
        'Once per game. A dead Villager gets a private chat and, if their ability is a night information or protection ability that isn’t spent, may use it tonight. Anyone else: nothing happens.',
      );
      break;
    case 'illomen':
      curseVisitFields(
        g,
        g.players.find((q) => q.id === chosen[0]),
        choice?.pick ?? '',
        'Ill Omen',
        roleList((id) => team(id) === 'townsfolk'),
        fields,
        notes,
      );
      break;
    case 'fractured':
      fracturedFields(p ?? undefined, fields, notes);
      break;
    case 'dreameater': {
      const rows = Math.min(15, (choice?.guesses?.length ?? 0) + 3);
      for (let i = 0; i < rows; i++) {
        const x = choice?.guesses?.[i];
        fields.push(
          select(
            `g${i + 1}player`,
            `Guess ${i + 1}: player`,
            none.concat(ps),
            x?.player ?? '',
          ),
          select(
            `g${i + 1}role`,
            `Guess ${i + 1}: character`,
            none.concat(roleList()),
            x?.role ?? '',
          ),
        );
      }
      const misses = g.players.find((q) => q.id === t.player)?.misses ?? 0;
      notes.push(
        `Wrong guesses so far: ${misses}. Guesses are judged against shown characters.`,
      );
      break;
    }
    case 'plague':
      notes.push(
        `${nameOf(g, s.infected?.target ?? '')} dies of the plague and their living neighbors are feared tonight.`,
      );
      break;
    case 'deaths':
      notes.push(
        `${s.deathQueue.length} queued death${s.deathQueue.length === 1 ? '' : 's'}: ${s.deathQueue.map((d) => `${nameOf(g, d.player)} (${d.cause})`).join(', ') || 'none'}.`,
      );
      break;
    case 'werewolf':
      notes.push('Full moon: up to 3 players. Leave the rest blank.');
      break;
    case 'nightmare':
      notes.push(
        s.nightmare?.bound
          ? `Once per game: where ${nameOf(g, s.nightmare.bound)}’s visit goes tonight. Blank keeps the redirect for later.`
          : 'If the chosen player picks players at night, the Nightmare learns their role and the Horror learns who they are; otherwise the Nightmare picks again next night.',
      );
      break;
  }
  if (choice && count && !choice.pass)
    notes.push(
      `Player selected ${chosen.map((id) => nameOf(g, id ?? '')).join(', ')}.`,
    );
  return { fields, description: notes.join(' ') };
}
