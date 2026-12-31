import assert from 'node:assert/strict';
import test from 'node:test';
import { readMessage } from '../lib/game/signals/parse.ts';
import { MIN_CONFIDENCE, type Statement } from '../lib/game/signals/types.ts';
import { labelRoles as roles } from './claims-report.ts';
import {
  AFTER,
  AROUND_TRAPS,
  BEFORE,
  STATEMENTS,
} from './signals-traps-around.ts';
import { NAME_TRAPS, TRAPS, type Traps } from './signals-traps.ts';

/** A statement as the traps write it (signals-traps.ts). */
export function short(s: Statement, names: readonly string[]): string {
  const name = (seat: string) => names[Number(seat.slice(1)) - 1];
  switch (s.kind) {
    case 'self-claim':
      return `role:${s.role}`;
    case 'accusation':
      return s.of === 'evil' || s.of === 'horror'
        ? `${s.of}:${name(s.about)}`
        : `is:${name(s.about)}:${s.of}`;
    case 'defense':
      return `${s.of === 'evil' ? 'good' : 'not-horror'}:${name(s.about)}`;
    case 'result':
      return [
        s.role ? 'one-of' : s.answer,
        s.targets.map(name).join('+'),
        ...(s.role ? [s.role] : []),
        ...(s.night ? [s.night] : []),
      ].join(':');
    case 'vote-intent':
      return `vote:${name(s.about)}:${s.vote}`;
    case 'retraction':
      return s.about ? `back:${name(s.about)}` : 'back';
    case 'hearsay':
      return `said:${name(s.by)}`;
  }
}

/** Every reading of a trap that is not among what it may be read as. */
function sprung({ names, lists }: Traps): string[] {
  const players = names.map((name, i) => ({ id: 's' + (i + 1), name }));
  return Object.entries(lists).flatMap(([why, traps]) =>
    traps.flatMap((trap) => {
      const [text, ...allowed] = typeof trap === 'string' ? [trap] : trap;
      const read = readMessage(text, { speaker: 's1', players, roles })
        .statements.filter((s) => s.confidence >= MIN_CONFIDENCE)
        .map((s) => short(s.statement, names));
      const wrong = read.filter((s) => !allowed.includes(s));
      return wrong.length ? [`${why}: ${text} => ${wrong.join(', ')}`] : [];
    }),
  );
}

void test('a message that only looks like a statement is not read as one', () => {
  assert.deepEqual(sprung(TRAPS), []);
});

void test('a name that is also a word names nobody where it is the word', () => {
  assert.deepEqual(sprung(NAME_TRAPS), []);
});

void test('the words around a statement decide whose it is', () => {
  assert.deepEqual(sprung(AROUND_TRAPS), []);
});

void test('what disowns one kind of statement disowns every kind', () => {
  /** Denying it is a defense, passing it on hearsay, and undoing it is that. */
  const besides = (words: string, statement: string) => [
    ...(/dana/.test(words) ? ['said:Dana'] : []),
    ...(/dont b|doubt|cannot|no way/.test(words) && /evil/.test(statement)
      ? ['good:Bo']
      : []),
    ...(/dont b|doubt|cannot|no way/.test(words) && /horror/.test(statement)
      ? ['not-horror:Bo']
      : []),
    ...(/take|scratch/.test(words) ? ['back', 'back:Bo'] : []),
  ];
  const lists = {
    before: BEFORE.flatMap((words) =>
      STATEMENTS.map((s) => [`${words} ${s}`, ...besides(words, s)] as const),
    ),
    after: AFTER.flatMap((words) =>
      STATEMENTS.map((s) => [s + words, ...besides(words, s)] as const),
    ),
  };
  assert.deepEqual(sprung({ names: AROUND_TRAPS.names, lists }), []);
});
