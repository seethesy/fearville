// Advanced Rules as data (lib/game/advanced-rules.ts): every role has its
// rules, and no line names a role that its reader's game does not have.
import './shown-role-order.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  READ_ALOUD,
  advancedRules,
  advancedSections,
  howItWorks,
  readAloudId,
  rolesNamed,
} from '../lib/game/advanced-rules.ts';
import { HMS_RULINGS } from '../lib/game/hms/rulings.ts';
import { HOF_RULINGS } from '../lib/game/hof/rulings.ts';
import {
  REFERENCE_SCRIPTS,
  cursesId,
  referenceRoles,
  referenceSections,
  scriptOf,
  sectionOf,
} from '../lib/game/rules-reference.ts';
import { searchReference } from '../lib/game/rules-search.ts';
import { CURSES, HMS_ROLES, HOF_ROLES } from '../lib/game/types.ts';

const scripts = REFERENCE_SCRIPTS.map((s) => s.id);
const cards = (script: (typeof scripts)[number], includePlus?: boolean) =>
  advancedRules(script, includePlus).teams.flatMap((t) => t.cards);

/** Each script's cards, and the roles that are dealt in it. */
const BOOKS = [
  { rulings: HOF_RULINGS, roles: HOF_ROLES },
  { rulings: HMS_RULINGS, roles: HMS_ROLES },
];

void test('every role says how it works and has a ruling, and none is left over', () => {
  for (const { rulings: book, roles } of BOOKS) {
    assert.deepEqual(Object.keys(book).sort(), roles.map((r) => r.id).sort());
    for (const [id, { when, does, rulings }] of Object.entries(book)) {
      assert.ok(when && does, id);
      assert.ok(rulings.length > 0, id);
      assert.equal(new Set(rulings).size, rulings.length, `${id} repeats`);
    }
  }
});

void test('a ruling names only roles of its own script', () => {
  for (const { rulings: book, roles } of BOOKS) {
    const names = new Set(roles.map((r) => r.name));
    for (const [id, rules] of Object.entries(book))
      for (const line of [
        ...howItWorks(rules).map((row) => row.text),
        ...rules.rulings,
      ])
        for (const name of rolesNamed(line))
          assert.ok(names.has(name), `${id}: ${name} in “${line}”`);
  }
});

// What is asked most about Divine Celestials, each found by a role's name.
void test('the cards answer the hard cases of Divine Celestials, and the search finds them', () => {
  const sections = advancedSections({ script: 'holyMoonStars' });
  for (const [name, ...cases] of [
    [
      'Celestial',
      /prevent an execution, a reap, the death the Solar Eclipse brings/,
      /supernova’s other death/,
      /If a reap includes you, you die and the other marked Good players live/,
    ],
    ['Star-crossed', /killed in the same night.*only your lover dies/],
    [
      'Black Hole',
      /If they are not a Villager, nothing happens/,
      /If you die, they are no longer Sinful/,
      /A Villager who has another curse has both/,
    ],
    [
      'Phobos',
      /If Vayu sends a visit to that player, the visitor is feared/,
      /If the Horror visits that player, their mark or kill fails/,
    ],
    [
      'Red Tulip',
      /If the Solar Eclipse kills you, its own fear does not stop you/,
      /If two Villagers have the same curse, the Storyteller picks/,
    ],
    [
      'Isis',
      /If more players die at once than you have left/,
      /still waiting to return stays dead if you die first/,
    ],
    [
      'Vayu',
      /You learn names, not roles/,
      /You cannot send on a mark that was placed without a visit/,
    ],
    [
      'Wukong',
      /Astronaut, .* you learn what they would learn/,
      /Comet, .* you hold their ability/,
      /leaves that use free/,
      /Extra lives add up/,
    ],
    [
      'Loki',
      /Nothing they used comes with the role/,
      /If nobody is dead on Night 3/,
    ],
    [
      'Oracle',
      /From Night 1: .* From Night 2: .* From Night 4: /,
      /A Sinful Villager counts as Evil/,
    ],
    ['Shinigami', /With 7 or fewer players at the start.*Night 2/],
    [
      'Amaterasu',
      /What was due at its dawn still happens/,
      /wait for the next/,
    ],
  ] as const) {
    const found = searchReference(sections, name)!;
    const text = sections
      .flatMap((s) =>
        s.items.filter((i) => found.sections.get(s.id)?.items.has(i.id)),
      )
      .map((i) => i.text)
      .join('\n');
    for (const ruling of cases) assert.match(text, ruling, name);
  }
});

