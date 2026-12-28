// Scores the parser against labeled messages: per class how much of what it
// read is right and how much it left. Offline only; no table calls this.
import { readMessage } from './parse.ts';
import {
  CLASSES,
  MIN_CONFIDENCE,
  type ReadContext,
  type Statement,
  type StatementClass,
} from './types.ts';

/** What a labeled message states, with players and roles by name. */
export type Label = {
  class: StatementClass;
  role?: string;
  about?: string;
  targets?: string[];
  night?: number;
  answer?: string;
  vote?: string;
  by?: string;
};
export type LabeledSet = {
  matches: {
    id: string;
    players: string[];
    messages: { by: string; text: string; labels: Label[] }[];
  }[];
};
export type Tally = {
  /** Labels of this class in the set. */
  labeled: number;
  /** Statements of this class the parser read. */
  read: number;
  /** Those that say what the label says, every part of it. */
  right: number;
};
export type Evaluation = {
  messages: number;
  matches: number;
  speakers: number;
  tallies: Record<StatementClass, Tally>;
  /** Messages with something to read of which nothing was read. */
  abstained: number;
  withLabels: number;
  /** Messages with nothing to read of which something was read. */
  invented: number;
  without: number;
  /** Every disagreement, for whoever improves the rules. */
  errors: { match: string; text: string; missed: string[]; wrong: string[] }[];
};

const roleName = (id: string, roles: ReadContext['roles']) =>
  (roles.find((r) => r.id === id)?.name ?? id).toLowerCase();

/** A statement as the labels put it. */
function labelOf(
  s: Statement,
  players: readonly string[],
  roles: ReadContext['roles'],
): Label {
  const name = (seat: string) => players[Number(seat.slice(1)) - 1];
  switch (s.kind) {
    case 'self-claim':
      return { class: s.kind, role: roleName(s.role, roles) };
    case 'accusation':
    case 'defense':
      return {
        class: s.kind,
        about: name(s.about),
        role: roleName(s.of, roles),
      };
    case 'result':
      return {
        class: s.kind,
        targets: s.targets.map(name),
        // "Last night" names no night by itself.
        ...(typeof s.night === 'number' && { night: s.night }),
        ...(s.answer && { answer: s.answer }),
        ...(s.role && { role: roleName(s.role, roles) }),
      };
    case 'vote-intent':
      return { class: s.kind, about: name(s.about), vote: s.vote };
    case 'retraction':
      return { class: s.kind, ...(s.about && { about: name(s.about) }) };
    case 'hearsay':
      return { class: s.kind, by: name(s.by) };
  }
}
const key = (l: Label) =>
  [
    l.class,
    l.role?.toLowerCase(),
    l.about,
    l.targets?.toSorted((a, b) => a.localeCompare(b)).join('+'),
    l.night,
    l.answer,
    l.vote,
    l.by,
  ].join('|');

export function evaluate(
  set: LabeledSet,
  roles: ReadContext['roles'],
): Evaluation {
  const tallies = Object.fromEntries(
    CLASSES.map((c) => [c, { labeled: 0, read: 0, right: 0 }]),
  ) as Record<StatementClass, Tally>;
  const result: Evaluation = {
    messages: 0,
    matches: set.matches.length,
    speakers: 0,
    tallies,
    abstained: 0,
    withLabels: 0,
    invented: 0,
    without: 0,
    errors: [],
  };
  for (const { id, players, messages } of set.matches) {
    result.speakers += new Set(messages.map((m) => m.by)).size;
    for (const { by, text, labels } of messages) {
      const read = readMessage(text, {
        speaker: 's' + (players.indexOf(by) + 1),
        players: players.map((name, i) => ({ id: 's' + (i + 1), name })),
        roles,
      })
        .statements.filter((s) => s.confidence >= MIN_CONFIDENCE)
        .map((s) => labelOf(s.statement, players, roles));
      const wanted = labels.map(key);
      const wrong: string[] = [];
      for (const label of labels) tallies[label.class].labeled++;
      for (const label of read) {
        const tally = tallies[label.class];
        tally.read++;
        const at = wanted.indexOf(key(label));
        if (at < 0) wrong.push(key(label));
        else {
          tally.right++;
          wanted.splice(at, 1);
        }
      }
      result.messages++;
      if (labels.length) {
        result.withLabels++;
        if (!read.length) result.abstained++;
      } else {
        result.without++;
        if (read.length) result.invented++;
      }
      if (wanted.length || wrong.length)
        result.errors.push({ match: id, text, missed: wanted, wrong });
    }
  }
  return result;
}

/** The 95% Wilson interval of `right` out of `of`, or null for none. */
export function interval(right: number, of: number): [number, number] | null {
  if (!of) return null;
  const z = 1.96;
  const p = right / of;
  const middle = p + (z * z) / (2 * of);
  const spread = z * Math.sqrt((p * (1 - p)) / of + (z * z) / (4 * of * of));
  const whole = 1 + (z * z) / of;
  return [
    Math.max(0, (middle - spread) / whole),
    Math.min(1, (middle + spread) / whole),
  ];
}
