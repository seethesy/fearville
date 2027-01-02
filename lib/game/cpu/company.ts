// Whom a player talks to in private during Discovery. When their turn to
// speak comes they first choose where to be: at the open table, aside with
// somebody, in a conversation that is going on, or where they are. Everybody
// can see who stands with whom, and nobody has to talk to whoever asks.
import { knowsTeam } from './day.ts';
import { daysTogether } from './hearing.ts';
import { decide } from './hunch.ts';
import { atLeast } from './lore.ts';
import { ownTeam } from './pact.ts';
import { settledWith } from './plot.ts';
import { isDead, nameIn } from './record.ts';
import { decisive, list, trusted, untold } from './share.ts';
import { STYLES } from './style.ts';
import { topReason, type Thought } from './think.ts';
import type { Decision, Draw, Option, Room, Sight, Skill } from './types.ts';

export type Place =
  | { to: 'here' }
  | { to: 'table' }
  | { to: 'aside'; seat: string }
  | { to: 'room'; room: number };
type Ctx = Sight & {
  thought: Thought;
  draw: Draw;
  name: (id: string) => string;
};
type Wish = { score: number; why: string };

const pct = (n: number) => `${Math.round(n * 100)}%`;

/** How often two players have talked in private today. */
const today = ({ open, view, mind }: Sight, id: string) =>
  open.together.filter(
    (t) =>
      t.day === view.day && t.seats.includes(id) && t.seats.includes(mind.seat),
  ).length;

/** How much a player would like to talk to another in private. */
function wish(c: Ctx, id: string): Wish {
  const { mind, thought, open } = c;
  if (knowsTeam(c) && ownTeam(c, id)) return withTeam(c, id);
  const evil = thought.evil[id] ?? 0;
  let score =
    0.42 +
    STYLES[mind.cpu.archetype].aside +
    // Who happens to stand next to whom.
    0.2 * c.draw(`beside ${id}`) -
    0.25 * today(c, id);
  let why = `I would like to hear what ${c.name(id)} thinks.`;
  const role = thought.claims[id];
  if (!role && !isDead(open, id)) {
    score += 0.06;
    why = `${c.name(id)} has not told me what they are.`;
  }
  if (!knowsTeam(c) && mind.side !== 'neutral') {
    const reason = topReason(thought, id, evil > 0.5);
    score += 0.3 * (0.45 - evil);
    const left = trusted(c, thought).includes(id) && untold(c, [id]);
    if (left && (left.role || left.results)) {
      score += 0.2;
      why = `I trust ${c.name(id)}${reason ? `: ${reason}` : ''}, and there is something they should know.`;
    } else if (evil < 0.25)
      why = `I trust ${c.name(id)}${reason ? `: ${reason}` : ''}.`;
    else if (evil > 0.6 && atLeast(mind.cpu.skill, 'Casual')) {
      score -= 0.15;
      why = `I want to see how ${c.name(id)} answers me.`;
    }
  }
  return { score, why };
}

/** What each skill minds about being seen with somebody of its team again. */
const SEEN: Record<Skill, number> = {
  New: 0,
  Casual: 0.15,
  Skilled: 0.25,
  Expert: 0.32,
};
/**
 * How much Evil would like to talk to its own. There is a plan to make every
 * day, and everybody sees who stands together.
 */
function withTeam(c: Ctx, id: string): Wish {
  const { mind, open, view } = c;
  const { archetype, skill } = mind.cpu;
  if (settledWith(c, [id]))
    return {
      score: 0.05,
      why: `${c.name(id)} and I have settled what we do today.`,
    };
  // On the first day there is little to add to what they agreed at night.
  const need = view.day > 1 ? 0.28 : 0.14;
  const days = daysTogether(open, mind.seat, id);
  const hot = mind.plot?.danger === id && atLeast(skill, 'Casual');
  return {
    score:
      0.42 +
      STYLES[archetype].aside +
      0.2 * c.draw(`beside ${id}`) +
      need -
      SEEN[skill] * days -
      (hot ? 0.15 : 0),
    why: `${c.name(id)} is on my side, and we should agree on what to do.${
      days && atLeast(skill, 'Casual')
        ? ' We have been seen together before.'
        : ''
    }`,
  };
}

