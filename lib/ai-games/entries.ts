// The events of an AI game in words. The Markdown log, the page of a finished
// game and the page of a running one all show these entries, so a game reads
// the same everywhere.
import { STYLE_PARTS } from '../game/storyteller/styles.ts';
import { curseDef as curseOf, role as roleOf } from '../game/types.ts';
import { TELL_TEXT } from '../game/cpu/tells.ts';
import type { Archetype, HunchKind, Skill } from '../game/cpu/types.ts';
import {
  CHECKS,
  type Effect,
  type MatchEvent,
  type TellerChoice,
  type TellerOption,
  type Weighed,
} from './events.ts';
import { capital } from './figures.ts';

export type Side = 'good' | 'evil' | 'neutral';
/** Who sits where, with what they were dealt and how they play. */
export type LogSeat = {
  id: string;
  seat: number;
  name: string;
  avatar: string;
  role: string;
  curse: string;
  side: Side;
  /** Who an Executioner is to doom or a Guardian to protect, or ''. */
  charge: string;
  archetype: Archetype;
  skill: Skill;
  /** How often they follow a hunch. None for a player of a game from before
   * there were hunches, whose figure is `randomness`. */
  hunches?: number | null;
  randomness: number;
};
type Leaning = Pick<LogSeat, 'hunches' | 'randomness'>;
/** Whether these players follow hunches or, in an older game, chance. The two
 * are never one figure. */
export const leaningName = (seats: readonly Leaning[]) =>
  seats.some((s) => typeof s.hunches === 'number') ? 'Hunches' : 'Randomness';
/** How often a player does not take the option they think best. */
export const leaning = (s: Leaning) =>
  typeof s.hunches === 'number'
    ? `${s.hunches}% hunches`
    : `${s.randomness}% random`;

/** What the log can be filtered by. Headings and clocks belong to none. */
export const KINDS = {
  teller: 'Storyteller',
  ability: 'Ability',
  talk: 'Talk',
  vote: 'Vote',
  check: 'Rule check',
  death: 'Death',
  belief: 'Beliefs',
} as const;
export type EntryKind = keyof typeof KINDS;
export type Entry = {
  /** The event it tells, and the ones it takes in. */
  n: number;
  with?: number[];
  at: number;
  /** A night or a day begins. */
  heading?: true;
  kind: EntryKind | null;
  who: string;
  /** What they do; `said` is what comes of it. */
  did: string;
  said: string;
  why?: string;
  choice?: Weighed;
  options?: TellerOption[];
  /** The style scored them, so each has its parts. */
  scored?: boolean;
  table?: { head: string[]; rows: string[][] };
  /** A rule that did not hold. */
  failed?: true;
};

