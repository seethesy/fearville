// What the AI Storyteller did in one turn, as events: what it told whom,
// whether it is so, every answer it could have given and how each scored.
// Only an AI game is read this way. A real game keeps none of it, so nothing
// here is reachable from the live table's own code.
import { candidate, healthy, tasks } from '../game/engine.ts';
import { pendingDeath, preventedBy } from '../game/hms.ts';
import { clueOptions, propositionText } from '../game/storyteller/clues.ts';
import {
  propose,
  rankedClues,
  type DirectorState,
  type Draws,
  type Proposal,
} from '../game/storyteller/director.ts';
import type { PublicRecord } from '../game/cpu/types.ts';
import type { Step } from '../game/storyteller/effects.ts';
import type { Said, Weighed } from '../game/storyteller/evil.ts';
import {
  NEUTRAL_POLICY,
  type Feature,
  type FeatureValue,
  type ScoredClue,
} from '../game/storyteller/score.ts';
import { STYLE_PARTS } from '../game/storyteller/styles.ts';
import { role, type Game, type Player } from '../game/types.ts';
import type { Effect, EventBody, TellerChoice } from './events.ts';

/** Abilities that end in an answer, which is then so or not. */
const ANSWERS = [
  'hoflibrarian',
  'teacher',
  'carpenter',
  'mayor',
  'detective',
  'judge',
  'apothecary',
  'watchman',
  'tracker',
  'mortician',
  'exorcist',
];
const CLUES = ['hoflibrarian', 'teacher'];
/** Healthy abilities with a part the rules leave to the Storyteller. */
const OPEN: Record<string, string> = {
  mayor: 'Two of the Good roles in play and a Horror mask, drawn by the seed.',
  fractured: 'One of their two roles, drawn by the seed.',
};
/** What each reason behind a part of a score means. */
const MEANS: Record<string, string> = {
  'develops-thread': 'it carries on a story already begun',
  'reveals-thread': 'it settles a story already begun',
  'opens-comparison': 'it can be held against what somebody else was told',
  'repeats-pair': 'somebody else was told of the same two players',
  'thread-budget': 'its story has had its share of clues',
  'thread-spent': 'its story had a clue tonight already',
  'thread-limit': 'enough stories are open already',
  unrelated: 'it touches nothing told so far',
  'no-prior-evidence': 'nothing has been told yet that it could join',
  'already-known': 'they know it already',
  'already-public': 'the table knows it already',
  'narrows-own-clue': 'it narrows down what they were told before',
  'clears-a-villager': 'it can clear a Villager',
  'other-role-type': 'it points at a role that is no Villager',
  'buildup-holds-answer': 'the table is quiet, so answers can wait',
  'buildup-new-question': 'the table is quiet and it asks something new',
  'relief-clarifies': 'the table is in uproar and it clears something up',
  'relief-new-question': 'the table is in uproar and it adds a question',
  'recipient-dead': 'its player is dead and can do little with it',
  'repeats-role-type': 'recent clues were of the same kind',
  'new-role-type': 'recent clues were of another kind',
  'repeated-targets': 'it names players other clues have named',
};

const plain = (n: number) => Math.round(n * 1000) / 1000;
const parts = (c: ScoredClue) =>
  Object.fromEntries(
    STYLE_PARTS.map((p) => [p, plain(c.features[p].value)]),
  ) as Record<Feature, number>;

// The best clue in words: what speaks for it, strongest part first.
function reasons(c: ScoredClue): string {
  const said = (v: FeatureValue) => MEANS[v.reason] ?? '';
  return STYLE_PARTS.map((p) => c.features[p])
    .sort((a, b) => b.value - a.value)
    .map(said)
    .concat(c.penalty.value ? said(c.penalty) : [])
    .filter(Boolean)
    .join('; ');
}

