import './shown-role-order.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildBubbles,
  describe as describeBubble,
  nextIndex,
  pickKind,
  roleTypeLine,
  tabStop,
  toneOf,
  type BubblePlayer,
} from '../components/bubble-picker-model.ts';
import { HMS_ROLES, HOF_ROLES } from '../lib/game/types.ts';
import type { Option } from '../lib/game/types/state.ts';

// The bubble picker's logic (components/bubble-picker-model.ts).
const players: BubblePlayer[] = [
  { id: 'p1', name: 'Ava', role: 'doctor' },
  { id: 'p2', name: 'Ben', role: 'executioner' },
  { id: 'p3', name: 'Cleo', role: 'monster' },
  { id: 'p4', name: 'Dev', role: 'basilisk' },
];
const targetOptions: Option[] = [
  { value: 'p1', label: '1. Ava (Doctor)' },
  {
    value: 'p2',
    label: '2. Ben (Executioner)',
    disabled: true,
    reason: 'Ben is the Executioner and can’t be their own target.',
  },
  {
    value: 'p3',
    label: '3. Cleo (Monster)',
    disabled: true,
    soft: true,
    reason: 'Cleo is the Horror. The Executioner’s target is never the Horror.',
  },
  { value: 'p4', label: '4. Dev (Basilisk)' },
];
const flat = (r: ReturnType<typeof buildBubbles>) =>
  r.groups.flatMap((g) => g.bubbles);

void test('the kind comes from the option values', () => {
  assert.equal(pickKind(targetOptions, players), 'player');
  assert.equal(
    pickKind([{ value: '', label: 'None' }, ...targetOptions], players),
    'player',
  );
  assert.equal(
    pickKind(
      [
        { value: 'doctor', label: 'Doctor' },
        { value: 'monster', label: 'Monster' },
      ],
      players,
    ),
    'role',
  );
  assert.equal(
    pickKind([{ value: 'all', label: 'Everyone' }, ...targetOptions], players),
    'plain',
  );
  assert.equal(pickKind([{ value: '3', label: 'Seat 3' }], players), 'plain');
});

void test('team tones: Villagers and Fools green, Travelers amber, Haunts and Horrors red', () => {
  assert.equal(toneOf('townsfolk'), 'good');
  assert.equal(toneOf('outsider'), 'good');
  assert.equal(toneOf('traveler'), 'traveler');
  assert.equal(toneOf('minion'), 'evil');
  assert.equal(toneOf('demon'), 'evil');
  assert.equal(toneOf(undefined), 'neutral');
});

void test('player bubbles are named by the player, coloured by their role for the Storyteller', () => {
  const r = buildBubbles({
    options: targetOptions,
    value: 'p4',
    players,
    storyteller: true,
  });
  assert.equal(r.kind, 'player');
  assert.equal(r.groups.length, 1);
  const [ava, ben, cleo, dev] = flat(r);
  assert.deepEqual(
    [ava.name, ava.sub, ava.tone, ava.roleId],
    ['Ava', 'Doctor', 'good', 'doctor'],
  );
  assert.equal(cleo.tone, 'evil');
  assert.equal(ben.tone, 'traveler');
  // Selection.
  assert.equal(dev.checked, true);
  assert.equal(ava.checked, false);
});

void test('neutral mode never reads or shows a player’s role', () => {
  const r = buildBubbles({
    options: targetOptions,
    value: '',
    players,
    storyteller: false,
  });
  for (const b of flat(r)) {
    assert.equal(b.tone, 'neutral');
    assert.equal(b.sub, undefined);
    assert.equal(b.roleId, undefined);
    assert.equal(b.team, undefined);
    assert.doesNotMatch(describeBubble(b, false), /Villager|Horror ·|Traveler/);
  }
});

