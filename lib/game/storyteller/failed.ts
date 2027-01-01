// What the AI Storyteller tells a player whose ability fails: every answer
// the rules allow, weighed by what it does for Evil (evil.ts). The best is
// often false and sometimes the truth, and none is of a kind that would show
// the lie (blend.ts). When Evil is far ahead it is the truth, wherever one can
// be told.
import { alignment } from '../engine/shared.ts';
import {
  apothecaryAnswer,
  bodyDoubleFor,
  carpenterGap,
  detectiveAnswer,
  exorcistAnswer,
  judgeAnswer,
  mayorGoodRoles,
  morticianFinds,
  neighborClueHolds,
  pairClueHolds,
  seenVisitors,
  trackedVisits,
} from '../hof.ts';
import { seatNeighbors, seats, type Task } from '../hms.ts';
import { registersEvil, TARGETING } from '../rules/shared.ts';
import { CURSES, role, type Player, type RoleDef } from '../types.ts';
import {
  curseKind,
  howMany,
  kindToTell,
  usualAnswers,
  wentTo,
} from './blend.ts';
import type { StepFields } from './effects.ts';
import {
  evilFarAhead,
  finalists,
  holds,
  oneOf,
  suspicion,
  weigh,
  type FavorSettings,
  type Note,
  type Option,
  type Table,
  type Weighed,
} from './evil.ts';

/** An answer with the fields that give it. */
export type Answer = Option & {
  fields: StepFields;
  /** What sort of thing it says, where a lie could be told by that. */
  kind?: string;
};
/** What was weighed for a failed ability, and why the pick went as it did. */
export type FailedChoice = {
  /** Best first. */
  weighed: (Answer & Weighed)[];
  /** The seed draws one of these. */
  from: string[];
  /** Evil is far ahead, so the answers are the true ones. */
  eased: boolean;
  /**
   * The pick keeps to answers of one kind, so that a lie looks like the truth:
   * how many of them there were, and how often a working ability says such a
   * thing, out of 1.
   */
  like?: { of: number; usual: number };
};

type Asked = {
  t: Table;
  me: Player;
  /** The players the ability was used on, as its player chose them. */
  chosen: Player[];
  /** The same players, or a Body Double who stands in for one. */
  reached: Player[];
  /** The roles of the script this table could hold. */
  script: RoleDef[];
  /** A lie must not show, so a quiet one is worth telling too. */
  hide: boolean;
};
const name = (id: string) => role(id)?.name ?? id;
const note = (points: number, text: string): Note => ({ points, text });

// ---------------------------------------------------- one ability at a time

/**
 * What this player was told before of the same two players, or of each of
 * them, as the card of the message holds it.
 */
function toldOfPair({ t, me, chosen }: Asked) {
  const ids = chosen.map((p) => p.id);
  const pairs = t.g.messages.flatMap((m) => {
    if (m.to !== me.id || !m.card) return [];
    const [who, answer] = m.card.parts;
    return who?.kind === 'players' &&
      who.players.length === 2 &&
      answer?.kind === 'answer'
      ? [{ of: who.players.map((p) => p.id), said: answer.text }]
      : [];
  });
  return {
    same: pairs
      .filter((x) => x.of.every((id) => ids.includes(id)))
      .map((x) => x.said),
    /** Players an earlier No spoke for. */
    cleared: pairs.filter((x) => x.said === 'No').flatMap((x) => x.of),
  };
}

function detective(a: Asked): Answer[] {
  const { t, chosen, reached } = a;
  const before = toldOfPair(a);
  const truth = detectiveAnswer(t.g, reached[0], reached[1]);
  return ['Yes', 'No'].map((said) => ({
    id: said,
    label: said,
    fields: { info: said },
    truth: said === truth,
    notes: chosen.flatMap((p) =>
      suspicion(t, p.id, said === 'Yes' ? 0.6 : -0.6),
    ),
    ...((before.same.some((x) => x !== said) ||
      (said === 'Yes' &&
        chosen.every((p) => before.cleared.includes(p.id)))) && {
      clash: 'they were told otherwise before',
    }),
  }));
}

function judge(a: Asked): Answer[] {
  const { t, chosen, reached } = a;
  const { same } = toldOfPair(a);
  const truth = judgeAnswer(t.g, reached[0], reached[1]);
  // An Amnesiac is told the bare answer.
  const words = {
    Yes: ['Yes', 'The same alignment'],
    No: ['No', 'Different alignments'],
  };
  return (['Yes', 'No'] as const).map((said) => ({
    id: said,
    label: said === 'Yes' ? 'The same alignment' : 'Different alignments',
    fields: { info: said },
    truth: said === truth,
    // Most pairs are both Good, so "the same" speaks for both of them.
    notes: chosen.flatMap((p) =>
      suspicion(t, p.id, said === 'No' ? 0.5 : -0.5),
    ),
    ...(same.some((x) => !words[said].includes(x)) && {
      clash: 'they were told otherwise before',
    }),
  }));
}