// How a working Librarian's or Teacher's clue was picked.
function clueChoice(
  g: Game,
  d: DirectorState,
  task: string,
  proposal: Proposal,
): TellerChoice | undefined {
  const options = clueOptions(g, task);
  if (!options.candidates.length) return undefined;
  const given = proposal.step.kind === 'night-task' && proposal.step.fields;
  const isGiven = (c: (typeof options.candidates)[number]) =>
    !!given &&
    Object.entries(c.fields).every(([key, value]) => given[key] === value);
  const text = new Map(
    options.candidates.map((c) => [c.id, propositionText(g, c)]),
  );
  const chosen = options.candidates.find(isGiven)?.id ?? '';
  const mark = (id: string) => (id === chosen ? { chosen: true as const } : {});
  if (d.policy === NEUTRAL_POLICY)
    return {
      how: options.candidates.length > 1 ? 'drawn' : 'only',
      why:
        options.candidates.length > 1
          ? 'This style scores nothing: the seed draws one of the true answers.'
          : 'The rules leave one true answer.',
      options: options.candidates.map((c) => ({
        label: text.get(c.id)!,
        ...mark(c.id),
      })),
    };
  const { ranked } = rankedClues(g, d, options);
  const best = ranked.find((c) => c.id === chosen);
  const level = ranked.filter((c) => c.score === ranked[0].score).length;
  return {
    how: 'scored',
    why: !best
      ? ''
      : best.score < ranked[0].score
        ? 'The stories of this game have had their share, so the seed draws one of the true answers.'
        : `Scored highest of ${ranked.length}: ${reasons(best)}.` +
          (level > 1 ? ` ${level} scored the same and the seed drew one.` : ''),
    options: ranked.map((c) => ({
      label: text.get(c.id)!,
      ...mark(c.id),
      score: plain(c.score),
      parts: parts(c),
      ...(c.penalty.value && { penalty: plain(c.penalty.value) }),
    })),
  };
}

/** What changed about the players, as the game itself has it. */
export function effects(before: Game, after: Game): Effect[] {
  const fears = (p: Player) => p.poisoned || !!p.feared;
  const list: Effect[] = [];
  for (const p of after.players) {
    const was = before.players.find((q) => q.id === p.id)!;
    if (fears(p) !== fears(was))
      list.push({ seat: p.id, what: fears(p) ? 'feared' : 'cured' });
    if (p.curse !== was.curse)
      list.push(
        p.curse
          ? { seat: p.id, what: 'cursed', curse: p.curse }
          : { seat: p.id, what: 'uncursed', curse: was.curse },
      );
  }
  return list;
}

const sentIn = (before: Game, after: Game) =>
  after.messages
    .slice(before.messages.length)
    .map((x) => ({ seat: x.to, text: x.text }));

/** More answers than this are counted and not listed. */
const MOST_LISTED = 24;
/**
 * An answer in words: a role, a player, or a clue named by its task, its two
 * players and its role.
 */
function answerText(g: Game, id: string): string {
  const name = (seat: string) => g.players.find((p) => p.id === seat)?.name;
  const [clue, pair] = id.split('/').toReversed();
  return pair
    ? `One of ${pair.split('+').map(name).join(' and ')} is the ${role(clue)?.name}`
    : (role(id)?.name ?? name(id) ?? id);
}
/** Picks the seed made, each from answers the rules leave open. */
function drawnChoice(
  g: Game,
  draws: Draws,
  why: string,
  label: (id: string) => string = (id) => answerText(g, id),
): TellerChoice {
  const all = draws.reduce((n, d) => n + d.from.length, 0);
  return {
    how: 'drawn',
    why,
    ...(all > MOST_LISTED && { of: all }),
    options:
      all > MOST_LISTED
        ? []
        : draws.flatMap((d) =>
            d.from.map((id) => ({
              // A Watchman's or a Tracker's own answer has no name to go by.
              label: id === '' ? 'What really happened' : label(id),
              ...(id === d.picked && { chosen: true as const }),
            })),
          ),
  };
}

/**
 * What the players have said about themselves and each other, for the AI
 * Storyteller of an AI game to weigh a failed ability's answer with.
 */
export function saidAloud(open: Pick<PublicRecord, 'spoken'>): Said[] {
  return open.spoken.flatMap(({ by, claim }): Said[] => {
    if (claim.kind === 'role') return [{ by, kind: 'role', role: claim.role }];
    if (claim.kind === 'accuse')
      return [{ by, kind: 'against', seat: claim.target }];
    if (claim.kind === 'defend')
      return [{ by, kind: 'for', seat: claim.target }];
    if (claim.kind !== 'result') return [];
    const { result } = claim;
    // Whoever tells a result says that they hold its role.
    const holder: Said = { by, kind: 'role', role: result.ability };
    if (result.ability !== 'detective') return [holder];
    const kind = result.yes ? 'against' : 'for';
    return [
      holder,
      ...result.seats.map((seat) => ({ by, kind, seat }) as Said),
    ];
  });
}

