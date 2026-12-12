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
  livingNeighbors,
  ST,
  type Task,
} from '../hms.ts';
import { isHof } from '../hof.ts';
import { hofNightFields, curseNotes, fracturedFields } from '../hof-view.ts';
import { select, none, roleList, text, outOfPlay } from './fields.ts';
export function hmsNightFields(g: Game, t: Task, ps: Option[]) {
  const s = hms(g);
  const choice = g.nightChoices?.[t.key];
  const fields: Field[] = [];
  const notes: string[] = [];
  const r = t.role;
  if (r === 'nightmareRuling') {
    const nightmare = s.nightmare;
    const plan = nightmare
      ? g.nightChoices?.['nightmareRedirect:' + nightmare.player]
      : undefined;
    return {
      fields: [
        select('target', 'Redirected target', ps, plan?.target ?? '', true),
      ],
      description:
        'The Nightmare chose a redirect. Confirm or privately change where the haunted player’s ability lands; the haunted player is not notified.',
    };
  }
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
  const submitted = chosen.slice();
  if (
    count &&
    s.nightmare?.bound === p?.id &&
    s.nightmareRedirectTarget &&
    s.nightmare?.used
  )
    chosen[0] = s.nightmareRedirectTarget;
  if (count) {
    const once = [
      'gravedigger',
      'priest',
      'necromancer',
      'exorcist',
      'hexer',
    ].includes(r);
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
    if (TARGETING.includes(r)) {
      const n = s.nightmare;
      const bound = !!n && !n.used && n.bound === p?.id;
      const plan = bound
        ? g.nightChoices?.['nightmareRedirect:' + n!.player]
        : undefined;
      submitted.forEach((id) => {
        const q = g.players.find((x) => x.id === id);
        if (q?.role === 'dazed')
          notes.push(
            `${q.name} is Dazed: you may redirect to a living neighbor (${livingNeighbors(
              g,
              q,
            )
              .map((x) => x.name)
              .join(', ')}) or a player of their choice.`,
          );
      });
      if (bound)
        notes.push(
          `The Nightmare (${nameOf(g, n!.player)}) haunts this player and may redirect once${plan && !plan.pass ? `; they asked for ${nameOf(g, plan.target)}` : plan?.pass ? '; they passed tonight' : ''}. Apply Dazed redirects first, then the Nightmare’s.`,
        );
      if (bound && plan && !plan.pass)
        notes.push('Resolve the Nightmare redirect task before this ability.');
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
    case 'astronaut':
    case 'prophet':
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
    case 'priest':
      fields.push(
        select(
          'newRole',
          'If reviving a Haunt: Villager they return as',
          none.concat(outOfPlay(g, 'townsfolk')),
        ),
      );
      break;
    case 'necromancer':
      fields.push(
        select(
          'newRole',
          'If reviving a Villager or Fool: Haunt they return as',
          none.concat(outOfPlay(g, 'minion')),
        ),
      );
      break;
    case 'gravedigger':
      notes.push(
        'The Gravedigger cannot take the Horror’s role. Taking a Haunt’s role makes them Evil and teaches them the Evil team.',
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
      if (!count) notes.push(`Preparation night (${g.night % 3}/2).`);
      break;
    case 'nightmare':
      notes.push(
        'Choose a living player whose ability targets players at night.',
      );
      break;
  }
  if (choice && count && !choice.pass)
    notes.push(
      `Player selected ${chosen.map((id) => nameOf(g, id ?? '')).join(', ')}.`,
    );
  return { fields, description: notes.join(' ') };
}
