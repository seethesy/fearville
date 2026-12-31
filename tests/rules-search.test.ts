// Searching the rules reference (lib/game/rules-search.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { advancedSections } from '../lib/game/advanced-rules.ts';
import { referenceSections, sectionOf } from '../lib/game/rules-reference.ts';
import {
  isShown,
  matchesQuery,
  normalizeSearch,
  searchReference,
} from '../lib/game/rules-search.ts';

const GUIDES = ['board', 'grid', 'ritual', 'lab'];
const horrors = referenceSections({ script: 'horrors', riteGuides: GUIDES });

void test('search ignores case, accents, typographic quotes and spacing', () => {
  assert.equal(normalizeSearch('  Guardian’s   ÉCHO '), "guardian's echo");
  assert.ok(matchesQuery('The Guardian’s ward', "guardian's"));
  assert.ok(matchesQuery('Mayor: if only three players live', 'three MAYOR'));
  assert.ok(!matchesQuery('Mayor', 'mayor doctor'));
});

void test('an empty query is no search', () => {
  assert.equal(searchReference(horrors, ''), null);
  assert.equal(searchReference(horrors, '   '), null);
  assert.ok(isShown(horrors, null, 'role-mayor'));
});

void test('a role is found by name in its section', () => {
  const found = searchReference(horrors, 'mayor');
  assert.ok(found);
  const team = sectionOf(horrors, 'role-mayor');
  assert.ok(team);
  assert.ok(found.sections.get(team.id)?.items.has('role-mayor'));
  assert.ok(isShown(horrors, found, 'role-mayor'));
  assert.ok(isShown(horrors, found, team.id));
  assert.ok(!isShown(horrors, found, 'role-doctor'));
  // Sections without a match are left out, so the index can hide them.
  assert.ok(!found.sections.has('glossary'));
  assert.equal(
    found.total,
    [...found.sections.values()].reduce((n, s) => n + s.count, 0),
  );
});

void test('a role is found by words of its ability', () => {
  const found = searchReference(horrors, 'lookout');
  const team = sectionOf(horrors, 'role-watchman');
  assert.ok(team && found?.sections.get(team.id)?.items.has('role-watchman'));
});

void test('a glossary term is found by a word of its definition', () => {
  const found = searchReference(horrors, 'feared');
  assert.ok(found?.sections.get('glossary')?.items.has('glossary-fear'));
  assert.ok(isShown(horrors, found, 'glossary-fear'));
});

void test('search finds the rules and guides and omits removed sections', () => {
  const hit = (query: string, section: string, id: string) =>
    assert.ok(
      searchReference(horrors, query)?.sections.get(section)?.items.has(id),
      query,
    );
  hit('peeking at private screens', 'how-to-play', 'rule-fair');
  for (const script of ['horrors', 'holyMoonStars'] as const) {
    const sections = referenceSections({ script });
    for (const query of [
      'same browser closing',
      'queued deaths',
      'Night order',
      'Script rules',
      'Role counts',
      'Using Fearville',
      'Fool',
      'Quick reference',
    ])
      assert.equal(searchReference(sections, query)?.total, 0, query);
  }
  assert.ok(searchReference(horrors, 'puzzle')?.sections.has('night-rite'));
});

void test('curses are found by name', () => {
  const found = searchReference(horrors, 'drunk');
  assert.ok(found?.sections.get('hof-curses')?.items.has('curse-drunk'));
});

void test('a matching section title shows the whole section', () => {
  const found = searchReference(horrors, 'how to play');
  const match = found?.sections.get('how-to-play');
  assert.ok(match?.title);
  assert.ok(isShown(horrors, found, 'rule-fair'));
  assert.ok(isShown(horrors, found, 'rule-death'));
});

void test('revive and break find their glossary entries', () => {
  for (const [query, entry] of [
    ['revive', 'glossary-revive'],
    ['break', 'glossary-break'],
  ])
    for (const script of ['horrors', 'holyMoonStars'] as const) {
      const sections = referenceSections({ script });
      assert.ok(isShown(sections, searchReference(sections, query), entry));
    }
});

void test('a query with no match finds nothing', () => {
  const found = searchReference(horrors, 'xylophone');
  assert.ok(found);
  assert.equal(found.total, 0);
  assert.equal(found.sections.size, 0);
  assert.ok(!isShown(horrors, found, 'role-mayor'));
});

void test('Advanced Rules is searched on its own page', () => {
  const query = 'one last vote';
  assert.equal(
    searchReference(referenceSections({ script: 'horrors' }), query)?.total,
    0,
  );
  assert.ok(
    searchReference(
      advancedSections({ script: 'horrors' }),
      query,
    )?.sections.has('read-horrors'),
  );
});

void test('a Standard table never searches the Plus roles', () => {
  for (const [script, role, plus] of [
    ['horrors', 'Tracker', 0],
    // The Black Hole's text says what it does in either version.
    ['holyMoonStars', 'Dreameater', 1],
  ] as const) {
    const standard = referenceSections({ script, includePlus: false });
    for (const [query, found] of [
      ['Plus', plus],
      [role, 0],
    ] as const) {
      assert.equal(searchReference(standard, query)?.total, found);
      assert.ok(searchReference(referenceSections({ script }), query)?.total);
    }
  }
});
