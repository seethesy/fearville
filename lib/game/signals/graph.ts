// Who has publicly taken whose side, drawn from the observations of one
// round: a small graph of expressed support and opposition. It shows where
// the table is divided. It never says who is right, who can be trusted or
// what anyone feels, and it reads nothing of the game's secrets: a claim
// stays what it was whatever roles turn out to be.
import { digestOf } from '../storyteller/clues.ts';
import type { Game } from '../types.ts';
import { standing, type Observation } from './observe.ts';
import { MIN_CONFIDENCE, type StatementClass } from './types.ts';

/**
 * The kinds of statement shown to be read rightly often enough on messages
 * that people wrote and the rules had not seen
 * ([the report](../../../docs/storyteller-public-claims.md)). Only these are
 * evidence at a table. There is no such set of messages, so there are none.
 * The report's test fails when this list and what is measured part.
 */
export const PROVEN_CLASSES: readonly StatementClass[] = [];
/**
 * The kinds a trial weighs as if they were proven: games between CPU
 * players, and a table on staging whose players agreed to try it out.
 */
export const TRIED_CLASSES: readonly StatementClass[] = [
  'self-claim',
  'accusation',
  'defense',
  'vote-intent',
  'hearsay',
];

export type GraphSettings = {
  version: string;
  /** What one player's side on one day counts for. */
  statement: number;
  /** What is left of it a day later. */
  retention: number;
  /** The most one player's side about one other player ever counts for. */
  cap: number;
  /** The kinds of statement that are evidence at all. */
  classes: readonly StatementClass[];
};
export const GRAPH_SETTINGS: GraphSettings = {
  version: 'controversy-1',
  statement: 0.2,
  retention: 0.7,
  cap: 0.25,
  classes: PROVEN_CLASSES,
};
export const TRIAL_SETTINGS: GraphSettings = {
  ...GRAPH_SETTINGS,
  classes: TRIED_CLASSES,
};
export type Side = 'support' | 'oppose';
/** One player's expressed side about another. */
export type Edge = {
  speaker: string;
  subject: string;
  side: Side;
  weight: number;
  /** The days it was expressed on; saying it again that day adds nothing. */
  days: number[];
  events: string[];
};
export type Controversy = {
  /** Named like the story threads: the same question, the same id. */
  id: string;
  subject: string;
  /** What each side adds up to, at most 1. */
  support: number;
  oppose: number;
  /**
   * How divided the table is about them, from 0 to 1. It needs both sides:
   * any number of accusations that nobody disputes is no controversy.
   */
  heat: number;
};
/** Two players' statements about exactly the same thing that disagree. */
export type Comparison = { about: string; events: [string, string] };
/** What the ballots of the last day showed everyone, whatever was said. */
export type Act = {
  by: string;
  target: string;
  /** Absent while the ballot is open. */
  count?: number;
  threshold: number;
};
/** The graph as one night's choices read it. */
export type Projection = {
  version: string;
  night: number;
  /** Names everything it was worked out from. */
  watermark: string;
  audience: string[];
  edges: Edge[];
  controversies: Controversy[];
  comparisons: Comparison[];
  acts: Act[];
};

const round = (n: number) => Math.round(n * 1e6) / 1e6;
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sideOf = (o: Observation): Side | null =>
  o.class === 'defense'
    ? 'support'
    : o.class === 'accusation'
      ? 'oppose'
      : null;

/**
 * Each player's side about each other player. The latest side they took is
 * theirs: somebody who accuses and then defends the same player is one
 * voice, not a controversy of their own. Taking that back leaves them with
 * no side; it does not bring an older one back, so it can only ever lower
 * what is counted. What players say about themselves or pass on from others
 * takes no side.
 */
function edgesOf(
  said: readonly Observation[],
  stands: ReadonlySet<string>,
  night: number,
  s: GraphSettings,
): Edge[] {
  const pairs = new Map<string, Observation[]>();
  for (const o of said) {
    if (!sideOf(o) || o.speaker === o.subject) continue;
    const key = `${o.speaker} ${o.subject}`;
    pairs.set(key, [...(pairs.get(key) ?? []), o]);
  }
  return [...pairs.values()]
    .flatMap((all): Edge[] => {
      const latest = all.reduce((a, b) => (b.seq >= a.seq ? b : a));
      const side = sideOf(latest)!;
      const mine = all.filter((o) => sideOf(o) === side && stands.has(o.event));
      if (!mine.length) return [];
      const days = [...new Set(mine.map((o) => o.day))].sort((a, b) => a - b);
      // The night that follows a day reads what that day said in full.
      const sum = days.reduce(
        (n, day) => n + s.statement * s.retention ** (night - 1 - day),
        0,
      );
      return [
        {
          speaker: latest.speaker,
          subject: latest.subject,
          side,
          weight: round(Math.min(s.cap, sum)),
          days,
          events: mine.map((o) => o.event).sort(byText),
        },
      ];
    })
    .sort(
      (a, b) => byText(a.subject, b.subject) || byText(a.speaker, b.speaker),
    );
}

