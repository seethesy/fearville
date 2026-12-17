// The rules reference's tabs, sections and anchors (lib/game/rules-reference.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REFERENCE_TABS,
  referenceRoles,
  referenceSections,
  tabOf,
  tabView,
  versionSummary,
} from '../lib/game/rules-reference.ts';
import { CURSES, HMS_ROLES, HOF_ROLES } from '../lib/game/types.ts';
import { GLOSSARY } from '../lib/game/glossary.ts';

const ids = (view: Parameters<typeof referenceSections>[0]) =>
  referenceSections(view).map((s) => s.id);
const GUIDES = ['board', 'grid', 'ritual', 'lab'];
const COMMON = ['how-to-play', 'glossary', 'using-fearville', 'night-rite'];

void test('the public page has a Rules tab, then one tab per script', () => {
  assert.deepEqual(
    REFERENCE_TABS.map((t) => t.label),
    ['Rules', 'Horrors of Fearville', 'Divine Celestials'],
  );
});

void test('the Rules tab holds the shared sections and no script', () => {
  assert.deepEqual(ids(tabView('rules', GUIDES)), COMMON);
});

void test('script tabs hold only their script, never the shared sections', () => {
  for (const script of ['horrors', 'holyMoonStars'] as const) {
    const sections = ids(tabView(script, GUIDES));
    for (const id of COMMON) assert.ok(!sections.includes(id), id);
  }
  assert.deepEqual(ids(tabView('horrors')), [
    'hof-rules',
    'hof-night-order',
    'roles-horrors-townsfolk',
    'roles-horrors-traveler',
    'roles-horrors-minion',
    'roles-horrors-demon',
    'hof-curses',
    'hof-counts',
    'role-tips',
  ]);
  assert.deepEqual(ids(tabView('holyMoonStars')), [
    'dc-rules',
    'dc-night-order',
    'roles-holyMoonStars-townsfolk',
    'roles-holyMoonStars-minion',
    'roles-holyMoonStars-demon',
    'dc-curses',
    'dc-counts',
  ]);
});

void test('in a game the reference holds the shared rules and that script', () => {
  const view = { common: true, script: 'horrors' as const, riteGuides: [] };
  assert.deepEqual(ids(view).slice(0, 3), COMMON.slice(0, 3));
  assert.ok(ids(view).includes('roles-horrors-townsfolk'));
  assert.ok(!ids(view).includes('roles-holyMoonStars-townsfolk'));
  // The guide section appears only with guides to show.
  assert.ok(!ids(view).includes('night-rite'));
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

void test('an anchor on any tab is found from its id', () => {
  assert.equal(tabOf('role-mayor', GUIDES), 'horrors');
  assert.equal(tabOf('roles-horrors-minion', GUIDES), 'horrors');
  assert.equal(tabOf('curse-drunk', GUIDES), 'horrors');
  assert.equal(tabOf('role-tips', GUIDES), 'horrors');
  assert.equal(tabOf('roles-holyMoonStars-demon', GUIDES), 'holyMoonStars');
  assert.equal(tabOf(`role-${HMS_ROLES[0].id}`, GUIDES), 'holyMoonStars');
  assert.equal(tabOf('dc-curse-drunk', GUIDES), 'holyMoonStars');
  assert.equal(tabOf(`glossary-${GLOSSARY[0].id}`, GUIDES), 'rules');
  assert.equal(tabOf('night-rite', GUIDES), 'rules');
  assert.equal(tabOf('no-such-anchor', GUIDES), undefined);
});

void test('every role, curse and glossary term has its anchor in a section', () => {
  const all = REFERENCE_TABS.flatMap((t) =>
    referenceSections(tabView(t.id, GUIDES)).flatMap((s) =>
      s.items.map((i) => i.id),
    ),
  );
  for (const r of [...HOF_ROLES, ...HMS_ROLES])
    assert.ok(all.includes(`role-${r.id}`), r.id);
  for (const c of CURSES) {
    assert.ok(all.includes(`curse-${c.id}`), c.id);
    assert.ok(all.includes(`dc-curse-${c.id}`), c.id);
  }
  for (const t of GLOSSARY) assert.ok(all.includes(`glossary-${t.id}`), t.id);
  assert.equal(new Set(all).size, all.length, 'anchors are unique');
});
