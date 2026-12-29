// The rules reference's scripts, sections and anchors (lib/game/rules-reference.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REFERENCE_SCRIPTS,
  READ_ALOUD,
  entryOf,
  nightOrder,
  nightPlaces,
  referenceRoles,
  referenceSections,
  referenceSides,
  rulingsOn,
  scriptOf,
  scriptSections,
  sharedSections,
  referenceTarget,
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
    'roles-horrors-plus',
    'read-horrors',
  ]);
  assert.deepEqual(ids(scriptSections('holyMoonStars')), [
    'roles-holyMoonStars-townsfolk',
    'roles-holyMoonStars-minion',
    'roles-holyMoonStars-demon',
    'dc-curses',
    'roles-holyMoonStars-plus',
    'read-holyMoonStars',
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

void test('bookmarks reach a remaining section of the right script', () => {
  assert.equal(referenceTarget('using-seat'), 'how-to-play');
  assert.equal(referenceTarget('dc-night-order-first'), 'dc-curses');
  assert.equal(referenceTarget('hof-counts'), 'hof-curses');
  assert.equal(referenceTarget('hof-rule-fear'), 'hof-curses');
  assert.equal(referenceTarget('glossary-fear'), 'glossary-fear');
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
    referenceSides(scriptSections(script)).map((s) => s.name);
  assert.deepEqual(names('horrors'), [
    'All',
    'Villagers',
    'Travelers',
    'Haunts',
    'Horrors',
    'Curses',
    'Plus',
  ]);
  assert.deepEqual(names('holyMoonStars'), [
    'All',
    'Villagers',
    'Haunts',
    'Horrors',
    'Curses',
    'Plus',
  ]);
  for (const [script, roles] of [
    ['horrors', HOF_ROLES],
    ['holyMoonStars', HMS_ROLES],
  ] as const) {
    const [all, ...sides] = referenceSides(scriptSections(script));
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

void test('every step of the night order belongs to a role, a curse or the whole table', () => {
  for (const [script, roles] of [
    ['horrors', HOF_ROLES],
    ['holyMoonStars', HMS_ROLES],
  ] as const) {
    const order = nightOrder(script);
    const owned = { 'First night': new Set(), 'Other nights': new Set() };
    for (const { id, name } of [...roles, ...CURSES])
      for (const place of nightPlaces(script, id)) {
        owned[place.night].add(place.step);
        const steps = place.night === 'First night' ? order.first : order.other;
        assert.equal(place.of, steps.length);
        // A step says what happens, or is the role's own turn.
        assert.equal(steps[place.step - 1], place.text ?? name);
      }
    const unowned = [
      ...order.first.filter((_, i) => !owned['First night'].has(i + 1)),
      ...order.other.filter((_, i) => !owned['Other nights'].has(i + 1)),
    ];
    assert.deepEqual(
      [...new Set(unowned)],
      ['Queued deaths resolve'],
      `${script}: a step no popup tells`,
    );
  }
});

void test('a role’s rulings are the script rules that name it', () => {
  const on = (name: string) => rulingsOn('horrors', name).map((r) => r.body);
  assert.ok(
    on('Vigilante').some((body) => body.includes('declaring publicly')),
  );
  for (const { name } of HOF_ROLES)
    for (const { title, body } of rulingsOn('horrors', name))
      assert.ok(`${title} ${body}`.includes(name), name);
  assert.deepEqual(on('Nobody'), []);
});

void test('Standard has only its 18 roles and five curses, Plus adds one sorted group', () => {
  for (const { id: script } of REFERENCE_SCRIPTS) {
    const standard = referenceSections({ script, includePlus: false });
    const full = referenceSections({ script });
    assert.equal(referenceSides(standard)[0].count, 23);
    assert.equal(referenceSides(full)[0].count, 35);
    assert.ok(!standard.some((section) => section.side === 'plus'));
    const roles = referenceRoles(script);
    const plus = roles.filter((role) => role.plus);
    const sorted = ['townsfolk', 'traveler', 'minion', 'demon'].flatMap(
      (team) =>
        plus
          .filter((role) => role.team === team)
          .map((role) => 'role-' + role.id),
    );
    assert.deepEqual(
      full.find((section) => section.side === 'plus')?.items.map((i) => i.id),
      sorted,
    );
    assert.deepEqual(
      standard,
      full.filter((section) => section.side !== 'plus'),
    );
    for (const role of plus) {
      assert.equal(scriptOf('role-' + role.id, false), undefined);
      for (const { name } of [...roles.filter((r) => !r.plus), ...CURSES])
        for (const ruling of rulingsOn(script, name, false))
          assert.ok(!ruling.body.includes(role.name), ruling.body);
    }
  }
});

void test('both scripts end in four paragraphs to read to new players', () => {
  for (const { id: script } of REFERENCE_SCRIPTS) {
    const last = referenceSections({ script }).at(-1);
    assert.equal(last?.title, 'Read to new players');
    assert.equal(READ_ALOUD[script].length, 4);
    assert.match(last!.items[0].text, /Good wins when the Horror dies/);
    assert.match(last!.items[0].text, /one last vote/);
    assert.match(
      last!.items[0].text,
      script === 'horrors'
        ? /Welcome to Fearville/
        : /Welcome to Divine Celestials/,
    );
  }
});