function places(c: Ctx): Option<Place>[] {
  const { mind, open } = c;
  const mine = open.rooms.find((r) => r.seats.includes(mind.seat));
  const style = STYLES[mind.cpu.archetype];
  const said = (lines: readonly { by: string; day: number }[]) =>
    lines.filter((s) => s.by === mind.seat && s.day === c.view.day).length;
  const left = untold(c, null);
  const speaksUp =
    mind.side === 'good' && decisive(c) && (left.role || left.results);
  const options: Option<Place>[] = [
    {
      value: mine ? { to: 'table' } : { to: 'here' },
      label: 'the open table',
      score:
        0.56 -
        style.aside +
        0.2 * c.draw('table') -
        0.12 * said(open.spoken) -
        (mine ? 0.06 : 0) +
        (speaksUp ? 0.4 : 0),
      why: speaksUp
        ? 'The next vote can end the game, so everybody should hear what I know.'
        : 'Everybody should hear what I have to say.',
    },
  ];
  if (mine) options.push(staying(c, mine));
  const busy = new Set(open.rooms.flatMap((r) => r.seats));
  for (const { id } of open.seats)
    if (id !== mind.seat && !busy.has(id))
      options.push({
        value: { to: 'aside', seat: id },
        label: `${c.name(id)}, in private`,
        ...wish(c, id),
        on: [id],
      });
  for (const room of open.rooms)
    if (room !== mine) options.push(joining(c, room));
  return options;
}
/** To go on with a conversation: worth it until they have said their piece. */
function staying(c: Ctx, room: Room): Option<Place> {
  const { mind } = c;
  const here = mind.heard.filter((s) => s.day === c.view.day);
  // The lines since this player last spoke in it.
  const last = here.findLastIndex((s) => s.by === mind.seat);
  const answers = here
    .slice(last + 1)
    .some((s) => room.seats.every((id) => s.with.includes(id)));
  const mine = here.filter(
    (s) => s.by === mind.seat && room.seats.every((id) => s.with.includes(id)),
  ).length;
  const others = room.seats.filter((id) => id !== mind.seat).map(c.name);
  return {
    value: { to: 'here' },
    label: `${list(others)}, still`,
    score: (answers ? 0.95 : 0.6) - 0.15 * mine,
    why: answers ? 'They spoke to me, so I answer.' : 'We are not done.',
  };
}
function joining(c: Ctx, room: Room): Option<Place> {
  const wishes = room.seats.map((id) => wish(c, id));
  const score = wishes.reduce((n, w) => n + w.score, 0) / wishes.length;
  return {
    value: { to: 'room', room: room.id },
    label: `${list(room.seats.map(c.name))}, in private`,
    // The more people stand together, the less it is worth to be one of them.
    score:
      score -
      0.07 * (room.seats.length - 1) +
      (c.mind.cpu.archetype === 'Follower' ? 0.08 : 0),
    why: `I want to know what ${list(room.seats.map(c.name))} are talking about.`,
    on: room.seats,
  };
}

const context = (sight: Sight, thought: Thought, draw: Draw): Ctx => ({
  ...sight,
  thought,
  draw,
  name: nameIn(sight.open),
});
/** Where a player goes when their turn to speak comes. */
export const placeDecision = (
  sight: Sight,
  thought: Thought,
  draw: Draw,
): Decision<Place> => {
  // Some days a Breaker stands alone.
  const alone = draw('alone') < 0.3;
  return decide(sight, thought, draw, (s, t) => places(context(s, t, draw)), {
    odd: (o) => (alone && o.value.to === 'table' ? 0.6 : 0),
  });
};

/** Whether a player goes along with somebody who wants a word in private. */
export function answerDecision(
  sight: Sight,
  thought: Thought,
  draw: Draw,
  by: string,
): Decision<boolean> {
  return decide(sight, thought, draw, (s, t) => {
    const c = context(s, t, draw);
    const evil = t.evil[by] ?? 0;
    const able = atLeast(s.mind.cpu.skill, 'Casual');
    const wary = able && !knowsTeam(s) && evil > 0.55;
    const { score, why } = wish(c, by);
    const no = wary ? 0.5 + 0.5 * (evil - 0.4) : 0.38;
    return [
      { value: true, label: 'yes', score, why, on: [by], tone: 'for' },
      {
        value: false,
        label: 'no',
        score: no,
        why: wary
          ? `I do not trust ${c.name(by)}: I think they are Evil (${pct(evil)}).`
          : 'I would rather hear what the whole table says.',
        on: [by],
      },
    ];
  });
}