function controversiesOf(edges: readonly Edge[]): Controversy[] {
  const about = (subject: string, side: Side) =>
    round(
      Math.min(
        1,
        edges
          .filter((e) => e.subject === subject && e.side === side)
          .reduce((n, e) => n + e.weight, 0),
      ),
    );
  return [...new Set(edges.map((e) => e.subject))]
    .map((subject) => {
      const support = about(subject, 'support');
      const oppose = about(subject, 'oppose');
      return {
        id: 'controversy:' + subject,
        subject,
        support,
        oppose,
        heat: round(Math.min(1, 2 * Math.min(support, oppose))),
      };
    })
    .filter((c) => c.heat > 0)
    .sort((a, b) => b.heat - a.heat || byText(a.id, b.id));
}

/**
 * What a statement is about, down to its time: two of them are compared only
 * when all of it is the same. A result that names no night has no time, and
 * a vote plan or a role is each player's own.
 */
function aboutOf(o: Observation): string | null {
  if (o.class === 'result')
    return o.night && o.predicate === 'checked'
      ? JSON.stringify(['checked', o.targets, o.night])
      : null;
  return sideOf(o)
    ? JSON.stringify([o.predicate, o.value ?? '', o.subject, o.day])
    : null;
}
function comparisonsOf(observations: readonly Observation[]): Comparison[] {
  // One statement for each speaker, their latest: saying it again adds none.
  const same = new Map<string, Map<string, Observation>>();
  for (const o of observations) {
    const about = aboutOf(o);
    if (!about) continue;
    const of = same.get(about) ?? new Map<string, Observation>();
    same.set(about, of.set(o.speaker, o));
  }
  return [...same].flatMap(([about, of]) => {
    const all = [...of.values()];
    return all.flatMap((a, i) =>
      all
        .slice(i + 1)
        .filter((b) => a.polarity !== b.polarity)
        .map((b): Comparison => ({ about, events: [a.event, b.event] })),
    );
  });
}

/**
 * The graph one night reads, or null by day. It is a function of what was
 * said on the days before that night to exactly the players still at the
 * table, so it is the same however often and whenever in that night it is
 * asked for: nothing said later, taken in twice or heard by other players
 * can move it.
 */
export function project(
  g: Pick<Game, 'phase' | 'night' | 'players' | 'ballots'>,
  observations: readonly Observation[],
  settings: GraphSettings = GRAPH_SETTINGS,
): Projection | null {
  if (g.phase !== 'night') return null;
  const audience = g.players.filter((p) => !p.departed).map((p) => p.id);
  const here = audience.join();
  const seen = new Set<string>();
  const earlier = observations.filter((o) => {
    if (o.day >= g.night || seen.has(o.event)) return false;
    seen.add(o.event);
    return true;
  });
  const heard = earlier.filter((o) => o.audience.join() === here);
  const evidence = heard.filter(
    (o) =>
      settings.classes.includes(o.class) &&
      o.confidence >= MIN_CONFIDENCE &&
      o.modality !== 'reported' &&
      [o.speaker, o.subject, ...o.targets].every((id) => audience.includes(id)),
  );
  // Something taken back is gone, whoever could read that it was.
  const stands = new Set(standing(earlier).map((o) => o.event));
  const counted = evidence.filter((o) => stands.has(o.event));
  const edges = edgesOf(evidence, stands, g.night, settings);
  const acts = g.ballots.map((b) => ({
    by: b.by,
    target: b.target,
    ...(b.count !== undefined && { count: b.count }),
    threshold: b.threshold,
  }));
  return {
    version: settings.version,
    night: g.night,
    watermark: digestOf(
      JSON.stringify([
        settings,
        g.night,
        audience,
        heard.map((o) => [o.event, o.parser, stands.has(o.event)]),
      ]),
    ),
    audience,
    edges,
    controversies: controversiesOf(edges),
    comparisons: comparisonsOf(counted),
    acts,
  };
}

/** How divided the table is about a seat tonight. */
export const heatOf = (p: Projection, seat: string) =>
  p.controversies.find((c) => c.subject === seat)?.heat ?? 0;