void test('ineligible bubbles are blocked with the reason; the override unlocks soft ones only', () => {
  const off = flat(
    buildBubbles({
      options: targetOptions,
      value: '',
      players,
      storyteller: true,
    }),
  );
  assert.equal(off[1].blocked, true);
  assert.equal(off[2].blocked, true);
  assert.match(
    describeBubble(off[2], true),
    /^Horror · Evil\. Can’t pick: Cleo is the Horror/,
  );
  const on = flat(
    buildBubbles({
      options: targetOptions,
      value: '',
      override: true,
      players,
      storyteller: true,
    }),
  );
  // Hard rule: still blocked. Soft rule: choosable, the reason stays.
  assert.equal(on[1].blocked, true);
  assert.equal(on[2].blocked, false);
  assert.equal(on[2].tone, 'evil');
  assert.match(
    describeBubble(on[2], true),
    /Allowed by the override: Cleo is the Horror/,
  );
});

void test('role picks are grouped by team, with None first', () => {
  const r = buildBubbles({
    options: [
      { value: '', label: 'None' },
      { value: 'monster', label: 'Monster' },
      { value: 'doctor', label: 'Doctor' },
      { value: 'jester', label: 'Jester' },
      { value: 'basilisk', label: 'Basilisk' },
      { value: 'vengeful', label: 'Vengeful' },
    ],
    value: 'doctor',
    players,
    storyteller: true,
  });
  assert.equal(r.kind, 'role');
  assert.deepEqual(
    r.groups.map((g) => [g.title, g.bubbles.map((b) => b.name)]),
    [
      ['', ['None']],
      ['Villagers', ['Doctor']],
      ['Travelers', ['Jester']],
      ['Haunts', ['Basilisk']],
      ['Horrors', ['Monster']],
      ['Curses', ['Vengeful']],
    ],
  );
  const doctor = r.groups[1].bubbles[0];
  assert.equal(doctor.checked, true);
  assert.equal(doctor.tone, 'good');
  assert.equal(r.groups[5].bubbles[0].tone, 'curse');
});

void test('a list of nothing but curses means the curse where a role shares its id', () => {
  const { groups } = buildBubbles({
    options: [
      { value: 'drunk', label: 'Drunk' },
      { value: 'sinful', label: 'Sinful' },
    ],
    value: 'drunk',
    players,
    storyteller: true,
  });
  assert.deepEqual(
    groups.map((g) => [g.title, g.bubbles.map((b) => [b.curseId, b.tone])]),
    [
      [
        '',
        [
          ['drunk', 'curse'],
          ['sinful', 'curse'],
        ],
      ],
    ],
  );
});

void test('keyboard: arrows wrap, Home and End jump, other keys are left alone', () => {
  assert.equal(nextIndex(4, 0, 'ArrowRight'), 1);
  assert.equal(nextIndex(4, 3, 'ArrowDown'), 0);
  assert.equal(nextIndex(4, 0, 'ArrowLeft'), 3);
  assert.equal(nextIndex(4, 2, 'ArrowUp'), 1);
  assert.equal(nextIndex(4, 2, 'Home'), 0);
  assert.equal(nextIndex(4, 0, 'End'), 3);
  assert.equal(nextIndex(4, -1, 'ArrowRight'), 0);
  assert.equal(nextIndex(4, 1, 'Enter'), null);
  assert.equal(nextIndex(4, 1, ' '), null);
  assert.equal(nextIndex(0, 0, 'ArrowRight'), null);
  const bubbles = flat(
    buildBubbles({
      options: targetOptions,
      value: 'p4',
      players,
      storyteller: true,
    }),
  );
  assert.equal(tabStop(bubbles), 3);
  assert.equal(tabStop(bubbles.map((b) => ({ ...b, checked: false }))), 0);
});

void test('the setup picks use bubbles and the Seats step role chips, never selects', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const fields = read('../app/table/page/fields.tsx');
  assert.match(fields, /<BubblePicker/);
  assert.doesNotMatch(fields, /components\/ui\/select|<select/);
  const seats = read('../app/table/page/lobby-seat-grid.tsx');
  assert.match(seats, /<PlaceChip/);
  assert.doesNotMatch(seats, /<select/);
  const picker = read('../components/bubble-picker.tsx');
  for (const attr of [
    "'radiogroup'",
    "'radio'",
    'aria-checked',
    'aria-disabled',
  ])
    assert.ok(picker.includes(attr), attr);
});

