// The rules reference's scripts, sections and anchors (lib/game/rules-reference.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REFERENCE_SCRIPTS,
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
  versionSummary,
} from '../lib/game/rules-reference.ts';
import { hofAnnounceCharges } from '../lib/game/rules/setup.ts';
import { roleTips } from '../lib/game/role-tips.ts';
import { CURSES, HMS_ROLES, HOF_ROLES, role } from '../lib/game/types.ts';
import { buildFixture } from '../lib/staging/fixtures.ts';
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

const TRAVELER_TEXTS = {
  executioner:
    'At the start of the game, the Storyteller picks your target, who is never the Horror. You win if your target is executed.',
  guardian:
    'At the start of the game, the Storyteller picks your ward, who is never the Horror. Whenever your ward would die, you die in their place. You win if your ward is alive at the end of the game.',
  juror: 'You win if you vote yes on the execution of 2 other players.',
  jester:
    'You win if you are executed. The game ends at once, and you are the only winner.',
};

void test('every Traveler’s text says how they win in one sentence that starts “You win if”', () => {
  const travelers = HOF_ROLES.filter((r) => r.team === 'traveler');
  assert.deepEqual(
    Object.fromEntries(travelers.map((r) => [r.id, r.description])),
    TRAVELER_TEXTS,
  );
  for (const r of travelers) {
    const told = [r.description, ...roleTips('horrorsPlus', r.id)].join(' ');
    assert.doesNotMatch(told, /win condition|execution target/i, r.id);
  }
  // The Juror's text leaves to the tips that a vote alone is not enough.
  assert.match(
    roleTips('horrorsPlus', 'juror').join(' '),
    /counts only when that player is executed/,
  );
});

void test('the Executioner and the Guardian are told of their target and ward in the words of their role', () => {
  const g = buildFixture('night-2-no-rite', 1_800_000_000_000);
  const [holder, other] = g.players;
  for (const [id, word] of [
    ['executioner', 'target'],
    ['guardian', 'ward'],
  ]) {
    holder.role = holder.shown = id;
    holder.charge = other.id;
    g.messages = [];
    hofAnnounceCharges(g, 1);
    const [told] = g.messages.filter((m) => m.to === holder.id);
    assert.match(told.text, new RegExp(`^Your ${word} is ${other.name}\\.`));
    assert.equal(told.card!.title, `Your ${word}`);
    assert.ok(role(id)!.description.includes(`your ${word}`));
    const [win] = role(id)!.description.match(/You win if .*$/)!;
    assert.ok(told.text.endsWith(win), told.text);
  }
});
