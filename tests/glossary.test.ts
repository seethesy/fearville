import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLOSSARY, glossarySegments } from '../lib/game/glossary.ts';
import { roleTips } from '../lib/game/role-tips.ts';
import { CURSES, HMS_ROLES, HOF_ROLES, role } from '../lib/game/types.ts';

void test('glossary defines the ten key terms', () => {
  assert.deepEqual(
    GLOSSARY.map((t) => t.term),
    [
      'Fear',
      'Visit',
      'Save',
      'Revive',
      'Learn',
      'Curse',
      'Break',
      'Declare',
      'Neighbor',
      'Horror mask',
    ],
  );
});

void test('“Horror mask” and its forms link to its definition', () => {
  assert.equal(
    GLOSSARY.find((t) => t.id === 'mask')?.definition,
    'An out-of-play Villager role the Storyteller gives the Horror to *mask*-erade as.',
  );
  assert.deepEqual(glossarySegments('Choose three Horror masks.'), [
    'Choose three ',
    { text: 'Horror masks', id: 'mask' },
    '.',
  ]);
  assert.deepEqual(glossarySegments('1 is a Horror mask. A mask, masks.'), [
    '1 is a ',
    { text: 'Horror mask', id: 'mask' },
    '. A mask, masks.',
  ]);
  assert.deepEqual(glossarySegments('Your masks'), [
    'Your ',
    { text: 'masks', id: 'mask' },
  ]);
});

const linked = (text: string, id: string) =>
  glossarySegments(text).flatMap((part) =>
    typeof part !== 'string' && part.id === id ? [part.text] : [],
  );

void test('revive and break say one exact thing', () => {
  const definition = (id: string) =>
    GLOSSARY.find((t) => t.id === id)?.definition;
  assert.equal(
    definition('revive'),
    'A *revived* player comes back to life at the next dawn after they die, or after the ability that revives them. They keep their role, their curse and what they have already used.',
  );
  assert.equal(
    definition('break'),
    'To *break* a curse is to remove it from the Villager who has it.',
  );
});

void test('revive and break link in the descriptions that use them', () => {
  assert.deepEqual(linked(role('exorcist')!.description, 'break'), ['break']);
  assert.deepEqual(linked('Their curse is broken.', 'break'), ['broken']);
  for (const id of ['priest', 'necromancer'])
    assert.deepEqual(linked(role(id)!.description, 'revive'), ['revive']);
  assert.deepEqual(linked('A revived player revives.', 'revive'), ['revived']);
});

void test('an everyday break is no link, even beside a sentence about a curse', () => {
  const tips = roleTips('celestialsPlus', 'supernova').join(' ');
  assert.match(tips, /breaks Good’s best plan/);
  assert.deepEqual(linked(tips, 'break'), []);
  assert.deepEqual(
    linked('They are cursed. The Mayor breaks a tie. Break it!', 'break'),
    [],
  );
  // The words in their exact meaning are the only ones in any description.
  for (const { id, description } of [...HOF_ROLES, ...HMS_ROLES, ...CURSES])
    if (/\b(break|breaks|broken)\b/i.test(description))
      assert.equal(linked(description, 'break').length, 1, id);
});

void test('only the first form of each term links, case insensitively', () => {
  assert.deepEqual(
    glossarySegments(
      'FEARED players fear Fear; visits visit visiting. Neighbors neighbor.',
    ),
    [
      { text: 'FEARED', id: 'fear' },
      ' players fear Fear; ',
      { text: 'visits', id: 'visit' },
      ' visit visiting. ',
      { text: 'Neighbors', id: 'neighbor' },
      ' neighbor.',
    ],
  );
});
void test('whole words, overlapping forms, unknown inflections and empty text are handled', () => {
  assert.deepEqual(
    glossarySegments('fearful revisit savedata learned neighborhood'),
    ['fearful revisit savedata learned neighborhood'],
  );
  assert.deepEqual(glossarySegments('éfear fear_1 SAVE saved'), [
    'éfear fear_1 ',
    { text: 'SAVE', id: 'save' },
    ' saved',
  ]);
  assert.deepEqual(glossarySegments('An ordinary character.'), [
    'An ordinary character.',
  ]);
  assert.deepEqual(glossarySegments(''), []);
  assert.deepEqual(glossarySegments('Declare a declaration.', 'declare'), [
    'Declare a declaration.',
  ]);
});

void test('glossary words in role text link to their entry', () => {
  const parts = glossarySegments('Every night, visit a player to save them.');
  assert.deepEqual(parts, [
    'Every night, ',
    { text: 'visit', id: 'visit' },
    ' a player to ',
    { text: 'save', id: 'save' },
    ' them.',
  ]);
  assert.deepEqual(glossarySegments('Feared neighbors'), [
    { text: 'Feared', id: 'fear' },
    ' ',
    { text: 'neighbors', id: 'neighbor' },
  ]);
});
