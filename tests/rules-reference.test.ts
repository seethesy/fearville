// The rules reference's scripts, sections and anchors (lib/game/rules-reference.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REFERENCE_SCRIPTS,
  entryOf,
  referenceRoles,
  referenceSections,
  referenceSides,
  scriptOf,
  scriptSections,
  sharedSections,
  versionSummary,
} from '../lib/game/rules-reference.ts';
import { CURSES, HMS_ROLES, HOF_ROLES } from '../lib/game/types.ts';
import { GLOSSARY } from '../lib/game/glossary.ts';

const GUIDES = ['board', 'grid', 'ritual', 'lab'];
const ids = (sections: { id: string }[]) => sections.map((s) => s.id);

void test('the reference holds the shared rules, then one script', () => {
  assert.deepEqual(
    REFERENCE_SCRIPTS.map((s) => s.label),
    ['Horrors of Fearville', 'Divine Celestials'],
  );
  assert.deepEqual(ids(sharedSections(GUIDES)), [
    'how-to-play',
    'using-fearville',
    'glossary',
    'night-rite',
  ]);
  // The guides' card appears only with guides to show.
  assert.ok(!ids(sharedSections()).includes('night-rite'));
  for (const script of ['horrors', 'holyMoonStars'] as const)
    assert.deepEqual(
      ids(referenceSections({ script, riteGuides: GUIDES })),
      ids([...sharedSections(GUIDES), ...scriptSections(script)]),
    );
});

void test('each script holds its own sections, in page order', () => {
  assert.deepEqual(ids(scriptSections('horrors')), [
    'roles-horrors-townsfolk',
    'roles-horrors-traveler',
    'roles-horrors-minion',
    'roles-horrors-demon',
    'hof-curses',
    'hof-rules',
    'hof-night-order',
    'hof-counts',
  ]);
  assert.deepEqual(ids(scriptSections('holyMoonStars')), [
    'roles-holyMoonStars-townsfolk',
    'roles-holyMoonStars-minion',
    'roles-holyMoonStars-demon',
    'dc-curses',
    'dc-rules',
    'dc-night-order',
    'dc-counts',
  ]);
});

void test('each script lists every role of both versions, Plus ones marked', () => {
  assert.equal(referenceRoles('horrors').length, HOF_ROLES.length);
  assert.equal(referenceRoles('holyMoonStars').length, HMS_ROLES.length);
  assert.ok(referenceRoles('horrors').find((r) => r.id === 'mayor')?.plus);
  assert.ok(!referenceRoles('horrors').find((r) => r.id === 'doctor')?.plus);
  // A Plus script id resolves to the same catalog.
  assert.deepEqual(
    referenceRoles('horrorsPlus').map((r) => r.id),
    referenceRoles('horrors').map((r) => r.id),
  );
});

void test('each script says once which player counts Standard and Plus cover', () => {
  assert.deepEqual(versionSummary('horrors'), {
    roles: 30,
    standardRange: '5–10',
    standardRoles: 18,
    plusRange: '8–20',
    plusRoles: 12,
  });
  assert.equal(versionSummary('holyMoonStars').plusRange, '8–20');
});

void test('the script of an anchor is found from its id', () => {
  assert.equal(scriptOf('role-mayor'), 'horrors');
  assert.equal(scriptOf('roles-horrors-minion'), 'horrors');
  assert.equal(scriptOf('curse-drunk'), 'horrors');
  assert.equal(scriptOf('roles-holyMoonStars-demon'), 'holyMoonStars');
  assert.equal(scriptOf(`role-${HMS_ROLES[0].id}`), 'holyMoonStars');
  assert.equal(scriptOf('dc-curse-drunk'), 'holyMoonStars');
  // Shared by every script, or unknown.
  assert.equal(scriptOf(`glossary-${GLOSSARY[0].id}`), undefined);
  assert.equal(scriptOf('no-such-anchor'), undefined);
});

void test('every role, curse and glossary term has its anchor in a section', () => {
  const all = [
    ...sharedSections(GUIDES),
    ...REFERENCE_SCRIPTS.flatMap((s) => scriptSections(s.id)),
  ].flatMap((s) => s.items.map((i) => i.id));
  for (const r of [...HOF_ROLES, ...HMS_ROLES])
    assert.ok(all.includes(`role-${r.id}`), r.id);
  for (const c of CURSES) {
    assert.ok(all.includes(`curse-${c.id}`), c.id);
    assert.ok(all.includes(`dc-curse-${c.id}`), c.id);
  }
  for (const t of GLOSSARY) assert.ok(all.includes(`glossary-${t.id}`), t.id);
  assert.equal(new Set(all).size, all.length, 'anchors are unique');
});

void test('the sides of each script add up to all of its roles and curses', () => {
  const names = (script: 'horrors' | 'holyMoonStars') =>
    referenceSides(script).map((s) => s.name);
  assert.deepEqual(names('horrors'), [
    'All',
    'Villagers',
    'Travelers',
    'Haunts',
    'Horrors',
    'Curses',
  ]);
  assert.deepEqual(names('holyMoonStars'), [
    'All',
    'Villagers',
    'Haunts',
    'Horrors',
    'Curses',
  ]);
  for (const [script, roles] of [
    ['horrors', HOF_ROLES],
    ['holyMoonStars', HMS_ROLES],
  ] as const) {
    const [all, ...sides] = referenceSides(script);
    assert.equal(all.count, roles.length + CURSES.length);
    assert.equal(
      sides.reduce((n, s) => n + s.count, 0),
      all.count,
    );
  }
});

void test('a tile’s anchor names its role or curse', () => {
  assert.equal(entryOf('role-mayor')?.role?.name, 'Mayor');
  assert.equal(entryOf('role-prophet')?.role?.name, 'Prophet');
  assert.equal(entryOf('curse-drunk')?.curse?.name, 'Drunk');
  assert.equal(entryOf('dc-curse-drunk')?.curse?.name, 'Drunk');
  assert.equal(entryOf('role-nobody'), undefined);
  assert.equal(entryOf('glossary-fear'), undefined);
});

void test('searching the reference for a role’s name finds the role', () => {
  for (const [id, name] of [
    ['apothecary', 'Lamplighter'],
    ['sphinx', 'Nightstalker'],
    ['hexer', 'Voodoo Doctor'],
    ['ghoul', 'Revenant'],
  ]) {
    const found = scriptSections('horrors').flatMap((s) =>
      s.items.filter((i) => i.text.includes(name)).map((i) => i.id),
    );
    assert.ok(
      found.some((item) => item.endsWith(id)),
      `${name}: ${found.join(', ')}`,
    );
  }
});