// The best of what the measure weighed, and what was passed over for it.
function favored(o: Weighed, all: number): string {
  const [first, ...more] = o.notes
    .filter((n) => n.points > 0)
    .sort((a, b) => b.points - a.points);
  if (!first)
    return `None of the ${all} choices helps Evil, and this one hurts it least.`;
  const also = more[0] ? `; ${more[0].text}` : '';
  return `Helps Evil most of ${all}: ${first.text}${also}.`;
}
/** A pick made for what it does for Evil, or eased off from that. */
function favoredChoice(draw: Draws[number], lead: string): TellerChoice {
  const weighed = draw.weighed!;
  const best = weighed.find((o) => o.id === draw.picked)!;
  const shown = weighed.slice(0, MOST_LISTED);
  if (!shown.includes(best)) shown.push(best);
  return {
    how: 'scored',
    why: [
      lead,
      draw.eased
        ? 'Evil is far ahead, so this gives Good a chance.'
        : favored(best, draw.like?.of ?? weighed.length),
      draw.like &&
        `To hide that it may be false, it is of a kind that a working ability tells about ${Math.round(100 * draw.like.usual)}% of the time.`,
      draw.from.length > 1 &&
        `${draw.from.length} were as good and the seed drew one.`,
      !draw.eased &&
        weighed.some((o) => o.clash && o.score > best.score) &&
        'Better ones would have shown them that something is wrong.',
    ]
      .filter(Boolean)
      .join(' '),
    ...(weighed.length > MOST_LISTED && { of: weighed.length }),
    options: shown.map((o) => ({
      label: `${o.label}${o.truth ? ' (true)' : ''}${o.clash ? ` (gives it away: ${o.clash})` : ''}`,
      ...(o === best && { chosen: true as const }),
      score: plain(o.score),
    })),
  };
}

/** Whom the rules let come to harm, one choice for each pick there was. */
function harmChoice(
  g: Game,
  draws: Draws,
  leads: string[],
  evenly: string,
): TellerChoice {
  if (!draws.every((x) => x.weighed)) return drawnChoice(g, draws, evenly);
  const each = draws.map((x, i) => favoredChoice(x, leads[i]));
  return {
    how: 'scored',
    why: each.map((c) => c.why).join(' '),
    options: each.flatMap((c) => c.options),
  };
}

function told(
  g: Game,
  d: DirectorState,
  after: Game,
  proposal: Proposal,
  key: string,
  draws: Draws,
): EventBody {
  const task = tasks(g).find((t) => t.key === key)!;
  const ability = task.role;
  const me = g.players.find((p) => p.id === task.player);
  const impaired = !!me && !healthy(me);
  const answers = ANSWERS.includes(ability);
  const result = after.nightResults?.[key];
  const passed = !!result?.passed;
  let choice: TellerChoice | undefined;
  if (CLUES.includes(ability) && !impaired && !passed)
    choice = clueChoice(g, d, key, proposal);
  else if (draws[0]?.weighed)
    choice = favoredChoice(
      draws[0],
      ability === 'fractured'
        ? 'One of their two roles.'
        : 'Their ability is not working, so the answer need not be true.',
    );
  else if (draws.length)
    choice = drawnChoice(
      g,
      draws,
      impaired
        ? 'Their ability is not working, so the answer need not be true. The seed draws one the rules accept.'
        : (OPEN[ability] ?? 'The rules leave this open, so the seed draws it.'),
    );
  else if (answers && !passed)
    choice = {
      how: 'only',
      why: 'The rules leave one true answer.',
      options: [],
    };
  return {
    type: 'tell',
    seat: me?.id ?? '',
    role: ability,
    sent: sentIn(g, after),
    ...(answers && !passed && { true: !result?.untrue }),
    ...(impaired && { impaired: true }),
    effects: effects(g, after),
    ...(choice && { choice }),
  };
}

function death(
  g: Game,
  after: Game,
  step: Step & { kind: 'death' },
  draws: Draws,
): EventBody {
  const d = pendingDeath(g)!;
  const lives = (x: Game) => x.players.find((p) => p.id === d.player)?.alive;
  const died = !!lives(g) && !lives(after);
  const name = (id: unknown) => (typeof id === 'string' ? id : '');
  const feared = name(step.fields.monsterFear);
  const haunt = name(step.fields.hunterHaunt);
  return {
    type: 'death',
    seat: d.player,
    cause: d.cause,
    died,
    ...(!died && {
      spared: preventedBy(g, d) || 'somebody dies in their place',
    }),
    ...(feared && { feared }),
    ...(haunt && { haunt }),
    ...(draws.length && {
      choice: harmChoice(
        g,
        draws,
        [
          feared && 'A living neighbor is feared next.',
          haunt && 'A Haunt goes with the Hunter.',
        ].filter((x) => x !== ''),
        [
          feared && 'The seed draws which living neighbor is feared next.',
          haunt && 'The seed draws which Haunt the Hunter takes along.',
        ]
          .filter(Boolean)
          .join(' '),
      ),
    }),
  };
}

