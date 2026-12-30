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
import { CURSES, HOF_ROLES } from '../lib/game/types.ts';

const scripts = REFERENCE_SCRIPTS.map((s) => s.id);
const cards = (script: (typeof scripts)[number], includePlus?: boolean) =>
  advancedRules(script, includePlus).teams.flatMap((t) => t.cards);

void test('every Horrors role says how it works and has a ruling, and none is left over', () => {
  assert.deepEqual(
    Object.keys(HOF_RULINGS).sort(),
    HOF_ROLES.map((r) => r.id).sort(),
  );
  for (const [id, { when, does, rulings }] of Object.entries(HOF_RULINGS)) {
    assert.ok(when && does, id);
    assert.ok(rulings.length > 0, id);
    assert.equal(new Set(rulings).size, rulings.length, `${id} repeats`);
  }
});

void test('a ruling names only roles of its own script', () => {
  const names = new Set(HOF_ROLES.map((r) => r.name));
  for (const [id, rules] of Object.entries(HOF_RULINGS))
    for (const line of [
      ...howItWorks(rules).map((row) => row.text),
      ...rules.rulings,
    ])
      for (const name of rolesNamed(line))
        assert.ok(names.has(name), `${id}: ${name} in “${line}”`);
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
  assert.equal(cards('horrors', false).length, 18);
  for (const { role, rules } of cards('horrors', false))
    assert.ok(rules.rulings.length, role.id);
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
  for (const { id, cards: team } of advancedRules('horrors').teams) {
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