// Plain lists, multi-picks and the viewer's own notes.
void test('a plain list is named by its labels, all neutral', () => {
  const r = buildBubbles({
    options: [
      { value: 'public', label: 'Public' },
      { value: 'friends', label: 'Friends' },
    ],
    value: 'friends',
    players: [],
    storyteller: false,
    kind: 'plain',
  });
  assert.equal(r.kind, 'plain');
  assert.deepEqual(
    flat(r).map((b) => [b.name, b.tone, b.checked]),
    [
      ['Public', 'neutral', false],
      ['Friends', 'neutral', true],
    ],
  );
});

void test('a multi-pick checks every chosen value', () => {
  const bubbles = flat(
    buildBubbles({
      options: targetOptions,
      value: '',
      values: ['p1', 'p4'],
      players,
      storyteller: false,
    }),
  );
  assert.deepEqual(
    bubbles.filter((b) => b.checked).map((b) => b.value),
    ['p1', 'p4'],
  );
});

void test('a player note is the second line in neutral mode, never a colour', () => {
  const bubbles = flat(
    buildBubbles({
      options: [{ value: 'p1', label: 'Ava' }],
      value: '',
      players: [{ id: 'p1', name: 'Ava', note: 'Doctor · Suspected' }],
      storyteller: false,
    }),
  );
  assert.equal(bubbles[0].sub, 'Doctor · Suspected');
  assert.equal(bubbles[0].tone, 'neutral');
  assert.equal(bubbles[0].team, undefined);
  assert.equal(describeBubble(bubbles[0], false), 'Doctor · Suspected');
});

void test('an option the device cannot place is a neutral bubble with its own words', () => {
  // A player who left between two views: the option outlives the seat.
  const gone = buildBubbles({
    options: [
      { value: 'p1', label: '1. Ava' },
      { value: 'left', label: '9. Zed' },
      { value: 'nameless', label: '' },
    ],
    value: 'left',
    players,
    storyteller: true,
    kind: 'player',
  });
  assert.deepEqual(
    flat(gone).map((b) => [b.name, b.tone, b.checked, b.roleId]),
    [
      ['Ava', 'good', false, 'doctor'],
      ['9. Zed', 'neutral', true, undefined],
      ['nameless', 'neutral', false, undefined],
    ],
  );
  // A role or curse this build does not know keeps its bubble, after the
  // known ones, and can still be the checked one.
  const roles = buildBubbles({
    options: [
      { value: '', label: 'None' },
      { value: 'doctor', label: 'Doctor' },
      { value: 'not-a-role-or-curse', label: 'Newcomer' },
    ],
    value: 'not-a-role-or-curse',
    players: [],
    storyteller: true,
    kind: 'role',
  });
  assert.deepEqual(
    roles.groups.map((g) => [g.key, g.bubbles.map((b) => b.name)]),
    [
      ['none', ['None']],
      ['townsfolk', ['Doctor']],
      ['other', ['Newcomer']],
    ],
  );
  const other = roles.groups.at(-1)!.bubbles[0];
  assert.deepEqual(
    [other.tone, other.checked, other.blocked],
    ['neutral', true, false],
  );
});

void test('a role’s type line ends with its main category, a Traveler’s with its side', () => {
  assert.equal(roleTypeLine('teacher'), 'Villager · Good · Knowledge');
  assert.equal(roleTypeLine('monster'), 'Horror · Evil · Killing');
  assert.equal(roleTypeLine('executioner'), 'Traveler · Neutral');
  for (const { id, team } of [...HOF_ROLES, ...HMS_ROLES])
    assert.equal(
      roleTypeLine(id).split(' · ').length,
      team === 'traveler' ? 2 : 3,
      id,
    );
});
