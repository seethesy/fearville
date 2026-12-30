import { rulesFor } from '../engine/script.ts';
// Storyteller and player controls for Divine Celestials.
import {
  role,
  type Game,
  type Player,
  type Field,
  type Option,
} from '../types.ts';
import { nameOf, healthy } from '../engine/shared.ts';
import {
  hms,
  actorOf,
  targetCount,
  TARGETING,
  nightmareRedirect,
  ST,
  works,
  type Task,
} from '../rules/shared.ts';
import { withVerdict } from '../eligibility.ts';
import { choiceSpec } from './choices.ts';
import { fearedVisits } from './feared-visits.ts';
import { pickVerdict } from './pick-verdict.ts';

import { select, none } from './fields.ts';
// Marks each option with why this ability can't choose the player.
function pickJudge(g: Game, t: Task, p: Player | null) {
  const s = hms(g);
  const landing =
    t.role !== 'nightmare' && p && s.nightmare?.bound === p.id
      ? nightmareRedirect(g)
      : undefined;
  const spec = p && p.id !== ST ? choiceSpec(g, t) : null;
  return (o: Option) => {
    const q = g.players.find((x) => x.id === o.value);
    return q && q.id !== landing
      ? withVerdict(o, pickVerdict(g, t, q, spec))
      : o;
  };
}
// What a Nightmare who haunts the acting player does to their visit.
function nightmareNotes(g: Game, p: Player | null, notes: string[]) {
  const n = hms(g).nightmare;
  if (!n || n.bound !== p?.id) return;
  const redirect = nightmareRedirect(g);
  if (redirect)
    notes.push(
      `The Nightmare (${nameOf(g, n.player)}) sends this visit to ${nameOf(g, redirect)} tonight. The player isn’t told.`,
    );
  else if (!n.used)
    notes.push(
      `The Nightmare (${nameOf(g, n.player)}) haunts this player and may redirect their visit once on a later night.`,
    );
}
/**
 * The players a task's sent choice names, '' for each it leaves out. Tonight's
 * Nightmare redirect replaces the first pick (a pass stays a pass), or for a
 * Werewolf the one in the slot the Nightmare chose.
 */
export function chosenTargets(g: Game, t: Task) {
  const s = hms(g);
  const choice = g.nightChoices?.[t.key];
  const p = t.player ? actorOf(g, t.player) : null;
  const count = targetCount(t.role, g, p);
  const chosen = [choice?.target, choice?.target2, choice?.target3]
    .slice(0, count)
    .map((id) => id ?? '');
  const redirect = nightmareRedirect(g);
  const slot = Math.min((s.nightmareRedirectSlot ?? 1) - 1, count - 1);
  if (
    count &&
    t.role !== 'nightmare' &&
    s.nightmare?.bound === p?.id &&
    redirect &&
    chosen[slot] &&
    !choice?.pass
  )
    chosen[slot] = redirect;
  return chosen;
}
export function hmsNightFields(g: Game, t: Task, ps: Option[]) {
  const s = hms(g);
  const choice = g.nightChoices?.[t.key];
  const fields: Field[] = [];
  const notes: string[] = [];
  const r = t.role;
  const p = t.player ? actorOf(g, t.player) : null;
  // Players this ability can't choose are greyed out with the reason.
  // Where tonight's Nightmare redirect lands is never greyed out: the haunted
  // player didn't choose it.
  const judged = pickJudge(g, t, p);
  // What the player Wukong visited would learn is about that player alone.
  const targets = (
    t.lesson ? ps.filter((o) => o.value === choice?.target) : ps
  ).map(judged);
  // Lines the Storyteller's page says in its own way.
  const known: string[] = [];
  const say = (line: string) => {
    known.push(line);
    notes.push(line);
  };
  if (p && p.id !== ST)
    say(
      healthy(p)
        ? 'Acting player is healthy.'
        : 'Acting player is feared or drunk: their ability fails, but you may still give (false) information.',
    );
  if (p && healthy(p) && !works(g, t, p))
    notes.push(
      t.lesson
        ? 'The visit failed, so you choose what they learn from it.'
        : `They gained this ability ${t.from ? 'on a visit that failed' : 'while they were impaired'}, so it fails whenever they use it.`,
    );
  if (p && p.id !== ST) rulesFor(g).curseNotes?.(p, notes);
  if (p?.role === 'lostsoul')
    notes.push(
      `${p.name} is a Lost Soul acting as the ${role(r)?.name} without knowing it.`,
    );
  const count = targetCount(r, g, p);
  const chosen = chosenTargets(g, t);
  if (count) {
    const once =
      [
        'gravedigger',
        'priest',
        'necromancer',
        'medium',
        'exorcist',
        'hexer',
        'wukong',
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
          none.concat(targets),
          chosen[i],
        ),
      );
    if (TARGETING.includes(r) && r !== 'nightmare') nightmareNotes(g, p, notes);
  }
  // Whoever visits the player Phobos sits on is feared first.
  const visited = [
    ...chosen,
    ...(choice?.guesses ?? []).map((x) => x.player),
  ].map((id) => (p && rulesFor(g).redirect?.(g, p, r, id)?.id) || id);
  const feared =
    p &&
    !t.lesson &&
    fearedVisits(g, p, r).find((x) => visited.includes(x.target));
  if (feared)
    notes.push(
      `${p.name} is feared by ${feared.by} for visiting ${nameOf(g, feared.target)}, so their ability fails or gives false information.`,
    );
  if (choice?.pass) say('The player passed.');
  rulesFor(g).nightFields(g, t, ps, fields, notes, chosen);
  // A Dreameater's guess names a player the way a pick does.
  for (const f of fields)
    if (r === 'dreameater' && /^g\d+player$/.test(f.key))
      f.options = f.options?.map(judged);
  if (choice && count && !choice.pass)
    say(
      `Player selected ${chosen.map((id) => nameOf(g, id ?? '')).join(', ')}.`,
    );
  return {
    fields,
    notes: notes.filter(
      (line) => !known.includes(line) && !line.startsWith('Calculated: '),
    ),
    description: notes.join(' '),
  };
}