function lamplighter({ t, chosen: [asked], reached: [met] }: Asked): Answer[] {
  const truth = apothecaryAnswer(met);
  const side = alignment(asked);
  const who = t.name(asked.id);
  return ['Yes', 'No'].map((said) => {
    const notes: Note[] = [];
    if (side === 'good')
      notes.push(
        said === truth
          ? note(-0.3, `it shows whether ${who} can be believed tonight`)
          : note(
              0.5,
              said === 'Yes'
                ? `it casts doubt on what ${who} learned tonight`
                : `it has ${who}’s failed ability believed`,
            ),
      );
    else if (side === 'evil')
      notes.push(
        said === 'Yes'
          ? note(0.5, `it makes ${who} look like somebody Evil has frightened`)
          : note(-0.1, `it leaves ${who} without that excuse`),
      );
    return {
      id: said,
      label: said,
      fields: { info: said },
      kind: said,
      truth: said === truth,
      notes,
    };
  });
}

/** Living players somebody could have met tonight, by name. */
const others = ({ t, me }: Asked, except: Player) =>
  t.g.players.filter(
    (p) => p.publicAlive && !p.departed && p.id !== me.id && p.id !== except.id,
  );
/** The answers that name whom somebody met: the truth, each player, nobody. */
function meetings(
  a: Asked,
  met: string[],
  weighed: (ids: string[]) => Pick<Answer, 'notes' | 'clash' | 'kind'>,
): Answer[] {
  const { t, chosen } = a;
  const names = (ids: string[]) => ids.map(t.name).join(', ');
  const truth = names(met);
  const answers: Answer[] = [
    {
      id: '',
      label: truth || 'Nobody',
      fields: {},
      truth: true,
      ...weighed(met),
    },
    ...others(a, chosen[0])
      .filter((p) => p.name !== truth)
      .map((p) => ({
        id: p.id,
        label: p.name,
        fields: { info: p.name },
        ...weighed([p.id]),
      })),
  ];
  if (met.length)
    answers.push({
      id: 'nobody',
      label: 'Nobody',
      fields: { info: 'nobody' },
      ...weighed([]),
    });
  return answers;
}

function watchman(a: Asked): Answer[] {
  const { t, me, chosen, reached, script, hide } = a;
  const watched = chosen[0];
  const dies = t.dying.has(watched.id);
  const canHide = script.some((r) => r.id === 'wraith');
  const seen = seenVisitors(t.g, reached[0].id, me.id);
  return meetings(a, seen, (ids) => ({
    notes:
      hide && seen.length && !ids.length
        ? [note(0.3, 'it hides who was there')]
        : ids.flatMap((id) => suspicion(t, id, dies ? 0.8 : 0.25)),
    kind: howMany(ids),
    ...(dies &&
      !ids.length &&
      !canHide && { clash: `${watched.name} dies, so somebody was there` }),
  }));
}

function tracker(a: Asked): Answer[] {
  const { t, chosen, reached } = a;
  const followed = chosen[0];
  // Where a role that visits nobody is said to have gone, or one that does is
  // said to have stayed in, their own word stands against the answer.
  const acts = TARGETING.includes(t.covers.get(followed.id) ?? followed.role);
  return meetings(a, trackedVisits(t.g, reached[0].id), (ids) => {
    const kind = wentTo(ids, t.dying);
    if (kind === 'dying')
      return { kind, notes: suspicion(t, followed.id, 0.8) };
    const fits = acts === ids.length > 0;
    return { kind, notes: suspicion(t, followed.id, fits ? -0.2 : 0.35) };
  });
}