const TELLER = 'AI Storyteller';
export const roleName = (id: string) => roleOf(id)?.name ?? id;
export const curseName = (id: string) => curseOf(id)?.name ?? id;
export const listed = (names: readonly string[]) =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
/** Table time as minutes and seconds, or hours too. */
export function clock(ms: number): string {
  const all = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const [h, m, s] = [
    Math.floor(all / 3600),
    Math.floor(all / 60) % 60,
    all % 60,
  ];
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
/** A length of time in words, such as "2 min 30 s". */
export function span(ms: number): string {
  const all = Math.max(0, Math.round(ms / 1000));
  const [h, m, s] = [
    Math.floor(all / 3600),
    Math.floor(all / 60) % 60,
    all % 60,
  ];
  return (
    [h && `${h} h`, m && `${m} min`, s && `${s} s`].filter(Boolean).join(' ') ||
    '0 s'
  );
}
const figure = (n: number | null | undefined) =>
  typeof n === 'number' ? n.toFixed(2) : '';
export const HUNCH_NAMES: Record<HunchKind, string> = {
  near: 'near miss',
  gut: 'gut feeling',
  first: 'first suspicion',
  follow: 'following the table',
  slip: 'slip of memory',
};
/** How a CPU's choice stood among the others: "Scored 0.44 among 4 legal choices." */
export function standing(c: Weighed): string {
  const legal = `${c.legal} legal ${c.legal === 1 ? 'choice' : 'choices'}`;
  if (c.hunch)
    return `A hunch (${HUNCH_NAMES[c.hunch.kind]}): scored ${figure(c.score)}, ${figure(c.hunch.cost)} below the best of ${legal}.`;
  if (!c.random) return `Scored ${figure(c.score)} among ${legal}.`;
  const score = c.score === null ? '' : ` Its score was ${figure(c.score)}.`;
  return `Drawn at random from ${legal}.${score}`;
}
/** The other choices it weighed, best first, or ''. */
export const passedOver = (c: Weighed): string =>
  c.considered.length
    ? `Also considered: ${c.considered
        .map((x) => `${x.label.replace(/[.]$/, '')} (${figure(x.score)})`)
        .join('; ')}.`
    : '';
/** The answers the AI Storyteller had, one row each, with the scores of a
 * style that gives them. */
export function answersTable(
  options: readonly TellerOption[],
  scored: boolean,
): { head: string[]; rows: string[][] } {
  if (!scored)
    return {
      head: ['Option', 'Given'],
      rows: options.map((o) => [o.label, o.chosen ? 'yes' : '']),
    };
  // What helps Evil is one figure, with no parts to it.
  if (!options.some((o) => o.parts))
    return {
      head: ['Option', 'Given', 'Score'],
      rows: options.map((o) => [
        o.label,
        o.chosen ? 'yes' : '',
        figure(o.score),
      ]),
    };
  const taken = options.some((o) => o.penalty);
  return {
    head: [
      'Option',
      ...STYLE_PARTS.map(capital),
      ...(taken ? ['Repeats'] : []),
      'Total',
    ],
    rows: options.map((o) => [
      o.label,
      ...STYLE_PARTS.map((p) => figure(o.parts?.[p])),
      ...(taken ? [o.penalty ? `-${figure(Math.abs(o.penalty))}` : ''] : []),
      figure(o.score),
    ]),
  };
}
const PARTS: Partial<Record<MatchEvent['phase'], string>> = {
  discussion: 'Discussion begins.',
  nomination: 'Nominations are open.',
  defense: 'The nominee may speak.',
  voting: 'The vote is open.',
  dayReview: 'Dusk.',
};
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const ended = (text: string) => (/[.!?]$/.test(text) ? text : text + '.');

type Vote = Extract<MatchEvent, { type: 'vote' }>;
type Telling = {
  name: (id: string) => string;
  seat: (id: string) => LogSeat | undefined;
};

function effectText(e: Effect, name: Telling['name']): string {
  switch (e.what) {
    case 'feared':
      return `${name(e.seat)} is feared.`;
    case 'cured':
      return `${name(e.seat)} is no longer feared.`;
    case 'cursed':
      return `${name(e.seat)} is now ${curseName(e.curse!)}.`;
    case 'uncursed':
      return `${name(e.seat)} is no longer ${curseName(e.curse!)}.`;
  }
}

function dayPart(e: MatchEvent & { type: 'phase' }): Entry | null {
  const base = { n: e.n, at: e.at, kind: null, who: '' };
  const lasts = e.timer ? `The clock runs for ${span(e.timer)}.` : '';
  if (e.phase === 'night' || e.phase === 'discovery')
    return {
      ...base,
      heading: true,
      did: `${e.phase === 'night' ? 'Night' : 'Day'} ${e.cycle}`,
      said: lasts,
    };
  const did = PARTS[e.phase];
  return did ? { ...base, did, said: lasts } : null;
}

function visit(
  e: MatchEvent & { type: 'visit' },
  { name }: Telling,
): Omit<Entry, 'n' | 'at'> {
  const as = `(${roleName(e.role)})`;
  const { targets, pick, hidden } = e;
  const what = !targets.length
    ? 'visits nobody'
    : `visits ${listed(targets.map(name))}`;
  return {
    kind: 'ability',
    who: name(e.seat),
    did: `${as} ${what}.`,
    said: [
      pick && `Picks ${curseOf(pick) ? curseName(pick) : roleName(pick)}.`,
      hidden === true && 'Nobody can detect the visit.',
      hidden === false && 'The visit can be detected.',
    ]
      .filter(Boolean)
      .join(' '),
    choice: e.choice,
  };
}

function telling(
  e: MatchEvent & { type: 'tell' },
  { name, seat }: Telling,
): Omit<Entry, 'n' | 'at'> {
  const [first] = e.sent;
  const one = e.seat || first?.seat || '';
  const holder = seat(one);
  const as = e.seat ? roleName(e.role) : holder ? roleName(holder.role) : '';
  const words = e.sent.map((s) =>
    s.seat === one || e.sent.length === 1
      ? `“${s.text}”`
      : `${s.seat === 'all' ? 'Everybody' : name(s.seat)} is told “${s.text}”`,
  );
  return {
    kind: 'teller',
    who: TELLER,
    did: first
      ? `tells ${name(one)}${as && ` (${as})`}:`
      : `settles ${name(e.seat)}’s ability (${as}).`,
    said: [
      ...words,
      e.true === undefined ? '' : e.true ? 'True.' : 'Not true.',
      e.impaired ? 'Their ability is not working.' : '',
      ...e.effects.map((x) => effectText(x, name)),
    ]
      .filter(Boolean)
      .join(' '),
    ...weighing(e.choice),
  };
}
/** How the AI Storyteller came to it. */
const weighing = (c?: TellerChoice) =>
  c && {
    why: c.of ? `${c.why} There were ${c.of}.` : c.why,
    scored: c.how === 'scored',
    ...(c.options.length && { options: c.options }),
  };

const CAUSES: Record<string, string> = {
  execution: 'executed',
  Vengeful: 'taken along by a Vengeful player',
  Hunter: 'taken along by the Hunter',
  'a declaration': 'killed by a declaration',
};
function causeText(cause: string): string {
  const [what, how] = cause.split(', ');
  const said = CAUSES[what] ?? `killed by the ${what}`;
  return how ? `${said}, because ${how}` : said;
}
/** Why somebody lived, from the engine's reason. */
function savedBy(reason?: string): string {
  if (reason === undefined) return '';
  if (reason === 'the killing ability is impaired')
    return 'The killing ability is not working.';
  if (reason === 'somebody dies in their place')
    return 'Somebody dies in their place.';
  // A Vengeful declaration on a player who is not Good: "they are Evil".
  if (reason.startsWith('they ')) return `But ${reason}.`;
  return `Saved by ${reason}.`;
}
function death(
  e: MatchEvent & { type: 'death' },
  { name }: Telling,
): Omit<Entry, 'n' | 'at'> {
  return {
    kind: 'death',
    who: name(e.seat),
    did: e.died ? 'dies.' : 'lives.',
    said: [
      e.died
        ? `${ended(causeText(e.cause).replace(/^./, (c) => c.toUpperCase()))}`
        : `Would have been ${ended(causeText(e.cause))} ${savedBy(e.spared)}`,
      e.feared && `${name(e.feared)}, beside them, is feared next night.`,
      e.haunt && `${name(e.haunt)} is taken along.`,
    ]
      .filter(Boolean)
      .join(' '),
    ...weighing(e.choice),
  };
}

function voteRow(v: Vote, { name }: Telling): string[] {
  const c = v.choice;
  return [
    name(v.seat),
    v.yes === null ? 'no answer' : v.yes ? 'yes' : 'no',
    clock(v.at),
    [figure(c.score), c.random ? '(random)' : c.hunch && '(hunch)']
      .filter(Boolean)
      .join(' '),
    c.why,
    c.considered.map((x) => `${x.label} (${figure(x.score)})`).join(', '),
  ];
}
function ballot(
  e: MatchEvent & { type: 'ballot' },
  votes: Vote[],
  t: Telling,
): Omit<Entry, 'n' | 'at'> {
  const { name } = t;
  const outcome = !e.passed
    ? 'Not enough.'
    : e.tied
      ? 'The day’s lead is tied.'
      : e.leader === e.target
        ? `${name(e.target)} leads the day’s votes.`
        : `${name(e.leader)} still leads the day’s votes.`;
  return {
    kind: 'vote',
    who: name(e.target),
    did: `gets ${e.count} ${e.count === 1 ? 'vote' : 'votes'}, ${e.needed} needed.`,
    said: [
      outcome,
      `Yes: ${listed(e.yes.map(name)) || 'nobody'}.`,
      `No: ${listed(e.no.map(name)) || 'nobody'}.`,
      e.silent.length && `No answer: ${listed(e.silent.map(name))}.`,
      e.spent.length &&
        `${listed(e.spent.map(name))} ${e.spent.length === 1 ? 'is' : 'are'} dead and had one vote left.`,
      e.swayed &&
        `${name(e.swayed.seat)}’s vote was taken by ${name(e.swayed.by)}.`,
    ]
      .filter(Boolean)
      .join(' '),
    with: votes.map((v) => v.n),
    ...(votes.length && {
      table: {
        head: ['Voter', 'Vote', 'At', 'Score', 'Why', 'Also considered'],
        rows: votes.map((v) => voteRow(v, t)),
      },
    }),
  };
}

function beliefs(
  e: MatchEvent & { type: 'beliefs' },
  { name }: Telling,
): Omit<Entry, 'n' | 'at'> {
  const chance = (x?: { seat: string; chance: number }) =>
    x ? `${name(x.seat)} (${figure(x.chance)})` : 'nobody';
  return {
    kind: 'belief',
    who: 'Everybody',
    did: 'thinks back on the day.',
    said: '',
    table: {
      head: ['Player', 'Suspects most', 'Then', 'Note'],
      rows: e.seats.map((s) => [
        name(s.seat),
        chance(s.top[0]),
        chance(s.top[1]),
        s.knows ? 'Knows the Horror: this is who the table suspects.' : '',
      ]),
    },
  };
}

/** Evil's whisper. Nobody else at the table knows of it. */
const pact = (
  e: MatchEvent & { type: 'pact' },
  { name }: Telling,
): Omit<Entry, 'n' | 'at'> => ({
  kind: 'talk',
  who: 'Evil',
  did: 'agrees who will claim what.',
  said: [
    ...e.plans.map(({ seat, roles: [first, ...rest] }) => {
      const other = rest.length
        ? `, or else the ${rest.map(roleName).join(' or the ')}`
        : '';
      return `${name(seat)}: the ${roleName(first)}${other}.`;
    }),
    'Known to Evil only.',
  ].join(' '),
});
/** What Evil settles in private after the first night. */
function plotted(
  { plan, told, again }: MatchEvent & { type: 'plot' },
  { name }: Telling,
): Omit<Entry, 'n' | 'at'> {
  const { push, danger, kill, claims, seats } = plan;
  return {
    kind: 'talk',
    who: listed(seats.map(name)),
    did: again ? 'share today’s plan.' : 'make a plan in private.',
    said: [
      ...told.map(({ seat, text }) => `${name(seat)}: “${text}”`),
      push && `They push for ${name(push)} to be executed.`,
      danger &&
        `${name(danger)} is in danger, so the others keep their distance.`,
      kill && `The Horror kills ${name(kill)} next, if it can.`,
      `They claim: ${listed(Object.entries(claims).map(([id, role]) => `${name(id)} the ${roleName(role)}`))}.`,
      'Known to them only.',
    ]
      .filter(Boolean)
      .join(' '),
  };
}
/** Who talks to whom in private. Everybody at the table can see that. */
function together(
  e: MatchEvent & { type: 'join' | 'refuse' | 'leave' },
  { name }: Telling,
): Omit<Entry, 'n' | 'at'> {
  const entry = (who: string, did: string) =>
    ({ kind: 'talk', who, did, said: '' }) as const;
  if (e.type === 'join')
    return {
      ...entry(
        name(e.seat),
        e.begins
          ? `takes ${listed(e.with.map(name))} aside.`
          : `joins ${listed(e.with.map(name))}.`,
      ),
      choice: e.choice,
    };
  if (e.type === 'refuse')
    return {
      ...entry(name(e.seat), `will not talk to ${name(e.by)} in private.`),
      choice: e.choice,
    };
  const who = listed(e.seats.map(name));
  return e.over || !e.left.length
    ? entry(who, 'end their private talk.')
    : entry(
        who,
        `leaves ${listed(e.left.map(name))}${e.left.length < 2 ? ', which ends their private talk' : ''}.`,
      );
}
function saying(
  e: MatchEvent & { type: 'say' },
  { name, seat }: Telling,
): Omit<Entry, 'n' | 'at'> {
  const lie = seat(e.seat);
  const honest =
    e.honest === undefined
      ? ''
      : e.claim?.kind === 'accuse'
        ? '(The reason is made up)'
        : e.honest
          ? '(Honest)'
          : `(Lie: ${lie?.name} is the ${roleName(lie?.role ?? '')})`;
  const to = e.to?.length ? ` to ${listed(e.to.map(name))} in private` : '';
  return {
    kind: 'talk',
    who: name(e.seat),
    did: e.claim ? `says${to}:` : `says nothing${to}.`,
    said: [
      e.text,
      honest,
      e.tell &&
        `${to ? 'They' : 'Everybody'} can see that ${name(e.seat)} ${TELL_TEXT[e.tell]}.`,
      e.differs &&
        `(Another story than ${listed(e.differs.to.map(name))} heard: “${e.differs.text}”)`,
      e.keeps && `Kept to themselves: ${e.keeps}`,
    ]
      .filter(Boolean)
      .join(' '),
    choice: e.choice,
  };
}

const DECLARES = {
  kill: ['declares a kill on', 'keeps their kill.'],
  pardon: ['pardons', 'pardons nobody.'],
  death: ['takes along', 'takes nobody along.'],
} as const;

function one(e: MatchEvent, t: Telling): Omit<Entry, 'n' | 'at'> | null {
  const { name } = t;
  switch (e.type) {
    case 'visit':
      return visit(e, t);
    case 'nominate':
      return {
        kind: 'vote',
        who: name(e.seat),
        did: `nominates ${e.target ? name(e.target) : 'nobody'}.`,
        said: '',
        choice: e.choice,
      };
    case 'vote':
      return {
        kind: 'vote',
        who: name(e.seat),
        did: `${e.yes === null ? 'gives no answer' : `votes ${e.yes ? 'yes' : 'no'}`} on ${name(e.target)}.`,
        said: '',
        choice: e.choice,
      };
    case 'declare': {
      const [does, does_not] = DECLARES[e.what];
      return {
        kind: 'ability',
        who: name(e.seat),
        did: e.target ? `${does} ${name(e.target)}.` : does_not,
        said: '',
        choice: e.choice,
      };
    }
    case 'join':
    case 'refuse':
    case 'leave':
      return together(e, t);
    case 'say':
      return saying(e, t);
    case 'pact':
      return pact(e, t);
    case 'plot':
      return plotted(e, t);
    case 'tell':
      return telling(e, t);
    case 'death':
      return death(e, t);
    case 'dawn':
      return {
        kind: 'death',
        who: 'Dawn.',
        did: e.died.length
          ? `${listed(e.died.map(name))} died in the night.`
          : 'Nobody died in the night.',
        said: '',
      };
    case 'ruling':
      return {
        kind: 'teller',
        who: TELLER,
        did: `rules on ${name(e.seat)}’s ${e.what}:`,
        said: `${name(e.target)} ${
          e.works
            ? e.what === 'kill'
              ? 'is to die.'
              : 'is pardoned.'
            : e.what === 'kill'
              ? 'lives. It does not work.'
              : 'is not pardoned. It does not work.'
        }`,
      };
    case 'execution':
      return {
        kind: 'vote',
        who: e.seat ? name(e.seat) : 'Nobody',
        did: 'is executed.',
        said: `${ended(e.seat ? 'They led the vote' : e.why.replace(/^./, (c) => c.toUpperCase()))}`,
      };
    case 'beliefs':
      return beliefs(e, t);
    case 'attempt':
      return {
        kind: 'check',
        who: name(e.seat),
        did: `${e.tried}.`,
        said: `${e.accepted ? 'Accepted' : 'Refused'}: ${ended(lower(e.happened))} ${
          e.ok ? 'As it should be.' : `It should have been ${e.expected}.`
        }`,
        ...(e.why && { why: e.why }),
        ...(!e.ok && { failed: true }),
      };
    case 'check':
      return {
        kind: 'check',
        who: 'A rule is broken:',
        did: `${lower(CHECKS[e.check])}.`,
        said: `${ended(e.found)} Step ${e.step} of this game repeats it.`,
        failed: true,
      };
    case 'end':
      return {
        kind: null,
        who: '',
        did:
          e.ending.kind === 'won'
            ? `${e.ending.winner === 'jester' ? 'The Jester' : capital(e.ending.winner)} wins.`
            : 'The game stopped moving.',
        said:
          e.ending.kind === 'won'
            ? ended(e.why.replace(/^./, (c) => c.toUpperCase()))
            : `${ended(e.ending.reason)} Last: ${e.ending.last}.`,
      };
    default:
      return null;
  }
}

/**
 * The events as entries, in order. The votes on a nominee are told with the
 * count that closes them; while a vote is open they stand by themselves.
 */
export function entriesOf(
  seats: readonly LogSeat[],
  events: readonly MatchEvent[],
): Entry[] {
  const known = new Map(seats.map((s) => [s.id, s]));
  const t: Telling = {
    seat: (id) => known.get(id),
    name: (id) => known.get(id)?.name ?? id,
  };
  const entries: Entry[] = [];
  let votes: Vote[] = [];
  const loose = () => {
    for (const v of votes) entries.push({ n: v.n, at: v.at, ...one(v, t)! });
    votes = [];
  };
  for (const e of events) {
    if (e.type === 'vote') {
      votes.push(e);
      continue;
    }
    if (e.type === 'ballot') {
      entries.push({ n: e.n, at: e.at, ...ballot(e, votes, t) });
      votes = [];
      continue;
    }
    // Votes stay together: a Breaker's try in the middle of a vote does not
    // take them apart.
    if (votes.length && e.type === 'phase') loose();
    if (e.type === 'phase') {
      const part = dayPart(e);
      if (part) entries.push(part);
      continue;
    }
    entries.push({ n: e.n, at: e.at, ...one(e, t)! });
  }
  loose();
  return entries.toSorted((a, b) => a.n - b.n);
}
