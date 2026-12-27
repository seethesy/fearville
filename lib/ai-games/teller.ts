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
  type Proposal,
} from '../game/storyteller/director.ts';
import type { Step } from '../game/storyteller/effects.ts';
import {
  NEUTRAL_POLICY,
  type Feature,
  type FeatureValue,
  type ScoredClue,
} from '../game/storyteller/score.ts';
import { STYLE_PARTS } from '../game/storyteller/styles.ts';
import type { Game, Player } from '../game/types.ts';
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

function told(
  g: Game,
  d: DirectorState,
  after: Game,
  proposal: Proposal,
  key: string,
): EventBody {
  const task = tasks(g).find((t) => t.key === key)!;
  const ability = task.role;
  const me = g.players.find((p) => p.id === task.player);
  const impaired = !!me && !healthy(me);
  const answers = ANSWERS.includes(ability);
  const result = after.nightResults?.[key];
  const passed = !!result?.passed;
  let choice: TellerChoice | undefined;
  if (answers && !passed)
    choice = impaired
      ? {
          how: 'drawn',
          why: 'Their ability is not working, so the answer need not be true. The seed draws one the rules accept.',
          options: [],
        }
      : CLUES.includes(ability)
        ? clueChoice(g, d, key, proposal)
        : OPEN[ability]
          ? { how: 'drawn', why: OPEN[ability], options: [] }
          : {
              how: 'only',
              why: 'The rules leave one true answer.',
              options: [],
            };
  else if (OPEN[ability])
    choice = { how: 'drawn', why: OPEN[ability], options: [] };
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

/**
 * The events of a turn the AI Storyteller took: `g` and `d` as it found
 * them, `after` as it left the game. Reading only.
 */
export function tellerEvents(
  g: Game,
  d: DirectorState | undefined,
  revision: number,
  now: number,
  after: Game,
): EventBody[] {
  if (!d || g.phase === 'ended' || g.director?.pause) return [];
  const proposal = propose(g, d, revision, now);
  if (!proposal || !('step' in proposal)) return [];
  const { step } = proposal;
  switch (step.kind) {
    case 'night-task':
      // The night's deaths come one by one, each with an event of its own.
      if (step.task === 'deaths') return [];
      return [told(g, d, after, proposal, step.task)];
    case 'death':
      return [death(g, after, step)];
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
          what: step.action === 'magistrate' ? 'pardon' : 'kill',
          target: step.target,
          works:
            step.action === 'magistrate'
              ? after.hms?.pardon?.day === after.day
              : after.hms?.declaredKill?.target === step.target,
        },
      ];
    case 'day-end':
      return dayEnd(g, after);
  }
}