function mortician(a: Asked): Answer[] {
  const { t, me, reached, script } = a;
  const { g } = t;
  const found = morticianFinds(g, reached[0].id, me.id).roles;
  const covered = new Map([...t.covers].map(([seat, id]) => [id, seat]));
  const weighRole = (r: RoleDef): Note => {
    const held = g.players.find((p) => holds(p, r.id));
    const evil = r.team === 'demon' || r.team === 'minion';
    if (evil && held)
      return note(
        r.team === 'demon' ? -1.2 : -0.8,
        `it shows that the ${r.name} is in play`,
      );
    if (evil)
      return note(
        r.team === 'demon' ? 0.5 : 0.35,
        `it has them look for a ${r.name} who is not in play`,
      );
    const liar = covered.get(r.id);
    if (liar)
      return note(
        0.8,
        `it bears out that ${t.name(liar)}, who is Evil, is the ${r.name}, as they say`,
      );
    if (g.bluffs.includes(r.id))
      return note(0.6, `it makes room for the ${r.name}, one of Evil’s masks`);
    return held
      ? note(-0.3, `it speaks for ${t.name(held.id)}, the real ${r.name}`)
      : note(0.1, `it names a ${r.name} nobody is`);
  };
  const byName = (n: string) => script.find((r) => r.name === n);
  return [
    {
      id: '',
      label: found.join(', ') || 'None',
      fields: {},
      kind: howMany(found),
      truth: true,
      notes: found.flatMap((n) => {
        const r = byName(n);
        return r ? [weighRole(r)] : [];
      }),
    },
    ...script
      .filter((r) => found.length !== 1 || r.name !== found[0])
      .map((r) => ({
        id: r.id,
        label: r.name,
        fields: { info: r.name },
        kind: 'one',
        notes: [weighRole(r)],
        ...(holds(me, r.id) && { clash: 'they know their own visits' }),
      })),
    ...(found.length
      ? [
          {
            id: 'none',
            label: 'None',
            fields: { info: 'none' },
            kind: 'none',
            notes: [note(0.2, 'it hides who came to them')],
          },
        ]
      : []),
  ];
}

function carpenter({ t }: Asked): Answer[] {
  const { g } = t;
  const table = seats(g);
  const gap = carpenterGap(g);
  const most = Math.floor(table.length / 2);
  return Array.from({ length: most }, (_, i) => i + 1).map((n) => {
    const pairs = table.flatMap((p, i) =>
      n * 2 === table.length && i >= n
        ? []
        : [[p, table[(i + n) % table.length]]],
    );
    const good = pairs.filter((x) => x.every((p) => !registersEvil(g, p)));
    const notes =
      n === gap
        ? [note(-0.6, 'it shows how near two Evil players sit')]
        : [
            note(
              0.3 + (0.3 * good.length) / pairs.length,
              `it has them search among ${good.length} pairs with nobody Evil`,
            ),
            ...(gap !== null && n > gap
              ? [note(0.3, `it clears the Evil players who sit ${gap} apart`)]
              : []),
          ];
    return {
      id: String(n),
      label: `${n} ${n === 1 ? 'seat' : 'seats'} apart`,
      fields: { info: String(n) },
      kind: String(n),
      truth: n === gap,
      notes,
    };
  });
}

/** Every way to take three roles, in the order given. */
function* threes(ids: string[]) {
  for (const [i, a] of ids.entries())
    for (const [j, b] of ids.slice(i + 1).entries())
      for (const c of ids.slice(i + j + 2)) yield [a, b, c];
}
function mayor({ t, me, script }: Asked): Answer[] {
  const { g } = t;
  const real = mayorGoodRoles(g, me);
  const liars = new Map([...t.covers].map(([seat, id]) => [id, seat]));
  const about = (id: string): Note => {
    const liar = liars.get(id);
    if (liar)
      return note(
        1,
        `it bears out that ${t.name(liar)}, who is Evil, is the ${name(id)}, as they say`,
      );
    if (g.bluffs.includes(id))
      return note(0.5, `the ${name(id)} is one of Evil’s masks`);
    if (real.includes(id))
      return note(-0.35, `the ${name(id)} is a real Good player`);
    return note(0.15, `nobody is the ${name(id)}`);
  };
  const villagers = script.filter((r) => r.team === 'townsfolk');
  const notes = new Map(villagers.map((r) => [r.id, about(r.id)]));
  return [...threes(villagers.map((r) => r.id))].map((ids) => {
    const good = ids.filter((id) => real.includes(id));
    const mask = ids.find((id) => !good.slice(0, 2).includes(id))!;
    const [good1, good2] = ids.filter((id) => id !== mask);
    return {
      id: ids.join('+'),
      label: ids.map(name).join(', '),
      fields: { good1, good2, mask },
      kind: `${good.length} real`,
      truth: good.length === 2 && g.bluffs.includes(mask),
      notes: [
        ...ids.map((id) => notes.get(id)!),
        // Somebody has to own up to one of them, or the list looks made up.
        ...(good.length ? [] : [note(-0.8, 'nobody real would answer to it')]),
      ],
      ...(ids.some((id) => holds(me, id)) && {
        clash: 'they know their own role',
      }),
    };
  });
}