void test('no card of Divine Celestials says that a player registers', () => {
  for (const { text } of advancedSections({ script: 'holyMoonStars' }).flatMap(
    (s) => s.items,
  ))
    assert.doesNotMatch(text, /regist/i);
});

void test('role names are read whole, and Drunk is the curse', () => {
  assert.deepEqual(rolesNamed('The Guardian Angel is Drunk.'), [
    'Guardian Angel',
  ]);
  assert.deepEqual(rolesNamed('If the Guardian’s ward dies.'), ['Guardian']);
});

void test('a Standard table reads about no Plus role and cannot search for one', () => {
  for (const script of scripts) {
    const roles = referenceRoles(script);
    const standard = new Set(roles.filter((r) => !r.plus).map((r) => r.name));
    const sections = advancedSections({ script, includePlus: false });
    for (const { text } of sections.flatMap((s) => s.items))
      for (const name of rolesNamed(text)) assert.ok(standard.has(name), name);
    for (const { name } of roles)
      // “Divine Celestials” is the script, not the Celestial.
      if (!standard.has(name) && name !== 'Celestial')
        assert.equal(searchReference(sections, name)?.total, 0, name);
  }
  // What stays still says something: every card has a ruling of its own.
  for (const script of scripts) {
    assert.equal(cards(script, false).length, 18);
    assert.equal(cards(script).length, 30);
    for (const { role, rules } of cards(script, false))
      assert.ok(rules.rulings.length, role.id);
  }
});

void test('the page has, in order: what to read aloud, shared rulings, the roles, the curses', () => {
  const ids = (script: (typeof scripts)[number]) =>
    advancedSections({ script }).map((s) => s.id);
  assert.deepEqual(ids('horrors'), [
    'read-horrors',
    'rulings',
    'roles-horrors-townsfolk',
    'roles-horrors-traveler',
    'roles-horrors-minion',
    'roles-horrors-demon',
    'hof-curses',
  ]);
  assert.deepEqual(ids('holyMoonStars'), [
    'read-holyMoonStars',
    'rulings',
    'roles-holyMoonStars-townsfolk',
    'roles-holyMoonStars-traveler',
    'roles-holyMoonStars-minion',
    'roles-holyMoonStars-demon',
    'dc-curses',
  ]);
  for (const script of scripts) {
    const sections = advancedSections({ script });
    assert.equal(sections[0].id, readAloudId(script));
    assert.equal(sections[1].id, 'rulings');
    assert.equal(sections.at(-1)!.id, cursesId(script));
    assert.equal(sections.at(-1)!.items.length, CURSES.length);
    // No empty card or heading.
    for (const { id, items } of sections)
      assert.ok(items.length && items.every((i) => i.text.trim()), id);
    for (const { curse, rulings } of advancedRules(script).curses)
      assert.ok(rulings.length > 1, curse.id);
  }
  // Plus roles stand at the end of their team, as on the Rules page.
  for (const script of scripts)
    for (const { id, cards: team } of advancedRules(script).teams) {
      const plus = team.map((c) => !!c.role.plus);
      assert.ok(plus.lastIndexOf(false) < plus.indexOf(true), id);
    }
});

void test('both scripts have four paragraphs to read to new players, on this page alone', () => {
  for (const script of scripts) {
    const [read] = advancedSections({ script });
    assert.equal(read.title, 'Read to new players');
    assert.equal(READ_ALOUD[script].length, 4);
    assert.match(read.items[0].text, /Good wins when the Horror dies/);
    assert.match(read.items[0].text, /one last vote/);
    assert.match(
      read.items[0].text,
      script === 'horrors'
        ? /Welcome to Fearville/
        : /Welcome to Divine Celestials/,
    );
    assert.equal(sectionOf(referenceSections({ script }), read.id), undefined);
  }
});

void test('a link to a card finds its script and its section', () => {
  const sectionsOf = (script: (typeof scripts)[number]) =>
    advancedSections({ script });
  assert.equal(scriptOf('role-mayor', sectionsOf), 'horrors');
  assert.equal(scriptOf('read-holyMoonStars', sectionsOf), 'holyMoonStars');
  assert.equal(scriptOf('dc-curse-sinful', sectionsOf), 'holyMoonStars');
  // Every script has the shared rulings.
  assert.equal(scriptOf('ruling-fear', sectionsOf), undefined);
});
