// Truthful clues a Storyteller may give a working information role, listed
// as candidates and previewed without touching the game. Nothing here
// writes to a table: a preview resolves on a copy that is thrown away.
//
// Only a healthy role enters this path. An impaired role's answer is not
// bound to the truth, so it is never listed or scored here. A dead or
// departed role has no night task, so it has no candidates either.
import { role, type Game, type Player } from '../types.ts';
import { healthy, requireThat, tasks } from '../engine.ts';
import { hmsResolve, seats, team } from '../hms.ts';
import { hash, isHof, isHofRole, pairClueHolds } from '../hof.ts';

/** Abilities whose clue the Storyteller chooses among truthful options. */
export type ClueAbility = 'hoflibrarian';
/** What a clue states: one of these seats was dealt this role. */
export type Proposition = { kind: 'oneOf'; seats: string[]; role: string };
export type ClueCandidate = {
  /** Stable for the same seats and role, whatever the players are called. */
  id: string;
  /** The night task it answers. */
  task: string;
  ability: ClueAbility;
  /** The seat that receives it. */
  recipient: string;
  proposition: Proposition;
  /** The night task's fields that deliver it. */
  fields: Record<string, string>;
  impact: 'information';
};
/** Why a role's clue cannot be chosen here at all. */
export type OptionsRefusal =
  | 'not-horrors'
  | 'not-night'
  | 'no-task'
  | 'task-done'
  | 'unsupported-task'
  | 'impaired';
/** Why one combination of seats and role is not a legal clue. */
export type ClueRefusal =
  | 'unknown-seat'
  | 'same-seat'
  | 'own-seat'
  | 'absent-seat'
  | 'wrong-role-type'
  | 'no-holder';
export type ClueOptions = {
  task: string;
  candidates: ClueCandidate[];
  /** Identifies this exact set of options, in any input order. */
  digest: string;
  refused?: OptionsRefusal;
};

const SUPPORTED: readonly string[] = ['hoflibrarian'] satisfies ClueAbility[];

const hex = (n: number) => n.toString(16).padStart(8, '0');
/** A short identity for a text: the same text always gives the same value. */
export const digestOf = (text: string) =>
  hex(hash(text)) + hex(hash('\u0001' + text));
export const optionsDigest = (candidates: readonly { id: string }[]) =>
  digestOf(
    candidates
      .map((c) => c.id)
      .sort()
      .join('\n'),
  );

/**
 * Why a Librarian may not be told that one of `a` and `b` is `reveal`, or
 * null when the clue is legal and true. The pair is two other seats still in
 * the game and the role a Villager role dealt to one of them.
 */
export function librarianRefusal(
  g: Game,
  recipient: Player,
  a: string,
  b: string,
  reveal: string,
): ClueRefusal | null {
  const first = g.players.find((p) => p.id === a);
  const second = g.players.find((p) => p.id === b);
  if (!first || !second) return 'unknown-seat';
  if (first.id === second.id) return 'same-seat';
  if (first.id === recipient.id || second.id === recipient.id)
    return 'own-seat';
  if (first.departed || second.departed) return 'absent-seat';
  if (!isHofRole(reveal) || team(reveal) !== 'townsfolk')
    return 'wrong-role-type';
  if (!pairClueHolds(first, second, reveal)) return 'no-holder';
  return null;
}

function refusal(
  g: Game,
  key: string,
): { refused: OptionsRefusal } | { recipient: Player; ability: ClueAbility } {
  if (!isHof(g)) return { refused: 'not-horrors' };
  if (g.phase !== 'night') return { refused: 'not-night' };
  const task = tasks(g).find((t) => t.key === key);
  if (!task) return { refused: 'no-task' };
  if (task.done) return { refused: 'task-done' };
  if (!SUPPORTED.includes(task.role)) return { refused: 'unsupported-task' };
  const recipient = g.players.find((p) => p.id === task.player);
  if (!recipient) return { refused: 'no-task' };
  if (!healthy(recipient)) return { refused: 'impaired' };
  return { recipient, ability: task.role as ClueAbility };
}

/**
 * Every truthful clue for one night task, in a fixed order. Reading only:
 * the game, its messages and history are left as they are and no random
 * value is drawn. The Storyteller's picker shows defaults of its own; they
 * are not candidates.
 */
export function clueOptions(g: Game, key: string): ClueOptions {
  const found = refusal(g, key);
  if ('refused' in found)
    return { task: key, candidates: [], digest: optionsDigest([]), ...found };
  const { recipient, ability } = found;
  const candidates: ClueCandidate[] = [];
  const order = seats(g);
  for (const [i, a] of order.entries())
    for (const b of order.slice(i + 1))
      for (const holder of [a, b]) {
        if (librarianRefusal(g, recipient, a.id, b.id, holder.role)) continue;
        // The pair reads the same in either order: one candidate for both.
        const pair = [a.id, b.id].sort();
        candidates.push({
          id: `${key}/${pair.join('+')}/${holder.role}`,
          task: key,
          ability,
          recipient: recipient.id,
          proposition: { kind: 'oneOf', seats: pair, role: holder.role },
          fields: { target: a.id, target2: b.id, reveal: holder.role },
          impact: 'information',
        });
      }
  candidates.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return { task: key, candidates, digest: optionsDigest(candidates) };
}

export type CluePreview = {
  recipient: string;
  proposition: Proposition;
  /** The words the recipient would read. */
  text: string;
};
/** How a proposition reads to its recipient. */
export function propositionText(g: Game, c: ClueCandidate) {
  const name = (id: string) => g.players.find((p) => p.id === id)?.name ?? '';
  return `One of ${name(c.fields.target)} and ${name(c.fields.target2)} is the ${role(c.proposition.role)?.name}.`;
}
/**
 * What giving a candidate would deliver. It resolves the night task on a
 * copy with the ordinary rules and no override, so an illegal candidate
 * throws; the game passed in is never changed.
 */
export function previewClue(
  g: Game,
  c: ClueCandidate,
  now: number,
): CluePreview {
  const copy = structuredClone(g);
  const task = tasks(copy).find((t) => t.key === c.task && !t.done);
  requireThat(task, 'This clue belongs to a task that is no longer open.');
  const before = copy.messages.length;
  hmsResolve(
    copy,
    task,
    { action: 'night', task: c.task, night: copy.night, ...c.fields },
    now,
  );
  const sent = copy.messages.slice(before);
  requireThat(
    sent.length === 1 && sent[0].to === c.recipient,
    'A clue reaches its recipient alone.',
  );
  return {
    recipient: sent[0].to,
    proposition: c.proposition,
    text: sent[0].text,
  };
}