/** The vote on a nominee that closed between two states of a game. */
export function ballotEvent(before: Game, after: Game): EventBody | null {
  const b = after.ballots.at(-1);
  if (!b || b.id === before.ballots.at(-1)?.id) return null;
  const who = (vote: boolean | null) =>
    named(after.players.filter((p) => b.votes[p.id] === vote));
  const top = candidate(after);
  const count = b.count ?? 0;
  return {
    type: 'ballot',
    by: b.by,
    target: b.target,
    yes: who(true),
    no: who(false),
    silent: who(null),
    spent: b.spentGhosts ?? [],
    ...(b.sway && { swayed: { seat: b.sway.player, by: b.sway.by } }),
    count,
    needed: b.threshold,
    passed: count >= b.threshold,
    leader: top.target,
    tied: top.tied,
  };
}

const named = (list: readonly Player[]) => list.map((p) => p.id);

function dayEnd(g: Game, after: Game): EventBody[] {
  // The second turn of a day with an execution only begins the night.
  if (g.execution) return [];
  if (after.execution)
    return [{ type: 'execution', seat: after.execution, why: 'led the vote' }];
  const enough = g.ballots.some((b) => (b.count ?? 0) >= b.threshold);
  return [
    {
      type: 'execution',
      seat: '',
      why:
        g.hms?.pardon?.day === g.day
          ? 'the Magistrate pardoned them'
          : enough
            ? 'the vote was tied, or its leader is dead'
            : 'nobody had enough votes',
    },
  ];
}

/** Which role each Fractured player is given as the night begins. */
function nextRoles(
  g: Game,
  after: Game,
  { roles = {} }: Step & { kind: 'day-end' },
  draws: Draws,
): EventBody[] {
  if (after.phase !== 'night') return [];
  const sent = sentIn(g, after);
  return Object.keys(roles).map((field, i) => {
    const seat = field.slice('fractured_'.length);
    return {
      type: 'tell',
      seat,
      role: 'fractured',
      sent: sent.filter((x) => x.seat === seat),
      effects: [],
      choice: harmChoice(
        g,
        [draws[i]],
        ['One of their two roles for the night.'],
        OPEN.fractured,
      ),
    };
  });
}

/**
 * The events of a turn the AI Storyteller took: `g` and `d` as it found
 * them, `after` as it left the game, `talk` as it was given for the turn.
 * Reading only.
 */
export function tellerEvents(
  g: Game,
  d: DirectorState | undefined,
  revision: number,
  now: number,
  after: Game,
  talk?: readonly Said[],
): EventBody[] {
  if (!d || g.phase === 'ended' || g.director?.pause) return [];
  const draws: Draws = [];
  const proposal = propose(g, d, revision, now, draws, undefined, talk);
  if (!proposal || !('step' in proposal)) return [];
  const { step } = proposal;
  switch (step.kind) {
    case 'night-task':
      // The night's deaths come one by one, each with an event of its own.
      if (step.task === 'deaths') return [];
      return [told(g, d, after, proposal, step.task, draws)];
    case 'death':
      return [death(g, after, step, draws)];
    case 'dawn':
      return [
        {
          type: 'dawn',
          died: named(
            after.players.filter(
              (p) =>
                !p.publicAlive &&
                g.players.find((q) => q.id === p.id)!.publicAlive,
            ),
          ),
        },
      ];
    case 'declaration':
      return [
        {
          type: 'ruling',
          seat: step.player,
          what: step.role === 'magistrate' ? 'pardon' : 'kill',
          target: step.target,
          works:
            step.role === 'magistrate'
              ? after.hms?.pardon?.day === after.day
              : after.hms?.declaredKill?.player === step.player &&
                after.hms.declaredKill.target === step.target,
        },
      ];
    case 'target':
      return [
        {
          type: 'tell',
          seat: step.player,
          role: 'executioner',
          sent: sentIn(g, after),
          effects: [],
          choice: drawnChoice(
            g,
            draws,
            'Their target is gone and not executed. The seed draws a new one from everybody the rules allow.',
          ),
        },
      ];
    case 'day-end':
      return [...dayEnd(g, after), ...nextRoles(g, after, step, draws)];
  }
}
