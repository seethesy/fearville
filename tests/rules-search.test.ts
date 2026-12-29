// Searching the rules reference (lib/game/rules-search.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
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

void test('a role is found by name in its team section', () => {
  const found = searchReference(horrors, 'mayor');
  assert.ok(found);
  const team = sectionOf(horrors, 'role-mayor');
  assert.ok(team);
  assert.ok(found.sections.get(team.id)?.items.has('role-mayor'));
  assert.ok(isShown(horrors, found, 'role-mayor'));
  assert.ok(isShown(horrors, found, team.id));
  assert.ok(!isShown(horrors, found, 'role-doctor'));
  // Sections without a match are left out, so the index can hide them.
  assert.ok(!found.sections.has('hof-counts'));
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

void test('rules, steps, guides and the night order are found by their text', () => {
  const hit = (query: string, section: string, id: string) =>
    assert.ok(
      searchReference(horrors, query)?.sections.get(section)?.items.has(id),
      query,
    );
  hit('peeking at private screens', 'how-to-play', 'rule-fair');
  hit('same browser closing', 'using-fearville', 'using-seat');
  hit('queued deaths', 'hof-night-order', 'hof-night-order-other');
  assert.ok(searchReference(horrors, 'puzzle')?.sections.has('night-rite'));
});

void test('curses are found by name', () => {
  const found = searchReference(horrors, 'drunk');
  assert.ok(found?.sections.get('hof-curses')?.items.has('curse-drunk'));
});

void test('a matching section title shows the whole section', () => {
  const found = searchReference(horrors, 'night order');
  const match = found?.sections.get('hof-night-order');
  assert.ok(match?.title);
  assert.ok(isShown(horrors, found, 'hof-night-order-first'));
  assert.ok(isShown(horrors, found, 'hof-night-order-other'));
});

void test('a query with no match finds nothing', () => {
  const found = searchReference(horrors, 'xylophone');
  assert.ok(found);
  assert.equal(found.total, 0);
  assert.equal(found.sections.size, 0);
  assert.ok(!isShown(horrors, found, 'role-mayor'));
});

void test('a word that only stands in a script rule finds no role and no curse', () => {
  const abilities = horrors
    .filter((s) => s.side)
    .flatMap((s) => s.items.map((i) => normalizeSearch(i.text)));
  // The rule about declarations names three of them.
  const word = 'publicly';
  assert.ok(!abilities.some((text) => text.includes(word)));
  const found = searchReference(horrors, word);
  for (const s of horrors)
    if (s.side) assert.ok(!found?.sections.has(s.id), s.id);
});
