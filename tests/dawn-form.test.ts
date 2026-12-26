// The dawn screen's own rules: which tiles stand chosen, what a press on one
// changes, and the words for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  announceLabel,
  answered,
  dawnLine,
  dies,
  pressed,
  untouched,
} from '../app/table/page/dawn-form.ts';
import {
  NO_CHOICES,
  type DawnEvent,
  type DawnPlan,
} from '../lib/game/dawn-plan.ts';

const plan = (...events: (Partial<DawnEvent> & { player: string })[]) =>
  ({
    events: events.map((e) => ({
      why: 'Attacked by the Wraith',
      asks: [],
      notes: [],
      ...e,
    })),
    announced: [],
    returns: [],
    shields: {},
    missing: null,
    winner: '',
  }) satisfies DawnPlan;
const ask = (key: string) => [
  { key, label: '', type: 'select' as const, value: 'yes' },
];

void test('a press on someone the night killed keeps them alive, and a second one gives them back', () => {
  const p = plan({ player: 'a' });
  const spared = pressed(p, NO_CHOICES, 'a', true);
  assert.deepEqual(spared, { ...NO_CHOICES, spare: ['a'] });
  const after = plan({ player: 'a', lives: 'your ruling' });
  assert.deepEqual(pressed(after, spared, 'a', false), NO_CHOICES);
});

void test('a press adds a death, and a second one leaves no trace of it', () => {
  const added = pressed(plan(), NO_CHOICES, 'b', false);
  assert.deepEqual(added, { ...NO_CHOICES, kill: ['b'] });
  const p = plan({ player: 'b', added: true });
  assert.deepEqual(pressed(p, added, 'b', true), NO_CHOICES);
});

void test('a protected player can be made to die, and is protected again after', () => {
  const kept = plan({ player: 'c', lives: 'the Doctor’s save' });
  const killed = pressed(kept, NO_CHOICES, 'c', false);
  assert.deepEqual(killed, { ...NO_CHOICES, kill: ['c'] });
  const p = plan({ player: 'c', despite: 'the Doctor’s save' });
  assert.deepEqual(pressed(p, killed, 'c', true), NO_CHOICES);
});

void test('a press on someone whose place is taken settles that they die themselves', () => {
  for (const [key, own] of [
    ['guardian', 'no'],
    ['fateweaver', 'none'],
  ]) {
    const p = plan({ player: 'd', instead: 'e', asks: ask(key) });
    assert.deepEqual(
      pressed(p, NO_CHOICES, 'd', false),
      answered(NO_CHOICES, 'd', key, own),
    );
  }
});

void test('a tile stands as pressed while the server works out the rest', () => {
  const p = plan({ player: 'a' }, { player: 'c', lives: 'the Doctor’s save' });
  const choices = { ...NO_CHOICES, kill: ['b'], spare: ['a'] };
  const chosen = (settled: boolean) =>
    ['a', 'b', 'c'].filter((id) => dies(p, choices, id, settled));
  assert.deepEqual(chosen(false), ['b']);
  assert.deepEqual(chosen(true), ['a']);
});

void test('the words count the deaths and name the dead', () => {
  assert.ok(untouched(NO_CHOICES));
  assert.ok(!untouched(answered(NO_CHOICES, 'a', 'guardian', 'no')));
  assert.deepEqual([0, 1, 3].map(announceLabel), [
    'Announce no deaths',
    'Announce 1 death',
    'Announce 3 deaths',
  ]);
  assert.deepEqual(
    [[], ['Sam'], ['Sam', 'Ana'], ['Sam', 'Ana', 'Jo']].map(dawnLine),
    [
      'No one dies.',
      'Sam dies at dawn.',
      'Sam and Ana die at dawn.',
      'Sam, Ana and Jo die at dawn.',
    ],
  );
});