function exorcist({ t, chosen: [asked], reached: [met] }: Asked): Answer[] {
  const actual = exorcistAnswer(t.g, met);
  const known = CURSES.find((c) => c.id === actual && !c.hidden);
  const who = t.name(asked.id);
  const good = alignment(asked) === 'good';
  return ['none', ...CURSES.map((c) => c.id)].map((id) => {
    const curse = CURSES.find((c) => c.id === id);
    const notes: Note[] = [];
    // Only Villagers carry a curse, so a curse speaks for its player.
    if (curse) notes.push(...suspicion(t, asked.id, -0.7));
    else if (good && actual !== 'none')
      notes.push(note(0.3, `it leaves ${who}’s curse unnoticed`));
    return {
      id,
      label: curse ? curse.name : 'No curse',
      fields: { info: id },
      kind: curseKind(id),
      truth: id === actual,
      notes,
      // A Good player would say at once that they never had, or still have, a
      // curse they can see. An Evil one plays along.
      ...(good &&
        id !== actual &&
        (known || (curse && !curse.hidden)) && {
          clash: `${who} would know better`,
        }),
    };
  });
}

function librarian({ t, me, script }: Asked): Answer[] {
  const table = seats(t.g).filter((q) => q.id !== me.id);
  const villagers = script.filter((r) => r.team === 'townsfolk');
  const evil = (p: Player) => alignment(p) === 'evil';
  return table.flatMap((a, i) =>
    table.slice(i + 1).flatMap((b) =>
      villagers.map((r) => ({
        kind: `${evil(a) && evil(b) ? 'both' : evil(a) || evil(b) ? 'one' : 'none'} Evil`,
        id: `${[a.id, b.id].sort().join('+')}/${r.id}`,
        label: `One of ${a.name} and ${b.name} is the ${r.name}`,
        fields: { target: a.id, target2: b.id, reveal: r.id },
        truth: pairClueHolds(a, b, r.id),
        notes: oneOf(t, [a.id, b.id], r.id),
        ...(holds(me, r.id) && { clash: 'they know their own role' }),
      })),
    ),
  );
}

function teacher({ t, me, script }: Asked): Answer[] {
  const near = seatNeighbors(t.g, me);
  const ids = near.map((q) => q.id).sort();
  return script.map((r) => ({
    id: `${ids.join('+')}/${r.id}`,
    label: `One of ${near.map((q) => q.name).join(' and ')} is the ${r.name}`,
    fields: { reveal: r.id },
    kind: r.team,
    truth: neighborClueHolds(near, r.id),
    notes: oneOf(t, ids, r.id),
    ...(holds(me, r.id) && { clash: 'they know their own role' }),
  }));
}

const ANSWERS: Record<string, (a: Asked) => Answer[]> = {
  detective,
  judge,
  apothecary: lamplighter,
  watchman,
  tracker,
  mortician,
  carpenter,
  mayor,
  exorcist,
  hoflibrarian: librarian,
  teacher,
};

/**
 * Every answer a failed ability may be given now, weighed, and those the seed
 * draws from. Null for an ability that tells its player nothing. `fields` is
 * the player's own choice; `script` the roles this table could hold; `roll` a
 * number from 0 to 1 by the seed, for the kind of answer.
 */
export function failedChoice(
  t: Table,
  task: Task,
  me: Player,
  fields: StepFields,
  script: RoleDef[],
  settings: FavorSettings,
  roll = 0,
): FailedChoice | null {
  const answers = ANSWERS[task.role];
  if (!answers) return null;
  const { g } = t;
  const chosen = [fields.target, fields.target2].flatMap((id) =>
    g.players.filter((p) => p.id === id),
  );
  const reached = chosen.map((p) => bodyDoubleFor(g, me, task.role, p.id) ?? p);
  const hide = !!settings.blend;
  const all = answers({ t, me, chosen, reached, script, hide });
  const lie = settings.lie
    ? [note(settings.lie, 'it is false, so it may lead them astray')]
    : [];
  const weighed = weigh(
    all.map((o) => (o.truth ? o : { ...o, notes: [...o.notes, ...lie] })),
  ) as (Answer & Weighed)[];
  const eased =
    evilFarAhead(g, settings) && weighed.some((o) => o.truth && !o.clash);
  const from = (list: readonly Weighed[]) =>
    finalists(list, settings.close).map((o) => o.id);
  if (eased)
    return { weighed, from: from(weighed.filter((o) => o.truth)), eased };
  const fair = weighed.filter((o) => o.kind && !o.clash);
  const usual =
    hide && fair.length
      ? usualAnswers(task.role, g, me, {
          dies: chosen.some((p) => t.dying.has(p.id)),
          dying: t.dying,
          real: weighed.find((o) => o.truth)?.kind,
        })
      : null;
  const kind = usual && kindToTell(fair, usual, settings.blend!, roll);
  if (!kind) return { weighed, from: from(weighed), eased };
  const like = fair.filter((o) => o.kind === kind);
  return {
    weighed,
    from: from(like),
    eased,
    like: { of: like.length, usual: usual[kind] },
  };
}
